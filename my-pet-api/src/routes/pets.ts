import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma } from '../db.js' 
import { authenticate } from '../hooks/authenticate.js'
import { getSubscription, requirePetSlot } from '../lib/subscription.js'
import { accessibleBy, guardPet, petPermissions } from '../lib/access.js'
import cloudinary from '../lib/cloudinary.js'
import { destroyCloudinaryUrl } from '../lib/cloudinary-assets.js'
import { pipeline } from 'node:stream/promises'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'


// Próximos turnos en veterinarias (pacientes vinculados con el código del dueño)
const upcomingAppointmentsInclude = (withDocuments = false) => ({
  clinicPatients: {
    select: {
      clinic: { select: { name: true, phone: true, address: true } },
      // Recetas y certificados compartidos con la familia (solo en el perfil)
      ...(withDocuments
        ? { documents: { where: { sharedWithOwner: true, voidedAt: null }, orderBy: { date: 'desc' as const }, select: { id: true, kind: true, number: true, date: true, verifyCode: true } } }
        : {}),
      appointments: {
        where: { startsAt: { gte: new Date() }, status: { in: ['SCHEDULED', 'CONFIRMED'] as ('SCHEDULED' | 'CONFIRMED')[] } },
        orderBy: { startsAt: 'asc' as const },
        take: 3,
        select: { id: true, startsAt: true, reason: true },
      },
    },
  },
})

type WithClinicPatients = {
  clinicPatients: {
    clinic: { name: string; phone: string; address: string }
    appointments: { id: string; startsAt: Date; reason: string }[]
    documents?: { id: string; kind: string; number: number; date: Date; verifyCode: string }[]
  }[]
}
const flattenAppointments = <T extends WithClinicPatients>({ clinicPatients, ...pet }: T) => ({
  ...pet,
  linkedClinics: clinicPatients.map((cp) => cp.clinic.name), // para la placa ("mostrar su veterinaria")
  clinicDocuments: clinicPatients.flatMap((cp) => (cp.documents ?? []).map((d) => ({ ...d, clinicName: cp.clinic.name }))),
  upcomingAppointments: clinicPatients
    .flatMap((cp) => cp.appointments.map((a) => ({ ...a, clinicName: cp.clinic.name, clinicPhone: cp.clinic.phone, clinicAddress: cp.clinic.address })))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()),
})

