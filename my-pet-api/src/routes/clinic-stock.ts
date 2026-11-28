import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { CAN, guardClinic } from '../lib/clinic.js'
import { StockError, takeFromStock } from '../lib/stock.js'

// ==========================================================
// STOCK (/clinics/:clinicId/stock/...) — etapa 4
// Cualquier persona del equipo carga ingresos y usos; borrar productos, solo veterinarios.
// ==========================================================

const DAY_MS = 24 * 60 * 60 * 1000
const KINDS = ['MEDICATION', 'VACCINE', 'SUPPLY', 'RETAIL'] as const
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? 'Datos inválidos'
const num = (min: number, max: number, msg = 'Cantidad inválida') =>
  z.union([z.number(), z.string()]).transform((v) => Number(String(v).replace(',', '.'))).refine((v) => Number.isFinite(v) && v >= min && v <= max, { message: msg })
const optNum = (min: number, max: number) =>
  z.union([z.number(), z.string()]).optional().nullable()
    .transform((v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(',', '.'))))
    .refine((v) => v === null || (Number.isFinite(v) && v >= min && v <= max), { message: 'Valor fuera de rango' })

const productSchema = z.object({
  name: z.string().trim().min(2, 'Ingresá el nombre').max(100),
  presentation: z.string().trim().max(100).optional().default(''),
  kind: z.enum(KINDS),
  unit: z.string().trim().min(1).max(30).default('unidad'),
  minStock: optNum(0, 1_000_000),
  defaultDose: z.string().trim().max(60).optional().nullable().transform((v) => v || null),
})

const lotSchema = z.object({
  lot: z.string().trim().max(60).optional().default(''),
  expiresAt: z.string().optional().nullable().transform((v) => (v ? new Date(v) : null)),
  quantity: num(0.001, 1_000_000),
  unitCost: optNum(0, 100_000_000),
  supplier: z.string().trim().max(100).optional().nullable().transform((v) => v || null),
})

const movementSchema = z.object({
  type: z.enum(['USE', 'ADJUST', 'WASTE', 'EXPIRED']),
  quantity: num(-1_000_000, 1_000_000).refine((v) => v !== 0, { message: 'La cantidad no puede ser 0' }),
  lotId: z.string().optional().nullable().transform((v) => v || null),
  reason: z.string().trim().max(200).optional().nullable().transform((v) => v || null),
})

