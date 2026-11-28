import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { CAN, findClinicPatient, guardClinic } from '../lib/clinic.js'

// ==========================================================
// AGENDA Y PANEL DEL DÍA (/clinics/:clinicId/...) — etapa 2a
// Los rangos de fechas (from/to) los manda el front con la hora local de la clínica,
// así "hoy" es el día de la clínica y no el de UTC.
// ==========================================================

const DAY_MS = 24 * 60 * 60 * 1000
const STATUSES = ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'ATTENDED', 'NO_SHOW', 'CANCELLED'] as const

const appointmentSchema = z.object({
  patientId: z.string().min(1, 'Elegí el paciente'),
  vetId: z.string().optional().nullable().transform((v) => v || null),
  startsAt: z.string().datetime({ message: 'Fecha y hora inválidas' }),
  durationMin: z.number().int().min(5).max(480).default(30),
  reason: z.string().trim().min(2, 'Ingresá el motivo').max(200),
  notes: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
  status: z.enum(STATUSES).optional(),
  force: z.boolean().optional(), // guardar aunque se superponga con otro turno del mismo vete
})

const rangeSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  vetId: z.string().optional(),
})

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? 'Datos inválidos'

const appointmentInclude = {
  patient: {
    select: {
      id: true, name: true, species: true, sex: true, alerts: true,
      client: { select: { id: true, name: true, lastname: true, phone: true } },
    },
  },
  vet: { select: { id: true, user: { select: { name: true, lastname: true } } } },
} as const

