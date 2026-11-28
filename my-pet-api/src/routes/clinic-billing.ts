import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { randomInt } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { CAN, guardClinic } from '../lib/clinic.js'
import { StockError, revertSaleStock, takeFromStock } from '../lib/stock.js'

// ==========================================================
// PRECIOS, COBROS, CUENTA CORRIENTE Y CAJA (/clinics/:clinicId/...)
// - Comprobantes internos (no fiscales).
// - Todo el equipo cobra y maneja la caja; precios, reportes y anulaciones: solo OWNER.
// - Los pagos en efectivo se asocian a la caja abierta (si hay una).
// ==========================================================

const DAY_MS = 24 * 60 * 60 * 1000
const METHODS = ['CASH', 'DEBIT', 'CREDIT', 'TRANSFER', 'MERCADOPAGO', 'OTHER'] as const
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 12 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
const round2 = (n: number) => Math.round(n * 100) / 100
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? 'Datos inválidos'
const money = (min = 0) =>
  z.union([z.number(), z.string()]).transform((v) => round2(Number(String(v).replace(',', '.')))).refine((v) => Number.isFinite(v) && v >= min && v <= 1_000_000_000, { message: 'Importe inválido' })

const serviceSchema = z.object({
  name: z.string().trim().min(2, 'Ingresá el nombre').max(100),
  category: z.string().trim().max(60).optional().default(''),
  price: money(),
})

const itemSchema = z.object({
  kind: z.enum(['SERVICE', 'PRODUCT', 'OTHER']),
  serviceId: z.string().optional().nullable(),
  productId: z.string().optional().nullable(),
  description: z.string().trim().min(1, 'Falta la descripción').max(200),
  quantity: z.union([z.number(), z.string()]).transform((v) => Number(String(v).replace(',', '.'))).refine((v) => Number.isFinite(v) && v > 0 && v <= 100_000, { message: 'Cantidad inválida' }),
  unitPrice: money(),
  discount: money().optional().default(0),
})

const paymentSchema = z.object({ method: z.enum(METHODS), amount: money(0.01), note: z.string().trim().max(200).optional().nullable() })

const saleSchema = z.object({
  clientId: z.string(),
  patientId: z.string().optional().nullable().transform((v) => v || null),
  vetId: z.string().optional().nullable().transform((v) => v || null),
  recordId: z.string().optional().nullable().transform((v) => v || null),
  appointmentId: z.string().optional().nullable().transform((v) => v || null),
  hospitalizationId: z.string().optional().nullable().transform((v) => v || null),
  items: z.array(itemSchema).min(1, 'Agregá al menos un ítem').max(60),
  discount: money().optional().default(0),
  notes: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
  payments: z.array(paymentSchema).max(6).optional().default([]),
})