export default async function clinicStockRoutes(app: FastifyInstance) {
  const actorName = async (userId: string) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, lastname: true } })
    return `${u.name} ${u.lastname}`
  }

  // ---------------------------------------------------------------
  // LISTADO CON TOTALES Y ALERTAS (GET /clinics/:clinicId/stock)
  // ---------------------------------------------------------------
  app.get('/:clinicId/stock', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const products = await prisma.clinicMedication.findMany({
      where: { clinicId, tracked: true },
      orderBy: { name: 'asc' },
      include: { lots: { where: { quantity: { gt: 0 } }, orderBy: [{ expiresAt: { sort: 'asc', nulls: 'last' } }] } },
    })
    const now = Date.now()
    return products.map((p) => {
      const total = p.lots.reduce((s, l) => s + l.quantity, 0)
      const nextExpiry = p.lots.find((l) => l.expiresAt)?.expiresAt ?? null
      return {
        ...p,
        total,
        nextExpiry,
        low: p.minStock !== null && total <= p.minStock,
        expiringSoon: p.lots.some((l) => l.expiresAt && l.expiresAt.getTime() - now <= 60 * DAY_MS && l.expiresAt.getTime() >= now),
        expired: p.lots.some((l) => l.expiresAt && l.expiresAt.getTime() < now),
      }
    })
  })

  // Lotes disponibles para aplicar (selector del formulario de vacunas)
  app.get('/:clinicId/stock/lots', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    return prisma.stockLot.findMany({
      where: { clinicId, quantity: { gt: 0 }, product: { tracked: true } },
      orderBy: [{ product: { name: 'asc' } }, { expiresAt: { sort: 'asc', nulls: 'last' } }],
      include: { product: { select: { id: true, name: true, presentation: true, kind: true, unit: true } } },
    })
  })

  // ---------------------------------------------------------------
  // PRODUCTOS
  // ---------------------------------------------------------------
  // Alta: si ya estaba en el listado de medicamentos, se activa el control de stock
  app.post('/:clinicId/stock/products', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = productSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const d = parsed.data
    const product = await prisma.clinicMedication.upsert({
      where: { clinicId_name_presentation: { clinicId, name: d.name, presentation: d.presentation } },
      create: { ...d, clinicId, tracked: true },
      update: { kind: d.kind, unit: d.unit, minStock: d.minStock, tracked: true, ...(d.defaultDose ? { defaultDose: d.defaultDose } : {}) },
    })
    return reply.status(201).send(product)
  })

  app.put('/:clinicId/stock/products/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = productSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    try {
      const { count } = await prisma.clinicMedication.updateMany({ where: { id, clinicId }, data: parsed.data })
      if (count === 0) return reply.status(404).send({ message: 'Producto no encontrado' })
    } catch {
      return reply.status(409).send({ message: 'Ya existe un producto con ese nombre y presentación' })
    }
    return { message: 'Producto actualizado' }
  })

  // Dejar de controlar el stock (queda en el listado para recetar, con su historial)
  app.delete('/:clinicId/stock/products/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    const { count } = await prisma.clinicMedication.updateMany({ where: { id, clinicId }, data: { tracked: false } })
    if (count === 0) return reply.status(404).send({ message: 'Producto no encontrado' })
    return { message: 'Producto quitado del stock' }
  })

  // Detalle: lotes y últimos movimientos
  app.get('/:clinicId/stock/products/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const product = await prisma.clinicMedication.findFirst({
      where: { id, clinicId },
      include: {
        lots: { orderBy: [{ quantity: 'desc' }, { expiresAt: { sort: 'asc', nulls: 'last' } }] },
        movements: { orderBy: { at: 'desc' }, take: 200, include: { lot: { select: { lot: true } } } },
      },
    })
    if (!product) return reply.status(404).send({ message: 'Producto no encontrado' })
    return product
  })

  // ---------------------------------------------------------------
  // INGRESO DE UN LOTE (POST /clinics/:clinicId/stock/products/:id/lots)
  // ---------------------------------------------------------------
  app.post('/:clinicId/stock/products/:id/lots', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const product = await prisma.clinicMedication.findFirst({ where: { id, clinicId } })
    if (!product) return reply.status(404).send({ message: 'Producto no encontrado' })
    const parsed = lotSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const d = parsed.data
    const byName = await actorName(req.user.sub)
    const lot = await prisma.$transaction(async (tx) => {
      // Mismo lote y vencimiento que uno existente: se suma ahí
      const existing = await tx.stockLot.findFirst({ where: { clinicId, productId: id, lot: d.lot, expiresAt: d.expiresAt } })
      const saved = existing
        ? await tx.stockLot.update({ where: { id: existing.id }, data: { quantity: { increment: d.quantity }, initialQuantity: { increment: d.quantity }, unitCost: d.unitCost ?? existing.unitCost, supplier: d.supplier ?? existing.supplier } })
        : await tx.stockLot.create({ data: { ...d, clinicId, productId: id, initialQuantity: d.quantity } })
      await tx.stockMovement.create({ data: { clinicId, productId: id, lotId: saved.id, type: 'IN', quantity: d.quantity, reason: d.supplier ? `Compra a ${d.supplier}` : 'Ingreso', byName } })
      if (!product.tracked) await tx.clinicMedication.update({ where: { id }, data: { tracked: true } })
      return saved
    })
    return reply.status(201).send(lot)
  })

  // ---------------------------------------------------------------
  // USO, AJUSTE, MERMA, VENCIDO (POST /clinics/:clinicId/stock/products/:id/movements)
  // quantity > 0 descuenta (uso, merma, vencido); en ADJUST el signo indica si suma o resta
  // ---------------------------------------------------------------
  app.post('/:clinicId/stock/products/:id/movements', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const product = await prisma.clinicMedication.findFirst({ where: { id, clinicId } })
    if (!product) return reply.status(404).send({ message: 'Producto no encontrado' })
    const parsed = movementSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const d = parsed.data
    const byName = await actorName(req.user.sub)
    try {
      await prisma.$transaction(async (tx) => {
        if (d.type === 'ADJUST' && d.quantity > 0) {
          // Ajuste positivo: se suma a un lote (el indicado o el que vence antes)
          const lot = d.lotId
            ? await tx.stockLot.findFirst({ where: { id: d.lotId, clinicId, productId: id } })
            : await tx.stockLot.findFirst({ where: { clinicId, productId: id }, orderBy: [{ expiresAt: { sort: 'asc', nulls: 'last' } }] })
          if (!lot) throw new StockError('No hay lotes: cargá un ingreso')
          await tx.stockLot.update({ where: { id: lot.id }, data: { quantity: { increment: d.quantity } } })
          await tx.stockMovement.create({ data: { clinicId, productId: id, lotId: lot.id, type: 'ADJUST', quantity: d.quantity, reason: d.reason, byName } })
        } else {
          await takeFromStock(tx, { clinicId, productId: id, quantity: Math.abs(d.quantity), lotId: d.lotId, type: d.type, reason: d.reason, byName })
        }
      })
    } catch (error) {
      if (error instanceof StockError) return reply.status(400).send({ message: error.message })
      throw error
    }
    return reply.status(201).send({ message: 'Movimiento registrado' })
  })
}