export default async function clinicAgendaRoutes(app: FastifyInstance) {
  // Valida que el vete sea de la clínica y busca superposiciones con sus otros turnos
  async function checkAppointment(clinicId: string, data: { vetId: string | null; startsAt: Date; durationMin: number }, excludeId?: string) {
    if (data.vetId) {
      const vet = await prisma.clinicMember.findFirst({ where: { id: data.vetId, clinicId, role: { in: ['OWNER', 'VET'] } } })
      if (!vet) return { error: 'El veterinario no es de esta clínica' }
      const end = new Date(data.startsAt.getTime() + data.durationMin * 60_000)
      // Candidatos del mismo día; la superposición exacta se calcula acá (depende de la duración de cada uno)
      const sameDay = await prisma.appointment.findMany({
        where: {
          clinicId, vetId: data.vetId, status: { notIn: ['CANCELLED', 'NO_SHOW'] },
          startsAt: { gte: new Date(data.startsAt.getTime() - DAY_MS), lt: end },
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { startsAt: true, durationMin: true, patient: { select: { name: true } } },
      })
      const clash = sameDay.find((a) => a.startsAt < end && new Date(a.startsAt.getTime() + a.durationMin * 60_000) > data.startsAt)
      if (clash) return { overlap: `Se superpone con el turno de ${clash.patient.name}` }
    }
    return {}
  }

  // ---------------------------------------------------------------
  // LISTAR TURNOS (GET /clinics/:clinicId/appointments?from&to&vetId)
  // ---------------------------------------------------------------
  app.get('/:clinicId/appointments', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const q = rangeSchema.safeParse(req.query)
    if (!q.success) return reply.status(400).send({ message: 'Rango de fechas inválido' })
    const from = new Date(q.data.from)
    const to = new Date(q.data.to)
    if (to.getTime() - from.getTime() > 42 * DAY_MS) return reply.status(400).send({ message: 'El rango máximo es de 6 semanas' })
    return prisma.appointment.findMany({
      where: { clinicId, startsAt: { gte: from, lt: to }, ...(q.data.vetId ? { vetId: q.data.vetId === 'none' ? null : q.data.vetId } : {}) },
      orderBy: { startsAt: 'asc' },
      include: appointmentInclude,
    })
  })

  // Turnos de un paciente (próximos y últimos)
  app.get('/:clinicId/patients/:patientId/appointments', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, patientId } = req.params as { clinicId: string; patientId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    if (!(await findClinicPatient(reply, clinicId, patientId))) return
    return prisma.appointment.findMany({
      where: { clinicId, patientId, startsAt: { gte: new Date(Date.now() - 90 * DAY_MS) } },
      orderBy: { startsAt: 'desc' },
      take: 20,
      include: appointmentInclude,
    })
  })

  // ---------------------------------------------------------------
  // CREAR / EDITAR / CAMBIAR ESTADO / BORRAR
  // Cualquier persona del equipo (recepción incluida) maneja la agenda.
  // ---------------------------------------------------------------
  app.post('/:clinicId/appointments', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = appointmentSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const { force, status, ...d } = parsed.data
    if (!(await findClinicPatient(reply, clinicId, d.patientId))) return
    const data = { ...d, startsAt: new Date(d.startsAt) }
    const check = await checkAppointment(clinicId, data)
    if (check.error) return reply.status(400).send({ message: check.error })
    if (check.overlap && !force) return reply.status(409).send({ code: 'OVERLAP', message: check.overlap })
    const created = await prisma.appointment.create({ data: { ...data, clinicId, status: status ?? 'SCHEDULED' }, include: appointmentInclude })
    return reply.status(201).send(created)
  })

  app.put('/:clinicId/appointments/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const existing = await prisma.appointment.findFirst({ where: { id, clinicId } })
    if (!existing) return reply.status(404).send({ message: 'Turno no encontrado' })
    const parsed = appointmentSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const { force, ...d } = parsed.data
    if (!(await findClinicPatient(reply, clinicId, d.patientId))) return
    const data = { ...d, startsAt: new Date(d.startsAt) }
    const check = await checkAppointment(clinicId, data, id)
    if (check.error) return reply.status(400).send({ message: check.error })
    if (check.overlap && !force) return reply.status(409).send({ code: 'OVERLAP', message: check.overlap })
    return prisma.appointment.update({ where: { id }, data, include: appointmentInclude })
  })

  app.patch('/:clinicId/appointments/:id/status', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const parsed = z.object({ status: z.enum(STATUSES) }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: 'Estado inválido' })
    const { count } = await prisma.appointment.updateMany({ where: { id, clinicId }, data: { status: parsed.data.status } })
    if (count === 0) return reply.status(404).send({ message: 'Turno no encontrado' })
    return { message: 'Estado actualizado' }
  })

  app.delete('/:clinicId/appointments/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const { count } = await prisma.appointment.deleteMany({ where: { id, clinicId } })
    if (count === 0) return reply.status(404).send({ message: 'Turno no encontrado' })
    return { message: 'Turno eliminado' }
  })

  // ---------------------------------------------------------------
  // PANEL DEL DÍA (GET /clinics/:clinicId/dashboard?from&to)
  // from/to = el día de hoy en la hora local de la clínica
  // ---------------------------------------------------------------
  app.get('/:clinicId/dashboard', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.any))) return
    const q = rangeSchema.extend({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(req.query)
    if (!q.success) return reply.status(400).send({ message: 'Rango de fechas inválido' })
    const dayStart = new Date(q.data.from)
    const dayEnd = new Date(q.data.to)
    // Vencimientos y controles son fechas de calendario (medianoche UTC): usamos el día local que manda el front
    const todayCal = new Date(`${q.data.day}T00:00:00Z`)

    const patientSelect = { select: { id: true, name: true, species: true, sex: true, deceasedAt: true, client: { select: { name: true, lastname: true, phone: true } } } }

    const [appointments, preventives, controls] = await Promise.all([
      prisma.appointment.findMany({
        where: { clinicId, startsAt: { gte: dayStart, lt: dayEnd } },
        orderBy: { startsAt: 'asc' },
        include: appointmentInclude,
      }),
      // Vencen en los próximos 7 días o vencieron hace menos de 30
      prisma.clinicPreventive.findMany({
        where: {
          clinicId,
          nextDueDate: { gte: new Date(todayCal.getTime() - 30 * DAY_MS), lte: new Date(todayCal.getTime() + 7 * DAY_MS) },
          patient: { deceasedAt: null },
        },
        orderBy: { nextDueDate: 'asc' },
        include: { patient: patientSelect },
      }),
      prisma.clinicalRecord.findMany({
        where: { clinicId, nextControl: { gte: todayCal, lte: new Date(todayCal.getTime() + 7 * DAY_MS) }, patient: { deceasedAt: null } },
        orderBy: { nextControl: 'asc' },
        select: { id: true, nextControl: true, reason: true, patient: patientSelect },
      }),
    ])

    // Si después de ese vencimiento ya se aplicó otra dosis del mismo producto, no hace falta avisar
    const later = preventives.length
      ? await prisma.clinicPreventive.findMany({
          where: { clinicId, patientId: { in: [...new Set(preventives.map((p) => p.patientId))] } },
          select: { patientId: true, name: true, dateApplied: true },
        })
      : []
    const pending = preventives.filter((p) =>
      !later.some((l) => l.patientId === p.patientId && l.name.toLowerCase() === p.name.toLowerCase() && l.dateApplied > p.dateApplied),
    )

    // Stock: productos bajo el mínimo y lotes que vencen en 60 días (o ya vencidos con unidades)
    const [tracked, expiringLots] = await Promise.all([
      prisma.clinicMedication.findMany({
        where: { clinicId, tracked: true, minStock: { not: null } },
        select: { id: true, name: true, presentation: true, unit: true, minStock: true, lots: { select: { quantity: true } } },
      }),
      prisma.stockLot.findMany({
        where: { clinicId, quantity: { gt: 0 }, expiresAt: { lte: new Date(todayCal.getTime() + 60 * DAY_MS) }, product: { tracked: true } },
        orderBy: { expiresAt: 'asc' },
        take: 20,
        select: { id: true, lot: true, expiresAt: true, quantity: true, product: { select: { id: true, name: true, presentation: true, unit: true } } },
      }),
    ])
    const lowStock = tracked
      .map((p) => ({ id: p.id, name: p.name, presentation: p.presentation, unit: p.unit, minStock: p.minStock, total: p.lots.reduce((s, l) => s + l.quantity, 0) }))
      .filter((p) => p.total <= (p.minStock ?? 0))

    return { appointments, preventives: pending, controls, stock: { lowStock, expiringLots } }
  })
}