export default async function clinicBillingRoutes(app: FastifyInstance) {
  const actorName = async (userId: string) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, lastname: true } })
    return `${u.name} ${u.lastname}`
  }
  const openSession = (clinicId: string) => prisma.cashSession.findFirst({ where: { clinicId, closedAt: null }, orderBy: { openedAt: 'desc' } })

  // ---------------------------------------------------------------
  // PRECIOS
  // ---------------------------------------------------------------
  app.get('/:clinicId/services', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    return prisma.clinicService.findMany({ where: { clinicId, active: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }] })
  })

  app.post('/:clinicId/services', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.manageClinic))) return
    const parsed = serviceSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    // Si existía (desactivado), se reactiva con el precio nuevo
    const service = await prisma.clinicService.upsert({
      where: { clinicId_name: { clinicId, name: parsed.data.name } },
      create: { ...parsed.data, clinicId },
      update: { ...parsed.data, active: true },
    })
    return reply.status(201).send(service)
  })

  app.put('/:clinicId/services/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.manageClinic))) return
    const parsed = serviceSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    try {
      const { count } = await prisma.clinicService.updateMany({ where: { id, clinicId }, data: parsed.data })
      if (count === 0) return reply.status(404).send({ message: 'Servicio no encontrado' })
    } catch {
      return reply.status(409).send({ message: 'Ya existe un servicio con ese nombre' })
    }
    return { message: 'Servicio actualizado' }
  })

  app.delete('/:clinicId/services/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.manageClinic))) return
    await prisma.clinicService.updateMany({ where: { id, clinicId }, data: { active: false } })
    return { message: 'Servicio quitado' }
  })

  // Precio de venta de un producto
  app.put('/:clinicId/products/:id/price', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.manageClinic))) return
    const parsed = z.object({ salePrice: money().nullable() }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const { count } = await prisma.clinicMedication.updateMany({ where: { id, clinicId }, data: { salePrice: parsed.data.salePrice } })
    if (count === 0) return reply.status(404).send({ message: 'Producto no encontrado' })
    return { message: 'Precio actualizado' }
  })

  // Catálogo para cobrar: servicios activos y productos con precio o con stock
  app.get('/:clinicId/catalog', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const [services, products] = await Promise.all([
      prisma.clinicService.findMany({ where: { clinicId, active: true }, orderBy: { name: 'asc' } }),
      prisma.clinicMedication.findMany({
        where: { clinicId, OR: [{ tracked: true }, { salePrice: { not: null } }] },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, presentation: true, unit: true, kind: true, salePrice: true, tracked: true, lots: { select: { quantity: true } } },
      }),
    ])
    return {
      services,
      products: products.map(({ lots, ...p }) => ({ ...p, stock: p.tracked ? lots.reduce((s, l) => s + l.quantity, 0) : null })),
    }
  })

  // ---------------------------------------------------------------
  // SUGERENCIA PARA COBRAR (desde una consulta, un turno o una internación)
  // GET /clinics/:clinicId/sales/suggest?patientId&recordId&appointmentId&hospitalizationId
  // ---------------------------------------------------------------
  app.get('/:clinicId/sales/suggest', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const q = req.query as { patientId?: string; clientId?: string; recordId?: string; appointmentId?: string; hospitalizationId?: string }
    const services = await prisma.clinicService.findMany({ where: { clinicId, active: true } })
    const byName = (...names: string[]) => services.find((s) => names.some((n) => s.name.toLowerCase() === n.toLowerCase()))
      ?? services.find((s) => names.some((n) => s.name.toLowerCase().startsWith(n.toLowerCase())))
    const items: { kind: 'SERVICE' | 'PRODUCT' | 'OTHER'; serviceId?: string; productId?: string; description: string; quantity: number; unitPrice: number }[] = []
    let patientId = q.patientId ?? null
    let vetId: string | null = null
    let existingSaleId: string | null = null
    const TYPE_NAME: Record<string, string> = { CONSULTATION: 'Consulta', CONTROL: 'Control', EMERGENCY: 'Urgencia', SURGERY: 'Cirugía', OTHER: 'Consulta' }

    if (q.recordId) {
      const r = await prisma.clinicalRecord.findFirst({ where: { id: q.recordId, clinicId } })
      if (r) {
        patientId = r.patientId
        vetId = r.authorId
        const svc = byName(TYPE_NAME[r.type] ?? 'Consulta')
        items.push(svc ? { kind: 'SERVICE', serviceId: svc.id, description: `${svc.name}: ${r.reason}`, quantity: 1, unitPrice: svc.price } : { kind: 'OTHER', description: `${TYPE_NAME[r.type] ?? 'Consulta'}: ${r.reason}`, quantity: 1, unitPrice: 0 })
        existingSaleId = (await prisma.sale.findFirst({ where: { clinicId, recordId: r.id, status: { not: 'VOID' } }, select: { id: true } }))?.id ?? null
      }
    }
    if (q.appointmentId) {
      const a = await prisma.appointment.findFirst({ where: { id: q.appointmentId, clinicId } })
      if (a) {
        patientId = a.patientId
        vetId = vetId ?? a.vetId
        if (!q.recordId) {
          const svc = byName('Consulta')
          items.push(svc ? { kind: 'SERVICE', serviceId: svc.id, description: `${svc.name}: ${a.reason}`, quantity: 1, unitPrice: svc.price } : { kind: 'OTHER', description: a.reason, quantity: 1, unitPrice: 0 })
        }
        existingSaleId = existingSaleId ?? (await prisma.sale.findFirst({ where: { clinicId, appointmentId: a.id, status: { not: 'VOID' } }, select: { id: true } }))?.id ?? null
      }
    }
    if (q.hospitalizationId) {
      const h = await prisma.hospitalization.findFirst({ where: { id: q.hospitalizationId, clinicId } })
      if (h) {
        patientId = h.patientId
        vetId = vetId ?? h.vetId
        const end = h.dischargedAt ?? new Date()
        const days = Math.max(1, Math.ceil((end.getTime() - h.admittedAt.getTime()) / DAY_MS))
        const svc = byName('Internación', 'Día de internación')
        items.push(svc ? { kind: 'SERVICE', serviceId: svc.id, description: `${svc.name} (${days} ${days === 1 ? 'día' : 'días'})`, quantity: days, unitPrice: svc.price } : { kind: 'OTHER', description: `Internación (${days} ${days === 1 ? 'día' : 'días'})`, quantity: days, unitPrice: 0 })
        existingSaleId = existingSaleId ?? (await prisma.sale.findFirst({ where: { clinicId, hospitalizationId: h.id, status: { not: 'VOID' } }, select: { id: true } }))?.id ?? null
      }
    }

    // Vacunas y desparasitaciones aplicadas hoy al paciente: se proponen como productos
    if (patientId && (q.recordId || q.appointmentId)) {
      const since = new Date(Date.now() - DAY_MS)
      const applied = await prisma.clinicPreventive.findMany({ where: { clinicId, patientId, createdAt: { gte: since } } })
      for (const p of applied) {
        const lot = p.stockLotId ? await prisma.stockLot.findUnique({ where: { id: p.stockLotId }, include: { product: true } }) : null
        if (lot) items.push({ kind: 'PRODUCT', productId: lot.productId, description: `${lot.product.name}${lot.product.presentation ? ` ${lot.product.presentation}` : ''}`, quantity: 1, unitPrice: lot.product.salePrice ?? 0 })
        else {
          const svc = byName(p.name, p.kind === 'VACCINE' ? 'Vacunación' : 'Desparasitación')
          items.push(svc ? { kind: 'SERVICE', serviceId: svc.id, description: `${svc.name}`, quantity: 1, unitPrice: svc.price } : { kind: 'OTHER', description: p.name, quantity: 1, unitPrice: 0 })
        }
      }
    }

    const patient = patientId ? await prisma.clinicPatient.findFirst({ where: { id: patientId, clinicId }, select: { id: true, name: true, clientId: true } }) : null
    const clientId = patient?.clientId ?? q.clientId ?? null
    const client = clientId ? await prisma.clinicClient.findFirst({ where: { id: clientId, clinicId }, select: { id: true, name: true, lastname: true, phone: true } }) : null
    return { client, patient, vetId, items, existingSaleId }
  })

  // ---------------------------------------------------------------
  // COBROS
  // ---------------------------------------------------------------
  app.get('/:clinicId/sales', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const q = req.query as { from?: string; to?: string; status?: string; clientId?: string }
    return prisma.sale.findMany({
      where: {
        clinicId,
        ...(q.status === 'PENDING' ? { status: 'PENDING' as const } : {}),
        ...(q.clientId ? { clientId: q.clientId } : {}),
        ...(q.from && q.to && q.status !== 'PENDING' ? { date: { gte: new Date(q.from), lt: new Date(q.to) } } : {}),
      },
      orderBy: { number: 'desc' },
      take: 200,
      include: { client: { select: { id: true, name: true, lastname: true, phone: true } }, items: { select: { description: true } } },
    })
  })

  app.get('/:clinicId/sales/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const sale = await prisma.sale.findFirst({
      where: { id, clinicId },
      include: {
        client: { select: { id: true, name: true, lastname: true, phone: true, dni: true } },
        items: true,
        payments: { orderBy: { at: 'asc' } },
      },
    })
    if (!sale) return reply.status(404).send({ message: 'Cobro no encontrado' })
    const patient = sale.patientId ? await prisma.clinicPatient.findUnique({ where: { id: sale.patientId }, select: { id: true, name: true, species: true } }) : null
    return { ...sale, patient }
  })

  app.post('/:clinicId/sales', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = saleSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const d = parsed.data
    const client = await prisma.clinicClient.findFirst({ where: { id: d.clientId, clinicId } })
    if (!client) return reply.status(400).send({ message: 'El cliente no es de esta clínica' })
    if (d.patientId && !(await prisma.clinicPatient.findFirst({ where: { id: d.patientId, clinicId, clientId: d.clientId } }))) {
      return reply.status(400).send({ message: 'El paciente no es de ese cliente' })
    }

    const items = d.items.map((i) => ({ ...i, total: round2(Math.max(0, i.quantity * i.unitPrice - i.discount)) }))
    const subtotal = round2(items.reduce((s, i) => s + i.total, 0))
    const total = round2(Math.max(0, subtotal - d.discount))
    const paid = round2(d.payments.reduce((s, p) => s + p.amount, 0))
    if (paid > total + 0.009) return reply.status(400).send({ message: 'Lo pagado supera el total' })
    const byName = await actorName(req.user.sub)
    const session = d.payments.some((p) => p.method === 'CASH') ? await openSession(clinicId) : null

    try {
      let sale = null
      for (let attempt = 0; attempt < 5 && !sale; attempt++) {
        try {
          sale = await prisma.$transaction(async (tx) => {
            const last = await tx.sale.findFirst({ where: { clinicId }, orderBy: { number: 'desc' }, select: { number: true } })
            const created = await tx.sale.create({
              data: {
                clinicId, number: (last?.number ?? 0) + 1, clientId: d.clientId, patientId: d.patientId, vetId: d.vetId,
                recordId: d.recordId, appointmentId: d.appointmentId, hospitalizationId: d.hospitalizationId,
                subtotal, discount: d.discount, total, paid,
                status: paid >= total - 0.009 ? 'PAID' : 'PENDING',
                notes: d.notes, receiptCode: newCode(), createdBy: byName,
                items: { create: items.map((i) => ({ kind: i.kind, serviceId: i.serviceId || null, productId: i.productId || null, description: i.description, quantity: i.quantity, unitPrice: i.unitPrice, discount: i.discount, total: i.total })) },
              },
            })
            // Productos con control de stock: se descuentan
            for (const i of items.filter((x) => x.kind === 'PRODUCT' && x.productId)) {
              const product = await tx.clinicMedication.findFirst({ where: { id: i.productId!, clinicId } })
              if (product?.tracked) {
                await takeFromStock(tx, { clinicId, productId: product.id, quantity: i.quantity, type: 'USE', reason: `Venta N° ${created.number}`, saleId: created.id, byName })
              }
            }
            for (const p of d.payments) {
              await tx.payment.create({ data: { clinicId, saleId: created.id, amount: p.amount, method: p.method, note: p.note ?? null, byName, cashSessionId: p.method === 'CASH' ? session?.id ?? null : null } })
            }
            return created
          })
        } catch (error) {
          if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
        }
      }
      if (!sale) return reply.status(500).send({ message: 'No se pudo numerar el cobro. Probá de nuevo.' })
      return reply.status(201).send({ id: sale.id, number: sale.number, receiptCode: sale.receiptCode, cashClosed: d.payments.some((p) => p.method === 'CASH') && !session })
    } catch (error) {
      if (error instanceof StockError) return reply.status(400).send({ message: error.message })
      throw error
    }
  })

  // Registrar un pago de un cobro con saldo
  app.post('/:clinicId/sales/:id/payments', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = paymentSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const sale = await prisma.sale.findFirst({ where: { id, clinicId } })
    if (!sale) return reply.status(404).send({ message: 'Cobro no encontrado' })
    if (sale.status === 'VOID') return reply.status(400).send({ message: 'El cobro está anulado' })
    const balance = round2(sale.total - sale.paid)
    if (parsed.data.amount > balance + 0.009) return reply.status(400).send({ message: `El saldo es de $${balance.toLocaleString('es-AR')}` })
    const session = parsed.data.method === 'CASH' ? await openSession(clinicId) : null
    const byName = await actorName(req.user.sub)
    const paid = round2(sale.paid + parsed.data.amount)
    await prisma.$transaction([
      prisma.payment.create({ data: { clinicId, saleId: id, amount: parsed.data.amount, method: parsed.data.method, note: parsed.data.note ?? null, byName, cashSessionId: session?.id ?? null } }),
      prisma.sale.update({ where: { id }, data: { paid, status: paid >= sale.total - 0.009 ? 'PAID' : 'PENDING' } }),
    ])
    return reply.status(201).send({ message: 'Pago registrado', cashClosed: parsed.data.method === 'CASH' && !session })
  })

  // Anular (solo quien administra): vuelve el stock y se anulan los pagos
  app.post('/:clinicId/sales/:id/void', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.manageClinic))) return
    const parsed = z.object({ reason: z.string().trim().min(3, 'Escribí el motivo').max(200) }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const sale = await prisma.sale.findFirst({ where: { id, clinicId } })
    if (!sale) return reply.status(404).send({ message: 'Cobro no encontrado' })
    if (sale.status === 'VOID') return { message: 'Ya estaba anulado' }
    const byName = await actorName(req.user.sub)
    await prisma.$transaction(async (tx) => {
      await revertSaleStock(tx, id, byName)
      await tx.payment.updateMany({ where: { saleId: id, voidedAt: null }, data: { voidedAt: new Date() } })
      await tx.sale.update({ where: { id }, data: { status: 'VOID', voidedAt: new Date(), voidReason: parsed.data.reason } })
    })
    return { message: 'Cobro anulado' }
  })

  // ---------------------------------------------------------------
  // CUENTA CORRIENTE DEL CLIENTE
  // ---------------------------------------------------------------
  app.get('/:clinicId/clients/:clientId/account', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, clientId } = req.params as { clinicId: string; clientId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const sales = await prisma.sale.findMany({
      where: { clinicId, clientId, status: { not: 'VOID' } },
      orderBy: { date: 'desc' },
      take: 50,
      select: { id: true, number: true, date: true, total: true, paid: true, status: true, items: { select: { description: true } } },
    })
    const balance = round2(sales.filter((s) => s.status === 'PENDING').reduce((sum, s) => sum + (s.total - s.paid), 0))
    return { balance, sales }
  })

  // Pago a cuenta: se aplica a los cobros pendientes más viejos primero
  app.post('/:clinicId/clients/:clientId/payments', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, clientId } = req.params as { clinicId: string; clientId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = paymentSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const pending = await prisma.sale.findMany({ where: { clinicId, clientId, status: 'PENDING' }, orderBy: { date: 'asc' } })
    const debt = round2(pending.reduce((s, x) => s + (x.total - x.paid), 0))
    if (debt <= 0) return reply.status(400).send({ message: 'El cliente no tiene saldo pendiente' })
    if (parsed.data.amount > debt + 0.009) return reply.status(400).send({ message: `El saldo es de $${debt.toLocaleString('es-AR')}` })
    const session = parsed.data.method === 'CASH' ? await openSession(clinicId) : null
    const byName = await actorName(req.user.sub)
    let remaining = parsed.data.amount
    await prisma.$transaction(async (tx) => {
      for (const s of pending) {
        if (remaining <= 0.009) break
        const apply = round2(Math.min(remaining, s.total - s.paid))
        const paid = round2(s.paid + apply)
        await tx.payment.create({ data: { clinicId, saleId: s.id, amount: apply, method: parsed.data.method, note: parsed.data.note ?? 'Pago a cuenta', byName, cashSessionId: session?.id ?? null } })
        await tx.sale.update({ where: { id: s.id }, data: { paid, status: paid >= s.total - 0.009 ? 'PAID' : 'PENDING' } })
        remaining = round2(remaining - apply)
      }
    })
    return reply.status(201).send({ message: 'Pago registrado', cashClosed: parsed.data.method === 'CASH' && !session })
  })

  // Clientes con saldo pendiente (para el panel y los reportes)
  app.get('/:clinicId/receivables', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const pending = await prisma.sale.findMany({
      where: { clinicId, status: 'PENDING' },
      select: { total: true, paid: true, date: true, client: { select: { id: true, name: true, lastname: true, phone: true } } },
    })
    const byClient = new Map<string, { client: (typeof pending)[number]['client']; balance: number; oldest: Date }>()
    for (const s of pending) {
      const row = byClient.get(s.client.id) ?? { client: s.client, balance: 0, oldest: s.date }
      row.balance = round2(row.balance + s.total - s.paid)
      if (s.date < row.oldest) row.oldest = s.date
      byClient.set(s.client.id, row)
    }
    return [...byClient.values()].sort((a, b) => b.balance - a.balance)
  })

  // ---------------------------------------------------------------
  // CAJA
  // ---------------------------------------------------------------
  const sessionSummary = async (sessionId: string) => {
    const [session, payments, movements] = await Promise.all([
      prisma.cashSession.findUniqueOrThrow({ where: { id: sessionId } }),
      prisma.payment.findMany({ where: { cashSessionId: sessionId, voidedAt: null }, select: { amount: true } }),
      prisma.cashMovement.findMany({ where: { sessionId }, orderBy: { at: 'desc' } }),
    ])
    const cashIn = round2(payments.reduce((s, p) => s + p.amount, 0))
    const deposits = round2(movements.filter((m) => m.type === 'DEPOSIT').reduce((s, m) => s + m.amount, 0))
    const outs = round2(movements.filter((m) => m.type !== 'DEPOSIT').reduce((s, m) => s + m.amount, 0))
    return { session, movements, cashIn, deposits, outs, expected: round2(session.openingCash + cashIn + deposits - outs) }
  }

  // Estado de la caja y lo cobrado en el día (todos los medios)
  app.get('/:clinicId/cash', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const q = req.query as { from?: string; to?: string }
    const from = q.from ? new Date(q.from) : new Date(Date.now() - DAY_MS)
    const to = q.to ? new Date(q.to) : new Date()
    const session = await openSession(clinicId)
    const [summary, payments, lastClosed] = await Promise.all([
      session ? sessionSummary(session.id) : Promise.resolve(null),
      prisma.payment.findMany({
        where: { clinicId, voidedAt: null, at: { gte: from, lt: to } },
        orderBy: { at: 'desc' },
        include: { sale: { select: { id: true, number: true, client: { select: { name: true, lastname: true } } } } },
      }),
      prisma.cashSession.findFirst({ where: { clinicId, closedAt: { not: null } }, orderBy: { closedAt: 'desc' } }),
    ])
    return { open: summary, payments, lastClosed }
  })

  app.post('/:clinicId/cash/open', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = z.object({ openingCash: money() }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    if (await openSession(clinicId)) return reply.status(409).send({ message: 'La caja ya está abierta' })
    const session = await prisma.cashSession.create({ data: { clinicId, openingCash: parsed.data.openingCash, openedBy: await actorName(req.user.sub) } })
    return reply.status(201).send(session)
  })

  app.post('/:clinicId/cash/movements', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = z.object({
      type: z.enum(['EXPENSE', 'WITHDRAWAL', 'DEPOSIT']),
      amount: money(0.01),
      description: z.string().trim().min(2, 'Contá de qué es').max(200),
    }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const session = await openSession(clinicId)
    if (!session) return reply.status(400).send({ message: 'Abrí la caja primero' })
    const movement = await prisma.cashMovement.create({ data: { ...parsed.data, sessionId: session.id, byName: await actorName(req.user.sub) } })
    return reply.status(201).send(movement)
  })

  app.post('/:clinicId/cash/close', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = z.object({ countedCash: money(), notes: z.string().trim().max(500).optional().nullable() }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const session = await openSession(clinicId)
    if (!session) return reply.status(400).send({ message: 'La caja no está abierta' })
    const { expected } = await sessionSummary(session.id)
    const closed = await prisma.cashSession.update({
      where: { id: session.id },
      data: {
        closedAt: new Date(), closedBy: await actorName(req.user.sub),
        expectedCash: expected, countedCash: parsed.data.countedCash,
        difference: round2(parsed.data.countedCash - expected), notes: parsed.data.notes ?? null,
      },
    })
    return closed
  })

  // Historial de cierres (solo quien administra)
  app.get('/:clinicId/cash/sessions', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.manageClinic))) return
    return prisma.cashSession.findMany({ where: { clinicId, closedAt: { not: null } }, orderBy: { closedAt: 'desc' }, take: 60 })
  })

  // ---------------------------------------------------------------
  // REPORTES (solo quien administra) — GET /clinics/:clinicId/reports?from&to
  // ---------------------------------------------------------------
  app.get('/:clinicId/reports', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.manageClinic))) return
    // tz = getTimezoneOffset() del navegador (180 en Argentina): agrupa por día local de la clínica
    const q = z.object({ from: z.string().datetime(), to: z.string().datetime(), tz: z.coerce.number().int().min(-840).max(840).default(180) }).safeParse(req.query)
    if (!q.success) return reply.status(400).send({ message: 'Rango inválido' })
    const from = new Date(q.data.from)
    const to = new Date(q.data.to)
    const [sales, payments, vets] = await Promise.all([
      prisma.sale.findMany({ where: { clinicId, status: { not: 'VOID' }, date: { gte: from, lt: to } }, include: { items: true } }),
      prisma.payment.findMany({ where: { clinicId, voidedAt: null, at: { gte: from, lt: to } }, select: { amount: true, method: true, at: true } }),
      prisma.clinicMember.findMany({ where: { clinicId }, select: { id: true, user: { select: { name: true, lastname: true } } } }),
    ])
    const billed = round2(sales.reduce((s, x) => s + x.total, 0))
    const collected = round2(payments.reduce((s, p) => s + p.amount, 0))
    const pendingInRange = round2(sales.reduce((s, x) => s + (x.total - x.paid), 0))

    const byMethod: Record<string, number> = {}
    for (const p of payments) byMethod[p.method] = round2((byMethod[p.method] ?? 0) + p.amount)

    const byDay: Record<string, { billed: number; collected: number }> = {}
    const dayKey = (d: Date) => new Date(d.getTime() - q.data.tz * 60_000).toISOString().slice(0, 10)
    for (const s of sales) { const k = dayKey(s.date); byDay[k] = byDay[k] ?? { billed: 0, collected: 0 }; byDay[k].billed = round2(byDay[k].billed + s.total) }
    for (const p of payments) { const k = dayKey(p.at); byDay[k] = byDay[k] ?? { billed: 0, collected: 0 }; byDay[k].collected = round2(byDay[k].collected + p.amount) }

    const byItem = new Map<string, { description: string; kind: string; quantity: number; total: number }>()
    for (const i of sales.flatMap((s) => s.items)) {
      const key = i.serviceId ? `s:${i.serviceId}` : i.productId ? `p:${i.productId}` : `o:${i.description.toLowerCase()}`
      const label = i.serviceId || i.productId ? i.description.split(':')[0].replace(/ \(\d+ días?\)$/, '') : i.description
      const row = byItem.get(key) ?? { description: label, kind: i.kind, quantity: 0, total: 0 }
      row.quantity = round2(row.quantity + i.quantity)
      row.total = round2(row.total + i.total)
      byItem.set(key, row)
    }

    const vetName = new Map(vets.map((v) => [v.id, `${v.user.name} ${v.user.lastname}`]))
    const byVet: Record<string, number> = {}
    for (const s of sales) { const k = s.vetId ? vetName.get(s.vetId) ?? 'Otro' : 'Sin asignar'; byVet[k] = round2((byVet[k] ?? 0) + s.total) }

    return {
      totals: { sales: sales.length, billed, collected, pendingInRange, averageTicket: sales.length ? round2(billed / sales.length) : 0 },
      byMethod,
      byDay: Object.entries(byDay).sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v })),
      byItem: [...byItem.values()].sort((a, b) => b.total - a.total).slice(0, 20),
      byVet: Object.entries(byVet).map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
    }
  })
}

