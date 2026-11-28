import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import {
  CAN, consentImageUrl, destroyConsentImage, findClinicPatient, guardClinic, readMultipart, uploadConsentImage,
} from '../lib/clinic.js'

// ==========================================================
// CONSENTIMIENTOS INFORMADOS (/clinics/:clinicId/...)
// - Los arma un veterinario (OWNER o VET) desde una plantilla, con el texto ya completado.
// - La firma la puede tomar cualquiera del equipo (muchas veces es la recepción):
//   en pantalla (imagen PNG) o subiendo la foto del papel firmado.
// - Firmado no se edita: solo se anula con motivo. Las imágenes son privadas (URL firmada).
// ==========================================================

const KINDS = ['SURGERY', 'ANESTHESIA', 'SEDATION', 'EUTHANASIA', 'HOSPITALIZATION', 'OTHER'] as const
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? 'Datos inválidos'

const consentSchema = z.object({
  kind: z.enum(KINDS),
  title: z.string().trim().min(3, 'Poné un título').max(120),
  body: z.string().trim().min(20, 'El texto es muy corto').max(20_000),
  procedure: z.string().trim().max(300).optional().nullable().transform((v) => v || null),
  vetId: z.string().optional().nullable().transform((v) => v || null),
})

const templateSchema = z.object({
  kind: z.enum(KINDS),
  title: z.string().trim().min(3, 'Poné un título').max(120),
  body: z.string().trim().min(20, 'El texto es muy corto').max(20_000),
})

const signSchema = z.object({
  method: z.enum(['SCREEN', 'PAPER']),
  signerName: z.string().trim().min(3, 'Escribí el nombre de quien firma').max(120),
  signerDni: z.string().trim().max(15).optional().transform((v) => v || null),
  signerRelation: z.string().trim().max(60).optional().transform((v) => v || null),
})

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif']

const actorName = async (userId: string) => {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, lastname: true } })
  return `${u.name} ${u.lastname}`
}

