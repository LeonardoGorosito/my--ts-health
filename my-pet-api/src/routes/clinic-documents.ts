import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { randomInt } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { CAN, findClinicPatient, guardClinic, readMultipart, uploadSignature, signatureUrl, destroySignature } from '../lib/clinic.js'

// ==========================================================
// RECETAS Y CERTIFICADOS (etapa 2b)
// - Firma solo un veterinario con la matrícula APROBADA.
// - Cada documento lleva un código de verificación: /documento/:code (público) muestra
//   el documento completo y si es auténtico o fue anulado. El QR impreso apunta ahí.
// - Receta compartida con un paciente vinculado: sus medicamentos se suman a los
//   tratamientos del dueño en la app (Treatment.clinicDocumentId).
// ==========================================================

const DAY_MS = 24 * 60 * 60 * 1000
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newVerifyCode = () => Array.from({ length: 12 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')

const itemSchema = z.object({
  drug: z.string().trim().min(2, 'Falta el nombre del medicamento').max(100),
  presentation: z.string().trim().max(100).optional().default(''),
  dose: z.string().trim().max(60).optional().default(''),
  frequencyHours: z.number().int().min(1).max(24 * 31),
  durationDays: z.number().int().min(1).max(3650).nullable(), // null = continuo
  instructions: z.string().trim().max(500).optional().default(''),
})

const documentSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('PRESCRIPTION'),
    date: z.string().min(1),
    shareWithOwner: z.boolean().default(false),
    content: z.object({
      items: z.array(itemSchema).min(1, 'Agregá al menos un medicamento').max(15),
      notes: z.string().trim().max(2000).optional().default(''),
    }),
  }),
  z.object({
    kind: z.enum(['CERT_VACCINATION', 'CERT_HEALTH', 'CERT_OTHER']),
    date: z.string().min(1),
    shareWithOwner: z.boolean().default(false),
    content: z.object({
      title: z.string().trim().min(3, 'Falta el título').max(120),
      body: z.string().trim().min(3, 'Falta el texto del certificado').max(5000),
      destination: z.string().trim().max(200).optional().default(''),
      vaccines: z.array(z.object({ name: z.string(), lot: z.string().nullable().optional(), dateApplied: z.string(), nextDueDate: z.string().nullable().optional() })).max(50).optional().default([]),
    }),
  }),
])

type PrescriptionItem = z.infer<typeof itemSchema>