export default async function petRoutes(app: FastifyInstance) {

  // Función auxiliar para subir a Cloudinary
  const uploadToCloudinary = async (file: any, folder: string, idPrefix: string) => {
    const tempFilePath = path.join(os.tmpdir(), file.filename)
    await pipeline(file.file, fs.createWriteStream(tempFilePath))
    
    try {
      const result = await cloudinary.uploader.upload(tempFilePath, {
        folder: `pet-health/${folder}`,
        public_id: `${idPrefix}_${Date.now()}`,
        overwrite: true,
      })
      return result.secure_url
    } finally {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath)
      }
    }
  }

  // 1. LISTAR (GET /pets)
  app.get('/', { preHandler: [authenticate] }, async (req, reply) => {
    try {
      // Propias y compartidas conmigo (las compartidas traen el nombre del dueño)
      const pets = await prisma.pet.findMany({
        // Los animales de un refugio se ven en /refugio, no en "Mis mascotas"
        where: { ...accessibleBy(req.user.sub), shelterId: null },
        orderBy: { createdAt: 'desc' },
        include: {
          owner: { select: { name: true, lastname: true } },
          ...upcomingAppointmentsInclude(),
          vaccinations: true,
          dewormings: true,
          // Solo tratamientos vigentes (o terminados ayer): alcanzan para los avisos de la campana
          treatments: { where: { OR: [{ endDate: null }, { endDate: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }] } }
        }
      })
      return reply.send(pets.map((p) => ({ ...flattenAppointments(p), access: p.ownerId === req.user.sub ? 'OWNER' : 'CAREGIVER' })))
    } catch (error) {
      req.log.error(error)
      return reply.status(500).send({ message: 'Error al obtener las mascotas' })
    }
  })

  // 2. CREAR (POST /pets)
  // ?shelterId=: animal de un refugio. No cuenta en el límite de mascotas propias y queda a nombre de
  // quien administra el refugio; hace falta ser del equipo y que esa cuenta no esté en solo lectura.
  const petSlotOrShelter = async (req: FastifyRequest, reply: FastifyReply) => {
    const { shelterId } = req.query as { shelterId?: string }
    if (!shelterId) return requirePetSlot(req, reply)
    const member = await prisma.shelterMember.findUnique({ where: { shelterId_userId: { shelterId, userId: req.user.sub } } })
    if (!member) return reply.status(404).send({ message: 'Refugio no encontrado' })
    const owner = await prisma.shelterMember.findFirst({ where: { shelterId, role: 'OWNER' }, select: { userId: true } })
    if (!owner || (await getSubscription(owner.userId)).limits.readOnly) {
      return reply.code(402).send({ code: 'SUBSCRIPTION_EXPIRED', message: 'La cuenta del refugio está en solo lectura hasta que lo verifiquemos o elija un plan.' })
    }
    ;(req as FastifyRequest & { shelterOwnerId?: string }).shelterOwnerId = owner.userId
  }

  app.post('/', { preHandler: [authenticate, petSlotOrShelter] }, async (req, reply) => {
    const { shelterId } = req.query as { shelterId?: string }
    const shelterOwnerId = (req as FastifyRequest & { shelterOwnerId?: string }).shelterOwnerId
    const parts = req.parts()
    const data: any = {}
    
    const tempId = req.user.sub.slice(0, 8)

    for await (const part of parts) {
      if (part.type === 'file') {
        if (part.fieldname === 'profileImage') {
          data.profileImageUrl = await uploadToCloudinary(part, 'profiles', tempId)
        } else if (part.fieldname === 'bannerImage') {
          data.bannerImageUrl = await uploadToCloudinary(part, 'banners', tempId)
        } else {
          await part.toBuffer() 
        }
      } else {
        data[part.fieldname] = part.value
      }
    }

    const isCastrated = data.isCastrated === 'true'
    const birthDate = data.birthDate ? new Date(data.birthDate) : undefined

    try {
      const pet = await prisma.pet.create({
        data: {
          name: data.name,
          species: data.species,
          breed: data.breed,
          gender: data.gender,
          weight: data.weight,
          isCastrated: isCastrated,
          specialNeeds: data.specialNeeds,
          profileImageUrl: data.profileImageUrl,
          bannerImageUrl: data.bannerImageUrl,
          birthDate,
          ownerId: shelterOwnerId ?? req.user.sub,
          ...(shelterId && shelterOwnerId ? { shelterId, adoptionStatus: 'IN_CARE' } : {}),
        }
      })
      return reply.status(201).send(pet)
    } catch (e) {
      req.log.error(e)
      return reply.status(500).send({ message: 'Error al crear la mascota' })
    }
  })

  // 3. VER PERFIL (GET /pets/:id)
  app.get('/:id', { preHandler: [authenticate] }, async (req, reply) => {
    try {
      const { id } = req.params as { id: string }
      
      const pet = await prisma.pet.findFirst({
        where: { id, ...accessibleBy(req.user.sub) },
        include: {
          owner: { select: { name: true, lastname: true } },
          ...upcomingAppointmentsInclude(true),
          vaccinations: true,
          medicalHistory: { orderBy: { date: 'desc' } },
          attachments: { orderBy: { createdAt: 'desc' } },
          dewormings: { orderBy: { dateApplied: 'desc' } },
          weights: { orderBy: { date: 'asc' } },
          treatments: { orderBy: { startDate: 'desc' } }
        }
      })

      if (!pet) return reply.status(404).send({ message: 'Mascota no encontrada' })
      // access (OWNER | CAREGIVER), canEdit y canAttach según el plan del dueño
      const permissions = await petPermissions(pet.ownerId, pet.ownerId === req.user.sub ? 'OWNER' : 'CAREGIVER')
      return reply.send({ ...flattenAppointments(pet), ...permissions })
    } catch (error) {
      req.log.error(error)
      return reply.status(500).send({ message: 'Error al obtener la mascota' })
    }
  })

  // 4. EDITAR (PUT /pets/:id)
  app.put('/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }

    // Dueño o familiar, con el plan del dueño activo
    const access = await guardPet(reply, id, req.user.sub, { requirePlan: true })
    if (!access) {
      // Consumimos el cuerpo multipart para cerrar bien el pedido
      const parts = req.parts()
      for await (const part of parts) { await (part as any).toBuffer?.() }
      return
    }

    const parts = req.parts()
    const data: any = {}

    for await (const part of parts) {
      if (part.type === 'file') {
        if (part.fieldname === 'profileImage') {
          data.profileImageUrl = await uploadToCloudinary(part, 'profiles', id)
        } else if (part.fieldname === 'bannerImage') {
          data.bannerImageUrl = await uploadToCloudinary(part, 'banners', id)
        } else {
          await (part as any).toBuffer?.() 
        }
      } else {
        if (['isCastrated', 'showPhonePublicly', 'showAddressPublicly'].includes(part.fieldname)) {
          data[part.fieldname] = (part.value === 'true')
        } else {
          data[part.fieldname] = part.value
        }
      }
    }

    try {
      if (data.birthDate) data.birthDate = new Date(data.birthDate)

      const { phone, address, ...petData } = data

      // Teléfono y dirección son del dueño (se muestran en la placa): un familiar no los cambia
      if (access.role === 'OWNER' && (phone !== undefined || address !== undefined)) {
        await prisma.user.update({
          where: { id: req.user.sub },
          data: {
            ...(phone !== undefined && { phone }),
            ...(address !== undefined && { address })
          }
        })
      }

      const updatedPet = await prisma.pet.update({
        where: { id },
        data: { ...petData }
      })
      return reply.send(updatedPet)
    } catch (error) {
      req.log.error(error)
      return reply.status(500).send({ message: 'Error al actualizar la mascota' })
    }
  })

  // 5. ELIMINAR (DELETE /pets/:id)
  app.delete('/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }

    if (!(await guardPet(reply, id, req.user.sub, { ownerOnly: true }))) return
    const pet = await prisma.pet.findUniqueOrThrow({ where: { id } })

    // Borramos de Cloudinary las fotos y todos los archivos adjuntos de la mascota.
    // (Los registros de la base se borran en cascada con la mascota.)
    const attachments = await prisma.attachment.findMany({ where: { petId: id }, select: { url: true } })
    await Promise.all([
      destroyCloudinaryUrl(pet.profileImageUrl),
      destroyCloudinaryUrl(pet.bannerImageUrl),
      ...attachments.map((a) => destroyCloudinaryUrl(a.url)),
    ])

    await prisma.pet.delete({
      where: { id }
    })

    return reply.send({ message: 'Mascota, imágenes y archivos eliminados correctamente' })
  })

  // =========================================================================
  // 6. PLACA PÚBLICA (GET /pets/public/:id) - ¡SIN AUTH Y ADENTRO DE LA FUNCIÓN!
  // =========================================================================
  // La página pública de la placa QR vive en src/routes/tag.ts

  // =========================================================================
  // 7. MODO PERDIDA (PUT /pets/:id/lost) - Activa o desactiva el aviso en la placa QR
  // =========================================================================
  const lostSchema = z.object({
    isLost: z.boolean(),
    lostMessage: z.string().trim().max(500, 'Máximo 500 caracteres').optional()
  })

  app.put('/:id/lost', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const parsed = lostSchema.safeParse(req.body)
    if (!parsed.success) {
      return reply.status(400).send({ message: parsed.error.issues[0]?.message ?? 'Datos inválidos' })
    }
    const { isLost, lostMessage } = parsed.data

    // Dueño o familiar; funciona aunque el plan haya vencido (es la seguridad de la mascota)
    if (!(await guardPet(reply, id, req.user.sub))) return
    const pet = await prisma.pet.findUniqueOrThrow({ where: { id } })

    const updated = await prisma.pet.update({
      where: { id },
      data: isLost
        // Si ya estaba perdida conservamos la fecha original; solo se actualiza el mensaje
        ? { isLost: true, lostSince: pet.lostSince ?? new Date(), lostMessage: lostMessage || null }
        : { isLost: false, lostSince: null, lostMessage: null }
    })
    return reply.send(updated)
  })

} // <--- ESTA ES LA LLAVE QUE CIERRA LA FUNCIÓN PRINCIPAL (petRoutes)