// ==========================================================
// RECIBO PÚBLICO (GET /receipts/:code) — para mandarlo por WhatsApp o imprimirlo
// ==========================================================
export async function receiptRoutes(app: FastifyInstance) {
  app.get('/receipts/:code', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { code } = req.params as { code: string }
    const sale = await prisma.sale.findUnique({
      where: { receiptCode: code.trim().toUpperCase() },
      include: {
        clinic: { select: { name: true, address: true, city: true, province: true, phone: true, email: true, logoUrl: true } },
        client: { select: { name: true, lastname: true, dni: true } },
        items: { select: { description: true, quantity: true, unitPrice: true, discount: true, total: true } },
        payments: { where: { voidedAt: null }, select: { amount: true, method: true, at: true }, orderBy: { at: 'asc' } },
      },
    })
    if (!sale) return reply.status(404).send({ message: 'No existe un recibo con ese código' })
    const patient = sale.patientId ? await prisma.clinicPatient.findUnique({ where: { id: sale.patientId }, select: { name: true } }) : null
    return {
      number: sale.number, date: sale.date, subtotal: sale.subtotal, discount: sale.discount, total: sale.total, paid: sale.paid,
      status: sale.status, voidedAt: sale.voidedAt, notes: sale.notes,
      clinic: sale.clinic, client: sale.client, patient, items: sale.items, payments: sale.payments,
    }
  })
}
