import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { CAN, findClinicPatient, guardClinic } from '../lib/clinic.js'

// ==========================================================
// INTERNACIONES (/clinics/:clinicId/...) — etapa 3
// - Veterinarios: internan, cargan indicaciones, escriben la evolución y dan el alta.
// - Asistentes (STAFF) también: marcan dosis dadas u omitidas y cargan controles.
// - El dueño no ve la internación (decisión del producto).
// Los horarios de cada indicación se calculan en el front (lib/hospital.ts) a partir
// de startsAt + frequencyHours o de los horarios fijos.
// ==========================================================

const ROUTES = ['VO', 'SC', 'IM', 'IV', 'TOP', 'OTRA'] as const

const optText = (max = 1000) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null))
const optNum = (min: number, max: number) =>
  z.union([z.number(), z.string()]).optional().nullable()
    .transform((v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(',', '.'))))
    .refine((v) => v === null || (Number.isFinite(v) && v >= min && v <= max), { message: `Valor fuera de rango (${min} a ${max})` })
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? 'Datos inválidos'
const toInt = (v: number | null) => (v === null ? null : Math.round(v))

const admitSchema = z.object({
  admittedAt: z.string().datetime(),
  reason: z.string().trim().min(2, 'Ingresá el motivo de la internación').max(300),
  diagnosis: optText(1000),
  location: optText(60),
  vetId: z.string().optional().nullable().transform((v) => v || null),
  admissionWeightKg: optNum(0.01, 1500),
  vitalsEveryHours: optNum(1, 48),
})

const orderSchema = z.object({
  drug: z.string().trim().min(2, 'Ingresá el medicamento o fluido').max(100),
  presentation: z.string().trim().max(100).optional().default(''),
  dose: z.string().trim().max(60).optional().default(''),
  route: z.enum(ROUTES),
  frequencyHours: optNum(1, 168),
  times: z.string().trim().regex(/^(\d{2}:\d{2})(,\d{2}:\d{2})*$/, 'Horarios inválidos (ej: 08:00,20:00)').optional().nullable().or(z.literal('')).transform((v) => v || null),
  rateMlH: optNum(0.1, 5000),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().optional().nullable().transform((v) => v || null),
  instructions: optText(500),
}).refine((o) => o.frequencyHours || o.times || o.rateMlH, { message: 'Indicá la frecuencia, los horarios o la velocidad de infusión' })

const vitalsSchema = z.object({
  takenAt: z.string().datetime(),
  temperatureC: optNum(25, 46),
  heartRate: optNum(1, 500),
  respiratoryRate: optNum(1, 300),
  mucous: optText(60),
  capillaryRefill: optText(30),
  painScore: optNum(0, 4),
  appetite: optText(60),
  urine: optText(60),
  feces: optText(60),
  weightKg: optNum(0.01, 1500),
  notes: optText(1000),
})