export default async function clinicDocumentRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------
  // MI FIRMA (PUT /clinics/:clinicId/me/signature) — multipart: file
  // ---------------------------------------------------------------
  app.put('/:clinicId/me/signature', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    const { files } = await readMultipart(req.parts())
    const member = await guardClinic(reply, clinicId, req.user.sub, CAN.clinical)
    if (!member) return
    if (!files.file) return reply.status(400).send({ message: 'Subí una imagen de tu firma' })
    const signatureId = await uploadSignature(files.file)
    await destroySignature(member.signatureId)
    await prisma.clinicMember.update({ where: { id: member.id }, data: { signatureId } })
    return { signatureUrl: signatureUrl(signatureId) }
  })

  app.get('/:clinicId/me/signature', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    const member = await guardClinic(reply, clinicId, req.user.sub, CAN.clinical)
    if (!member) return
    return { signatureUrl: signatureUrl(member.signatureId) }
  })

  // ---------------------------------------------------------------
  // LISTADO DE MEDICAMENTOS DE LA CLÍNICA (para autocompletar)
  // ---------------------------------------------------------------
  app.get('/:clinicId/medications', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId } = req.params as { clinicId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    return prisma.clinicMedication.findMany({ where: { clinicId }, orderBy: { name: 'asc' }, take: 1000 })
  })

  app.delete('/:clinicId/medications/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub, CAN.clinical))) return
    await prisma.clinicMedication.deleteMany({ where: { id, clinicId } })
    return { message: 'Quitado del listado' }
  })

  // ---------------------------------------------------------------
  // DOCUMENTOS DE UN PACIENTE
  // ---------------------------------------------------------------
  app.get('/:clinicId/patients/:patientId/documents', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, patientId } = req.params as { clinicId: string; patientId: string }
    if (!(await guardClinic(reply, clinicId, req.user.sub))) return
    if (!(await findClinicPatient(reply, clinicId, patientId))) return
    return prisma.clinicDocument.findMany({
      where: { clinicId, patientId },
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      select: { id: true, kind: true, number: true, date: true, verifyCode: true, authorName: true, sharedWithOwner: true, voidedAt: true, content: true },
    })
  })

  // FIRMAR UN DOCUMENTO NUEVO
  app.post('/:clinicId/patients/:patientId/documents', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, patientId } = req.params as { clinicId: string; patientId: string }
    const member = await guardClinic(reply, clinicId, req.user.sub, CAN.clinical)
    if (!member) return
    if (member.licenseStatus !== 'APPROVED' || !member.licenseNumber) {
      return reply.status(403).send({ message: 'Para firmar recetas y certificados tu matrícula tiene que estar aprobada.' })
    }
    const patient = await findClinicPatient(reply, clinicId, patientId)
    if (!patient) return
    const parsed = documentSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: parsed.error.issues[0]?.message ?? 'Datos inválidos' })
    const d = parsed.data

    const [user, clinic] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: req.user.sub }, select: { name: true, lastname: true } }),
      prisma.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { name: true } }),
    ])
    const share = d.shareWithOwner && !!patient.petId

    // Número correlativo por clínica (reintenta si dos documentos se firman a la vez)
    let doc = null
    for (let attempt = 0; attempt < 5 && !doc; attempt++) {
      const last = await prisma.clinicDocument.findFirst({ where: { clinicId }, orderBy: { number: 'desc' }, select: { number: true } })
      try {
        doc = await prisma.clinicDocument.create({
          data: {
            clinicId, patientId, authorId: member.id, kind: d.kind,
            number: (last?.number ?? 0) + 1,
            date: new Date(d.date),
            content: d.content as Prisma.InputJsonValue,
            verifyCode: newVerifyCode(),
            authorName: `${user.name} ${user.lastname}`,
            authorLicense: member.licenseNumber,
            authorIssuer: member.licenseIssuer ?? '',
            sharedWithOwner: share,
          },
        })
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
      }
    }
    if (!doc) return reply.status(500).send({ message: 'No se pudo numerar el documento. Probá de nuevo.' })

    if (d.kind === 'PRESCRIPTION') {
      // Los medicamentos recetados quedan en el listado de la clínica para la próxima vez
      for (const item of d.content.items) {
        await prisma.clinicMedication.upsert({
          where: { clinicId_name_presentation: { clinicId, name: item.drug, presentation: item.presentation } },
          create: { clinicId, name: item.drug, presentation: item.presentation, defaultDose: item.dose || null },
          update: item.dose ? { defaultDose: item.dose } : {},
        })
      }
      // Compartida con la familia: cada medicamento pasa a ser un tratamiento en su app
      if (share && patient.petId) {
        await prisma.treatment.createMany({
          data: d.content.items.map((item: PrescriptionItem) => ({
            petId: patient.petId!,
            name: [item.drug, item.presentation].filter(Boolean).join(' ').slice(0, 80),
            dose: item.dose || null,
            frequencyHours: item.frequencyHours,
            startDate: new Date(d.date),
            endDate: item.durationDays ? new Date(new Date(d.date).getTime() + (item.durationDays - 1) * DAY_MS) : null,
            notes: [item.instructions, `Receta de ${clinic.name}`].filter(Boolean).join(' · ').slice(0, 200),
            clinicDocumentId: doc!.id,
            sourceClinic: clinic.name,
          })),
        })
      }
    }
    return reply.status(201).send({ id: doc.id, verifyCode: doc.verifyCode, number: doc.number })
  })

  // ANULAR (lo puede hacer quien lo firmó o quien administra la clínica)
  app.post('/:clinicId/documents/:id/void', { preHandler: [authenticate] }, async (req, reply) => {
    const { clinicId, id } = req.params as { clinicId: string; id: string }
    const member = await guardClinic(reply, clinicId, req.user.sub, CAN.clinical)
    if (!member) return
    const doc = await prisma.clinicDocument.findFirst({ where: { id, clinicId } })
    if (!doc) return reply.status(404).send({ message: 'Documento no encontrado' })
    if (doc.authorId !== member.id && member.role !== 'OWNER') {
      return reply.status(403).send({ message: 'Solo quien lo firmó o quien administra la clínica puede anularlo' })
    }
    if (doc.voidedAt) return { message: 'Ya estaba anulado' }
    await prisma.clinicDocument.update({ where: { id }, data: { voidedAt: new Date() } })
    // Si había pasado tratamientos a la app del dueño, se quitan
    await prisma.treatment.deleteMany({ where: { clinicDocumentId: id } })
    return { message: 'Documento anulado' }
  })
}

// ==========================================================
// VERIFICACIÓN PÚBLICA (GET /documents/verify/:code) — sin login
// Devuelve el documento completo: quien tiene el código tiene el papel.
// ==========================================================
export async function documentVerifyRoutes(app: FastifyInstance) {
  app.get('/documents/verify/:code', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { code } = req.params as { code: string }
    const doc = await prisma.clinicDocument.findUnique({
      where: { verifyCode: code.trim().toUpperCase() },
      include: {
        clinic: { select: { name: true, address: true, city: true, province: true, phone: true, email: true, logoUrl: true } },
        patient: {
          select: {
            name: true, species: true, breed: true, sex: true, birthDate: true, coat: true, microchip: true, isCastrated: true, weightKg: true,
            client: { select: { name: true, lastname: true, dni: true, address: true, phone: true } },
          },
        },
        author: { select: { signatureId: true, licenseStatus: true } },
      },
    })
    if (!doc) return reply.status(404).send({ message: 'No existe un documento con ese código' })
    return {
      kind: doc.kind,
      number: doc.number,
      date: doc.date,
      content: doc.content,
      voidedAt: doc.voidedAt,
      createdAt: doc.createdAt,
      verifyCode: doc.verifyCode,
      clinic: doc.clinic,
      patient: doc.patient,
      author: {
        name: doc.authorName,
        license: doc.authorLicense,
        issuer: doc.authorIssuer,
        signatureUrl: doc.voidedAt ? null : signatureUrl(doc.author?.signatureId ?? null),
        // Estado actual de la matrícula (por si después la suspendieron)
        licenseActive: doc.author?.licenseStatus === 'APPROVED',
      },
    }
  })
}