export default async function clinicConsentRoutes(app: FastifyInstance) {
  // ---------- Plantillas propias de la clínica ----------
  app.get('/:clinicId/consent-templates', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    return prisma.consentTemplate.findMany({ where: { clinicId }, orderBy: { title: 'asc' } })
  })

  app.post('/:clinicId/consent-templates', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    const parsed = templateSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const t = await prisma.consentTemplate.upsert({
      where: { clinicId_title: { clinicId, title: parsed.data.title } },
      create: { ...parsed.data, clinicId },
      update: { kind: parsed.data.kind, body: parsed.data.body },
    })
    return reply.status(201).send(t)
  })

  app.delete('/:clinicId/consent-templates/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    await prisma.consentTemplate.deleteMany({ where: { id, clinicId } })
    return { message: 'Plantilla borrada' }
  })

  // ---------- Consentimientos de un paciente ----------
  app.get('/:clinicId/patients/:patientId/consents', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, patientId } = req.params as { clinicId: string; patientId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    return prisma.clinicConsent.findMany({
      where: { clinicId, patientId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, kind: true, title: true, procedure: true, status: true, signedAt: true, signerName: true, signatureMethod: true, createdAt: true, createdBy: true },
    })
  })

  app.post('/:clinicId/patients/:patientId/consents', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, patientId } = req.params as { clinicId: string; patientId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    if (!(await findClinicPatient(reply, clinicId, patientId))) return
    const parsed = consentSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    if (parsed.data.vetId && !(await prisma.clinicMember.findFirst({ where: { id: parsed.data.vetId, clinicId } }))) {
      return reply.status(400).send({ message: 'Ese veterinario no es del equipo' })
    }
    const consent = await prisma.clinicConsent.create({ data: { ...parsed.data, clinicId, patientId, createdBy: await actorName(req.user.sub) } })
    return reply.status(201).send({ id: consent.id })
  })

  app.get('/:clinicId/consents/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    const c = await prisma.clinicConsent.findFirst({
      where: { id, clinicId },
      include: {
        clinic: { select: { name: true, address: true, city: true, province: true, phone: true, logoUrl: true } },
        patient: {
          select: {
            id: true, name: true, species: true, breed: true, sex: true, birthDate: true, weightKg: true, microchip: true,
            client: { select: { id: true, name: true, lastname: true, dni: true, phone: true, address: true } },
          },
        },
      },
    })
    if (!c) return reply.status(404).send({ message: 'Consentimiento no encontrado' })
    const vet = c.vetId
      ? await prisma.clinicMember.findUnique({ where: { id: c.vetId }, select: { licenseNumber: true, licenseIssuer: true, user: { select: { name: true, lastname: true } } } })
      : null
    const { signatureId, paperId, ...rest } = c
    return { ...rest, vet, signatureUrl: consentImageUrl(signatureId), paperUrl: consentImageUrl(paperId) }
  })

  // Corregir el texto mientras no está firmado
  app.put('/:clinicId/consents/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    const parsed = consentSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const { count } = await prisma.clinicConsent.updateMany({ where: { id, clinicId, status: 'PENDING' }, data: parsed.data })
    if (count === 0) return reply.status(409).send({ message: 'Solo se puede editar mientras no está firmado' })
    return { message: 'Consentimiento actualizado' }
  })

  // Firmar (multipart): method, signerName, signerDni, signerRelation + file
  app.post('/:clinicId/consents/:id/sign', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    if (!req.isMultipart()) return reply.status(400).send({ message: 'Falta la firma' })
    const { fields, files } = await readMultipart(req.parts())
    const parsed = signSchema.safeParse(fields)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const file = files.file
    if (!file) return reply.status(400).send({ message: parsed.data.method === 'SCREEN' ? 'Falta la firma' : 'Subí la foto del papel firmado' })
    if (!IMAGE_TYPES.includes(file.mimetype)) return reply.status(400).send({ message: 'Subí una imagen (foto o captura)' })
    const consent = await prisma.clinicConsent.findFirst({ where: { id, clinicId } })
    if (!consent) return reply.status(404).send({ message: 'Consentimiento no encontrado' })
    if (consent.status !== 'PENDING') return reply.status(409).send({ message: consent.status === 'SIGNED' ? 'Ya está firmado' : 'Está anulado' })

    const publicId = await uploadConsentImage(file, parsed.data.method === 'SCREEN' ? 'signature' : 'paper')
    const { count } = await prisma.clinicConsent.updateMany({
      where: { id, clinicId, status: 'PENDING' },
      data: {
        status: 'SIGNED', signedAt: new Date(), signatureMethod: parsed.data.method,
        signerName: parsed.data.signerName, signerDni: parsed.data.signerDni, signerRelation: parsed.data.signerRelation,
        ...(parsed.data.method === 'SCREEN' ? { signatureId: publicId } : { paperId: publicId }),
      },
    })
    if (count === 0) {
      await destroyConsentImage(publicId)
      return reply.status(409).send({ message: 'Ya está firmado' })
    }
    return { message: 'Consentimiento firmado' }
  })

  app.post('/:clinicId/consents/:id/void', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    const parsed = z.object({ reason: z.string().trim().min(3, 'Escribí el motivo').max(200) }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const { count } = await prisma.clinicConsent.updateMany({ where: { id, clinicId, status: { not: 'VOID' } }, data: { status: 'VOID', voidedAt: new Date(), voidReason: parsed.data.reason } })
    if (count === 0) return reply.status(404).send({ message: 'Consentimiento no encontrado' })
    return { message: 'Consentimiento anulado' }
  })

  // Borrar uno sin firmar (por ejemplo, armado por error). Los firmados solo se anulan.
  app.delete('/:clinicId/consents/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    const { count } = await prisma.clinicConsent.deleteMany({ where: { id, clinicId, status: 'PENDING' } })
    if (count === 0) return reply.status(409).send({ message: 'Un consentimiento firmado no se borra: anulalo' })
    return { message: 'Borrado' }
  })
}