export default async function clinicHospitalRoutes(app: FastifyInstance) {
  // Nombre de quien hace la acción (queda en la planilla aunque después deje la clínica)
  const actorName = async (userId: string) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, lastname: true } })
    return `${u.name} ${u.lastname}`
  }
  // Internación de la clínica (404 si no)
  const findHosp = (clinicId: string, id: string) => prisma.hospitalization.findFirst({ where: { id, clinicId } })

  // ---------------------------------------------------------------
  // TABLERO: internados con sus indicaciones, lo dado hoy y el último control
  // GET /clinics/:clinicId/hospitalizations?status=ACTIVE|DISCHARGED&from&to
  // ---------------------------------------------------------------
  app.get('/:clinicId/hospitalizations', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const q = req.query as { status?: string; from?: string; to?: string }
    const active = q.status !== 'DISCHARGED'
    const from = q.from ? new Date(q.from) : new Date(Date.now() - 24 * 3600_000)
    const to = q.to ? new Date(q.to) : new Date(Date.now() + 24 * 3600_000)
    return prisma.hospitalization.findMany({
      where: { clinicId, status: active ? 'ACTIVE' : 'DISCHARGED' },
      orderBy: active ? { admittedAt: 'asc' } : { dischargedAt: 'desc' },
      take: active ? 100 : 50,
      include: {
        patient: { select: { id: true, name: true, species: true, sex: true, alerts: true, client: { select: { name: true, lastname: true, phone: true } } } },
        vet: { select: { user: { select: { name: true, lastname: true } } } },
        orders: active ? { where: { stoppedAt: null } } : false,
        administrations: active ? { where: { scheduledAt: { gte: from, lt: to } } } : false,
        vitals: { orderBy: { takenAt: 'desc' }, take: 1 },
      },
    })
  })

  // INTERNAR (POST /clinics/:clinicId/patients/:patientId/hospitalizations)
  app.post('/:clinicId/patients/:patientId/hospitalizations', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, patientId } = req.params as { clinicId: string; patientId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    const patient = await findClinicPatient(reply, clinicId, patientId)
    if (!patient) return
    if (patient.deceasedAt) return reply.status(400).send({ message: 'El paciente figura como fallecido' })
    const parsed = admitSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const already = await prisma.hospitalization.findFirst({ where: { clinicId, patientId, status: 'ACTIVE' }, select: { id: true } })
    if (already) return reply.status(409).send({ message: 'El paciente ya está internado', id: already.id })
    const d = parsed.data
    if (d.vetId && !(await prisma.clinicMember.findFirst({ where: { id: d.vetId, clinicId } }))) {
      return reply.status(400).send({ message: 'El veterinario no es de esta clínica' })
    }
    const hosp = await prisma.hospitalization.create({
      data: { ...d, vitalsEveryHours: toInt(d.vitalsEveryHours), admittedAt: new Date(d.admittedAt), clinicId, patientId },
    })
    if (d.admissionWeightKg !== null) await prisma.clinicPatient.update({ where: { id: patientId }, data: { weightKg: d.admissionWeightKg } })
    return reply.status(201).send(hosp)
  })

  // DETALLE (GET /clinics/:clinicId/hospitalizations/:id)
  app.get('/:clinicId/hospitalizations/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const hosp = await prisma.hospitalization.findFirst({
      where: { id, clinicId },
      include: {
        patient: { include: { client: { select: { id: true, name: true, lastname: true, phone: true } } } },
        vet: { select: { id: true, user: { select: { name: true, lastname: true } } } },
        orders: { orderBy: { createdAt: 'asc' } },
        administrations: { orderBy: { scheduledAt: 'asc' } },
        vitals: { orderBy: { takenAt: 'asc' } },
        notes: { orderBy: { at: 'desc' } },
      },
    })
    if (!hosp) return reply.status(404).send({ message: 'Internación no encontrada' })
    return hosp
  })

  // Internación activa de un paciente (para mostrarla en su ficha)
  app.get('/:clinicId/patients/:patientId/hospitalizations', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, patientId } = req.params as { clinicId: string; patientId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    return prisma.hospitalization.findMany({
      where: { clinicId, patientId },
      orderBy: { admittedAt: 'desc' },
      take: 20,
      select: { id: true, status: true, admittedAt: true, dischargedAt: true, dischargeType: true, reason: true, location: true },
    })
  })

  // EDITAR DATOS (PUT /clinics/:clinicId/hospitalizations/:id)
  app.put('/:clinicId/hospitalizations/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    if (!(await findHosp(clinicId, id))) return reply.status(404).send({ message: 'Internación no encontrada' })
    const parsed = admitSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const d = parsed.data
    return prisma.hospitalization.update({ where: { id }, data: { ...d, vitalsEveryHours: toInt(d.vitalsEveryHours), admittedAt: new Date(d.admittedAt) } })
  })

  // ALTA (POST /clinics/:clinicId/hospitalizations/:id/discharge)
  app.post('/:clinicId/hospitalizations/:id/discharge', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    const hosp = await findHosp(clinicId, id)
    if (!hosp) return reply.status(404).send({ message: 'Internación no encontrada' })
    if (hosp.status === 'DISCHARGED') return reply.status(400).send({ message: 'Ya tiene el alta' })
    const parsed = z.object({
      type: z.enum(['MEDICAL', 'VOLUNTARY', 'TRANSFER', 'DECEASED']),
      at: z.string().datetime(),
      summary: z.string().trim().min(3, 'Escribí la epicrisis').max(5000),
    }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const at = new Date(parsed.data.at)
    await prisma.$transaction([
      prisma.hospitalization.update({
        where: { id },
        data: { status: 'DISCHARGED', dischargedAt: at, dischargeType: parsed.data.type, dischargeSummary: parsed.data.summary },
      }),
      // Las indicaciones que seguían activas se cierran con el alta
      prisma.hospOrder.updateMany({ where: { hospitalizationId: id, stoppedAt: null }, data: { stoppedAt: at } }),
      ...(parsed.data.type === 'DECEASED' ? [prisma.clinicPatient.update({ where: { id: hosp.patientId }, data: { deceasedAt: at } })] : []),
    ])
    return { message: 'Alta registrada' }
  })

  // ---------------------------------------------------------------
  // INDICACIONES (solo veterinarios)
  // ---------------------------------------------------------------
  app.post('/:clinicId/hospitalizations/:id/orders', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    const hosp = await findHosp(clinicId, id)
    if (!hosp) return reply.status(404).send({ message: 'Internación no encontrada' })
    if (hosp.status !== 'ACTIVE') return reply.status(400).send({ message: 'La internación ya tiene el alta' })
    const parsed = orderSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const d = parsed.data
    const order = await prisma.hospOrder.create({
      data: {
        ...d, frequencyHours: toInt(d.frequencyHours),
        startsAt: new Date(d.startsAt), endsAt: d.endsAt ? new Date(d.endsAt) : null,
        hospitalizationId: id, createdBy: await actorName(req.user.sub),
      },
    })
    // Lo indicado también queda en el listado de medicamentos de la clínica
    await prisma.clinicMedication.upsert({
      where: { clinicId_name_presentation: { clinicId, name: d.drug, presentation: d.presentation } },
      create: { clinicId, name: d.drug, presentation: d.presentation, defaultDose: d.dose || null },
      update: {},
    })
    return reply.status(201).send(order)
  })

  app.put('/:clinicId/hospitalizations/:id/orders/:orderId', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id, orderId } = req.params as { clinicId: string; id: string; orderId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    if (!(await findHosp(clinicId, id))) return reply.status(404).send({ message: 'Internación no encontrada' })
    const parsed = orderSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const d = parsed.data
    const { count } = await prisma.hospOrder.updateMany({
      where: { id: orderId, hospitalizationId: id },
      data: { ...d, frequencyHours: toInt(d.frequencyHours), startsAt: new Date(d.startsAt), endsAt: d.endsAt ? new Date(d.endsAt) : null },
    })
    if (count === 0) return reply.status(404).send({ message: 'Indicación no encontrada' })
    return { message: 'Indicación actualizada' }
  })

  // Suspender (o reactivar) una indicación
  app.post('/:clinicId/hospitalizations/:id/orders/:orderId/stop', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id, orderId } = req.params as { clinicId: string; id: string; orderId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    if (!(await findHosp(clinicId, id))) return reply.status(404).send({ message: 'Internación no encontrada' })
    const { resume } = (req.body ?? {}) as { resume?: boolean }
    const { count } = await prisma.hospOrder.updateMany({ where: { id: orderId, hospitalizationId: id }, data: { stoppedAt: resume ? null : new Date() } })
    if (count === 0) return reply.status(404).send({ message: 'Indicación no encontrada' })
    return { message: resume ? 'Indicación reactivada' : 'Indicación suspendida' }
  })

  // ---------------------------------------------------------------
  // PLANILLA: marcar dosis dada u omitida (también asistentes)
  // ---------------------------------------------------------------
  app.post('/:clinicId/hospitalizations/:id/administrations', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    const member = await guardClinic(reply, clinicId, req.user.sub)
    if (!member) return
    if (!(await findHosp(clinicId, id))) return reply.status(404).send({ message: 'Internación no encontrada' })
    const parsed = z.object({
      orderId: z.string(),
      scheduledAt: z.string().datetime(),
      status: z.enum(['GIVEN', 'SKIPPED']),
      note: optText(300),
    }).refine((a) => a.status === 'GIVEN' || a.note, { message: 'Contá por qué no se dio' }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const order = await prisma.hospOrder.findFirst({ where: { id: parsed.data.orderId, hospitalizationId: id } })
    if (!order) return reply.status(404).send({ message: 'Indicación no encontrada' })
    const scheduledAt = new Date(parsed.data.scheduledAt)
    const byName = await actorName(req.user.sub)
    const data = { status: parsed.data.status, note: parsed.data.note, byName, byMemberId: member.id, doneAt: new Date() }
    return prisma.hospAdministration.upsert({
      where: { orderId_scheduledAt: { orderId: order.id, scheduledAt } },
      create: { ...data, orderId: order.id, scheduledAt, hospitalizationId: id },
      update: data,
    })
  })

  // Deshacer una marca de la planilla
  app.delete('/:clinicId/hospitalizations/:id/administrations/:adminId', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id, adminId } = req.params as { clinicId: string; id: string; adminId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    if (!(await findHosp(clinicId, id))) return reply.status(404).send({ message: 'Internación no encontrada' })
    await prisma.hospAdministration.deleteMany({ where: { id: adminId, hospitalizationId: id } })
    return { message: 'Marca deshecha' }
  })

  // ---------------------------------------------------------------
  // CONTROLES (también asistentes) y EVOLUCIÓN (solo veterinarios)
  // ---------------------------------------------------------------
  app.post('/:clinicId/hospitalizations/:id/vitals', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    const member = await guardClinic(reply, clinicId, req.user.sub)
    if (!member) return
    const hosp = await findHosp(clinicId, id)
    if (!hosp) return reply.status(404).send({ message: 'Internación no encontrada' })
    const parsed = vitalsSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const d = parsed.data
    const vitals = await prisma.hospVitals.create({
      data: {
        ...d, takenAt: new Date(d.takenAt),
        heartRate: toInt(d.heartRate), respiratoryRate: toInt(d.respiratoryRate), painScore: toInt(d.painScore),
        hospitalizationId: id, byName: await actorName(req.user.sub), byMemberId: member.id,
      },
    })
    if (d.weightKg !== null) await prisma.clinicPatient.update({ where: { id: hosp.patientId }, data: { weightKg: d.weightKg } })
    return reply.status(201).send(vitals)
  })

  app.delete('/:clinicId/hospitalizations/:id/vitals/:vitalsId', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id, vitalsId } = req.params as { clinicId: string; id: string; vitalsId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    if (!(await findHosp(clinicId, id))) return reply.status(404).send({ message: 'Internación no encontrada' })
    await prisma.hospVitals.deleteMany({ where: { id: vitalsId, hospitalizationId: id } })
    return { message: 'Control borrado' }
  })

  app.post('/:clinicId/hospitalizations/:id/notes', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    const member = await guardClinic(reply, clinicId, req.user.sub, CAN.clinical)
    if (!member) return
    if (!(await findHosp(clinicId, id))) return reply.status(404).send({ message: 'Internación no encontrada' })
    const parsed = z.object({ text: z.string().trim().min(2, 'Escribí la evolución').max(5000) }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const note = await prisma.hospNote.create({
      data: { hospitalizationId: id, text: parsed.data.text, authorName: await actorName(req.user.sub), authorId: member.id },
    })
    return reply.status(201).send(note)
  })
}
