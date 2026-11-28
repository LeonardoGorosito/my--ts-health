import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { CAN, guardClinic } from '../lib/clinic.js'

// ==========================================================
// IMPORTAR CLIENTES Y PACIENTES (POST /clinics/:clinicId/import) — solo OWNER
// El front lee el Excel/CSV, arma un cliente con sus pacientes por dueño y manda
// los datos en tandas. Acá:
// - un cliente que ya existe (mismo DNI o mismo teléfono) se reutiliza y no se pisa;
// - un paciente con el mismo nombre en ese cliente se saltea (se puede importar dos veces sin duplicar).
// ==========================================================

const SPECIES = ['DOG', 'CAT', 'BIRD', 'RABBIT', 'RODENT', 'FERRET', 'REPTILE', 'FISH', 'HORSE', 'OTHER'] as const
const opt = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null)

const patientSchema = z.object({
  name: z.string().trim().min(1).max(60),
  species: z.enum(SPECIES),
  breed: opt(80),
  sex: z.enum(['Macho', 'Hembra']).optional().nullable().transform((v) => v || null),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().transform((v) => (v ? new Date(`${v}T00:00:00.000Z`) : null)),
  isCastrated: z.boolean().optional().default(false),
  microchip: opt(40),
  coat: opt(120),
  alerts: opt(300),
})

const clientSchema = z.object({
  name: z.string().trim().min(1).max(60),
  lastname: z.string().trim().min(1).max(60),
  dni: opt(15),
  phone: opt(30),
  email: z.string().trim().max(120).optional().nullable().transform((v) => (v && /^\S+@\S+\.\S+$/.test(v) ? v.toLowerCase() : null)),
  address: opt(200),
  notes: opt(1000),
  patients: z.array(patientSchema).max(30).default([]),
})

const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')
// Teléfono comparable: últimos 10 dígitos (sin 54 / 9 / 0 / 15 adelante)
const phoneKey = (s: string | null | undefined) => {
  const d = digits(s)
  return d.length >= 8 ? d.slice(-10) : ''
}

export default async function clinicImportRoutes(app: FastifyInstance) {
  app.post('/:clinicId/import', { preHandler: [authenticate], bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.manageClinic))) return
    const parsed = z.object({ clients: z.array(clientSchema).min(1).max(200) }).safeParse(req.body)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return reply.status(400).send({ message: `Hay un dato inválido (${issue?.path.join('.') ?? ''}): revisá el archivo` })
    }

    // Clientes existentes de la clínica, para reconocerlos por DNI o teléfono
    const existing = await prisma.clinicClient.findMany({ where: { clinicId }, select: { id: true, dni: true, phone: true } })
    const byDni = new Map<string, string>()
    const byPhone = new Map<string, string>()
    for (const c of existing) {
      if (digits(c.dni)) byDni.set(digits(c.dni), c.id)
      if (phoneKey(c.phone)) byPhone.set(phoneKey(c.phone), c.id)
    }

    const result = { clientsCreated: 0, clientsMatched: 0, patientsCreated: 0, patientsSkipped: 0 }
    for (const { patients, ...data } of parsed.data.clients) {
      let clientId = (digits(data.dni) && byDni.get(digits(data.dni))) || (phoneKey(data.phone) && byPhone.get(phoneKey(data.phone))) || null
      if (clientId) {
        result.clientsMatched++
      } else {
        const created = await prisma.clinicClient.create({ data: { ...data, clinicId } })
        clientId = created.id
        result.clientsCreated++
        if (digits(data.dni)) byDni.set(digits(data.dni), clientId)
        if (phoneKey(data.phone)) byPhone.set(phoneKey(data.phone), clientId)
      }
      if (patients.length === 0) continue
      const current = await prisma.clinicPatient.findMany({ where: { clinicId, clientId }, select: { name: true } })
      const names = new Set(current.map((p) => p.name.trim().toLowerCase()))
      const fresh = patients.filter((p) => {
        const key = p.name.trim().toLowerCase()
        if (names.has(key)) return false
        names.add(key)
        return true
      })
      result.patientsSkipped += patients.length - fresh.length
      if (fresh.length) {
        await prisma.clinicPatient.createMany({ data: fresh.map((p) => ({ ...p, clinicId, clientId: clientId! })) })
        result.patientsCreated += fresh.length
      }
    }
    req.log.info({ clinicId, ...result }, 'Importación de clientes')
    return result
  })
}
