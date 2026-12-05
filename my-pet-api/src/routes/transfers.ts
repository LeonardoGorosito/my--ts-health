import { FastifyInstance } from 'fastify'
import { randomBytes } from 'node:crypto'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { guardPet } from '../lib/access.js'
import { getSubscription } from '../lib/subscription.js'

// ==========================================================
// TRANSFERIR UNA MASCOTA A OTRA CUENTA (/transfers)
// Para adopciones desde un refugio y para un dueño que la da. Link de un solo uso, 7 días.
// Al aceptarla, la mascota pasa con toda su ficha. Lo que era del dueño anterior se corta:
// familiares con acceso, links compartidos, vínculos con veterinarias y lo que mostraba la placa.
// ==========================================================

const DAY_MS = 24 * 60 * 60 * 1000

export default async function transferRoutes(app: FastifyInstance) {
  // Crear el link (solo el dueño; anula los anteriores sin usar)
  app.post('/pets/:petId', { preHandler: [authenticate] }, async (req, reply) => {
    const { petId } = req.params as { petId: string }
    if (!(await guardPet(reply, petId, req.user.sub, { ownerOnly: true }))) return
    await prisma.petTransfer.updateMany({ where: { petId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } })
    const t = await prisma.petTransfer.create({ data: { petId, fromUserId: req.user.sub, token: randomBytes(24).toString('base64url'), expiresAt: new Date(Date.now() + 7 * DAY_MS) } })
    return reply.status(201).send({ token: t.token, expiresAt: t.expiresAt })
  })

  app.delete('/pets/:petId', { preHandler: [authenticate] }, async (req, reply) => {
    const { petId } = req.params as { petId: string }
    if (!(await guardPet(reply, petId, req.user.sub, { ownerOnly: true }))) return
    await prisma.petTransfer.updateMany({ where: { petId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } })
    return { message: 'Link anulado' }
  })

  // Vista previa para quien la recibe (sin login)
  app.get('/:token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { token } = req.params as { token: string }
    const t = await prisma.petTransfer.findUnique({
      where: { token },
      include: { pet: { select: { name: true, species: true, breed: true, gender: true, birthDate: true, isCastrated: true, profileImageUrl: true, owner: { select: { name: true } }, shelter: { select: { name: true, logoUrl: true } } } } },
    })
    if (!t || t.usedAt || t.revokedAt || t.expiresAt < new Date()) return reply.status(410).send({ message: 'Este link ya se usó o venció. Pedí uno nuevo.' })
    const { owner, shelter, ...pet } = t.pet
    return { pet, from: shelter ? { kind: 'shelter', name: shelter.name, logoUrl: shelter.logoUrl } : { kind: 'person', name: owner.name }, expiresAt: t.expiresAt }
  })

  app.post('/:token/accept', { preHandler: [authenticate] }, async (req, reply) => {
    const { token } = req.params as { token: string }
    const t = await prisma.petTransfer.findUnique({ where: { token }, include: { pet: { select: { id: true, ownerId: true, shelterId: true } } } })
    if (!t || t.usedAt || t.revokedAt || t.expiresAt < new Date()) return reply.status(410).send({ message: 'Este link ya se usó o venció. Pedí uno nuevo.' })
    if (t.pet.ownerId === req.user.sub) return reply.status(400).send({ message: 'Esta mascota ya es tuya' })
    // El dueño original pudo haberla dado a otra persona después de generar el link
    if (t.pet.ownerId !== t.fromUserId) return reply.status(410).send({ message: 'Este link ya no es válido. Pedí uno nuevo.' })

    // Entra en el plan de quien la recibe (en Standard, hasta 2 mascotas)
    const sub = await getSubscription(req.user.sub)
    if (sub.limits.readOnly) return reply.code(402).send({ code: 'SUBSCRIPTION_EXPIRED', message: 'Tu cuenta está en solo lectura: elegí un plan para recibir la mascota.' })
    if (sub.limits.maxPets !== null) {
      const mine = await prisma.pet.count({ where: { ownerId: req.user.sub, shelterId: null } })
      if (mine >= sub.limits.maxPets) return reply.code(402).send({ code: 'PET_LIMIT', message: `Tu plan permite hasta ${sub.limits.maxPets} mascotas. Pasate a Pro para recibirla.` })
    }

    const petId = t.pet.id
    const ok = await prisma.$transaction(async (tx) => {
      const claimed = await tx.petTransfer.updateMany({ where: { id: t.id, usedAt: null, revokedAt: null }, data: { usedAt: new Date(), toUserId: req.user.sub } })
      if (claimed.count === 0) return false
      await tx.pet.update({
        where: { id: petId },
        data: {
          ownerId: req.user.sub,
          shelterId: null, adoptionStatus: null, adoptionNotes: null,
          ...(t.pet.shelterId ? { adoptedFromShelterId: t.pet.shelterId, adoptedAt: new Date() } : {}),
          // La placa mostraba datos del dueño anterior: vuelve a lo básico y sale del modo perdida
          showPhonePublicly: false, showEmailPublicly: true, showAddressPublicly: false, showClinicPublicly: false,
          publicMessage: null, emergencyName: null, emergencyPhone: null, lostReward: null,
          isLost: false, lostSince: null, lostMessage: null,
        },
      })
      await tx.petMember.deleteMany({ where: { petId } })
      await tx.shareLink.updateMany({ where: { petId, revokedAt: null }, data: { revokedAt: new Date() } })
      // Las veterinarias del dueño anterior dejan de ver la ficha (conservan su propia historia clínica)
      await tx.clinicPatient.updateMany({ where: { petId }, data: { petId: null } })
      await tx.petTransfer.updateMany({ where: { petId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } })
      return true
    })
    if (!ok) return reply.status(410).send({ message: 'Este link ya se usó.' })
    return reply.status(201).send({ petId })
  })
}
