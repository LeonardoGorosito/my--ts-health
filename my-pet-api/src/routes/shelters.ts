import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { randomBytes } from 'node:crypto'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { readMultipart, uploadLicensePhoto, uploadPublicFile } from '../lib/clinic.js'

// ==========================================================
// REFUGIOS Y RESCATISTAS (/shelters)
// - Alta con datos y una foto de respaldo (privada) que revisa el admin (/admin/shelters).
// - Verificado (APPROVED): quien lo administra tiene Pro gratis (lib/subscription.ts) y la
//   página pública de adopción /adopta/:slug queda visible.
// - Sus animales son Pet con shelterId (ver lib/access.ts: los voluntarios entran como cuidadores).
// - La adopción es una transferencia de la mascota (routes/transfers.ts).
// ==========================================================

const DAY_MS = 24 * 60 * 60 * 1000
const KINDS = ['SHELTER', 'RESCUER', 'ORG'] as const
const STATUSES = ['IN_CARE', 'AVAILABLE', 'RESERVED'] as const
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? 'Datos inválidos'
const opt = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null)

const shelterSchema = z.object({
  name: z.string().trim().min(3, 'Ingresá el nombre').max(80),
  kind: z.enum(KINDS),
  city: z.string().trim().min(2, 'Ingresá la ciudad').max(60),
  province: z.string().trim().min(2, 'Elegí la provincia').max(60),
  phone: z.string().trim().min(6, 'Ingresá un teléfono').max(30).regex(/^[0-9+()\-\s]+$/, 'Teléfono inválido'),
  email: z.string().trim().email('Email inválido').max(120).optional().nullable().or(z.literal('')).transform((v) => v || null),
  instagram: opt(60),
  description: opt(1000),
  taxId: opt(30),
})

// "Huellitas del Sur" -> "huellitas-del-sur" (único)
async function uniqueSlug(name: string) {
  const base = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'refugio'
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`
    if (!(await prisma.shelter.findUnique({ where: { slug }, select: { id: true } }))) return slug
  }
}

// Miembro del refugio (404 si no lo es, para no revelar que existe)
async function memberOf(shelterId: string, userId: string, ownerOnly = false) {
  const m = await prisma.shelterMember.findUnique({ where: { shelterId_userId: { shelterId, userId } }, include: { shelter: true } })
  if (!m || (ownerOnly && m.role !== 'OWNER')) return null
  return m
}

const animalSelect = {
  id: true, name: true, species: true, breed: true, gender: true, birthDate: true, isCastrated: true, weight: true,
  profileImageUrl: true, adoptionStatus: true, adoptionNotes: true, isLost: true, createdAt: true,
} as const

export default async function shelterRoutes(app: FastifyInstance) {
  // ---------- Mis refugios ----------
  app.get('/mine', { preHandler: [authenticate] }, async (req) => {
    const memberships = await prisma.shelterMember.findMany({
      where: { userId: req.user.sub },
      orderBy: { createdAt: 'asc' },
      include: { shelter: { include: { _count: { select: { animals: true } } } } },
    })
    return memberships.map((m) => {
      const { docPhotoId, ...shelter } = m.shelter
      return { memberId: m.id, role: m.role, shelter: { ...shelter, hasDocument: !!docPhotoId } }
    })
  })

  // ---------- Alta (multipart: datos + docPhoto obligatoria + logo opcional) ----------
  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    if (!req.isMultipart()) return reply.status(400).send({ message: 'Faltan datos' })
    const { fields, files } = await readMultipart(req.parts())
    const parsed = shelterSchema.safeParse(fields)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    if (!files.docPhoto) return reply.status(400).send({ message: 'Subí una foto que respalde que son un refugio o rescatistas' })
    if (await prisma.shelterMember.findFirst({ where: { userId: req.user.sub, role: 'OWNER' } })) {
      return reply.status(409).send({ message: 'Ya administrás un refugio' })
    }
    const [docPhotoId, logoUrl, slug] = await Promise.all([
      uploadLicensePhoto(files.docPhoto), // misma carpeta privada que los carnets: solo lo ve el admin con URL firmada
      files.logo ? uploadPublicFile(files.logo, 'pet-health/shelters').then((r) => r.secure_url) : Promise.resolve(null),
      uniqueSlug(parsed.data.name),
    ])
    const shelter = await prisma.shelter.create({
      data: { ...parsed.data, slug, docPhotoId, logoUrl, members: { create: { userId: req.user.sub, role: 'OWNER' } } },
    })
    return reply.status(201).send({ id: shelter.id, slug: shelter.slug })
  })

  // Editar datos (solo quien lo administra). Con docPhoto nueva vuelve a revisión si estaba rechazado.
  app.put('/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const m = await memberOf(id, req.user.sub, true)
    if (!m) return reply.status(404).send({ message: 'Refugio no encontrado' })
    const { fields, files } = req.isMultipart() ? await readMultipart(req.parts()) : { fields: req.body as Record<string, string>, files: {} as Record<string, never> }
    const parsed = shelterSchema.safeParse(fields)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const docPhotoId = 'docPhoto' in files && files.docPhoto ? await uploadLicensePhoto(files.docPhoto) : undefined
    const logoUrl = 'logo' in files && files.logo ? (await uploadPublicFile(files.logo, 'pet-health/shelters')).secure_url : undefined
    await prisma.shelter.update({
      where: { id },
      data: {
        ...parsed.data,
        ...(logoUrl ? { logoUrl } : {}),
        ...(docPhotoId ? { docPhotoId, ...(m.shelter.status === 'REJECTED' ? { status: 'PENDING', reviewNote: null } : {}) } : {}),
      },
    })
    return { message: 'Datos guardados' }
  })

  // ---------- Animales ----------
  app.get('/:id/animals', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!(await memberOf(id, req.user.sub))) return reply.status(404).send({ message: 'Refugio no encontrado' })
    return prisma.pet.findMany({ where: { shelterId: id }, orderBy: { createdAt: 'desc' }, select: animalSelect })
  })

  app.patch('/:id/animals/:petId', { preHandler: [authenticate] }, async (req, reply) => {
    const { id, petId } = req.params as { id: string; petId: string }
    if (!(await memberOf(id, req.user.sub))) return reply.status(404).send({ message: 'Refugio no encontrado' })
    const parsed = z.object({ adoptionStatus: z.enum(STATUSES).optional(), adoptionNotes: opt(1000) }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: firstError(parsed.error) })
    const { count } = await prisma.pet.updateMany({ where: { id: petId, shelterId: id }, data: parsed.data })
    if (count === 0) return reply.status(404).send({ message: 'Animal no encontrado' })
    return { message: 'Guardado' }
  })

  // Adoptados: solo nombre y fecha (la mascota ya es de otra familia)
  app.get('/:id/adopted', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!(await memberOf(id, req.user.sub))) return reply.status(404).send({ message: 'Refugio no encontrado' })
    return prisma.pet.findMany({ where: { adoptedFromShelterId: id }, orderBy: { adoptedAt: 'desc' }, take: 200, select: { id: true, name: true, species: true, adoptedAt: true } })
  })

  // ---------- Equipo: voluntarios por link de invitación ----------
  app.get('/:id/team', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const m = await memberOf(id, req.user.sub)
    if (!m) return reply.status(404).send({ message: 'Refugio no encontrado' })
    const [members, invites] = await Promise.all([
      prisma.shelterMember.findMany({ where: { shelterId: id }, orderBy: { createdAt: 'asc' }, select: { id: true, role: true, user: { select: { name: true, lastname: true, email: true } } } }),
      m.role === 'OWNER' ? prisma.shelterInvite.findMany({ where: { shelterId: id, usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, select: { id: true, token: true, expiresAt: true } }) : Promise.resolve([]),
    ])
    return { members, invites }
  })

  app.post('/:id/invites', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!(await memberOf(id, req.user.sub, true))) return reply.status(404).send({ message: 'Refugio no encontrado' })
    const invite = await prisma.shelterInvite.create({ data: { shelterId: id, token: randomBytes(24).toString('base64url'), expiresAt: new Date(Date.now() + 7 * DAY_MS) } })
    return reply.status(201).send({ token: invite.token })
  })

  app.delete('/:id/invites/:inviteId', { preHandler: [authenticate] }, async (req, reply) => {
    const { id, inviteId } = req.params as { id: string; inviteId: string }
    if (!(await memberOf(id, req.user.sub, true))) return reply.status(404).send({ message: 'Refugio no encontrado' })
    await prisma.shelterInvite.updateMany({ where: { id: inviteId, shelterId: id }, data: { revokedAt: new Date() } })
    return { message: 'Invitación anulada' }
  })

  app.delete('/:id/members/:memberId', { preHandler: [authenticate] }, async (req, reply) => {
    const { id, memberId } = req.params as { id: string; memberId: string }
    const me = await memberOf(id, req.user.sub)
    if (!me) return reply.status(404).send({ message: 'Refugio no encontrado' })
    // Quien administra saca a cualquier voluntario; un voluntario solo puede irse él mismo
    const target = await prisma.shelterMember.findFirst({ where: { id: memberId, shelterId: id } })
    if (!target || target.role === 'OWNER' || (me.role !== 'OWNER' && target.id !== me.id)) return reply.status(403).send({ message: 'No se puede quitar a esta persona' })
    await prisma.shelterMember.delete({ where: { id: target.id } })
    return { message: 'Listo' }
  })

  app.get('/invites/:token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { token } = req.params as { token: string }
    const inv = await prisma.shelterInvite.findUnique({ where: { token }, include: { shelter: { select: { name: true, city: true, logoUrl: true } } } })
    if (!inv || inv.usedAt || inv.revokedAt || inv.expiresAt < new Date()) return reply.status(410).send({ message: 'La invitación ya se usó o venció. Pedí una nueva.' })
    return { shelter: inv.shelter, expiresAt: inv.expiresAt }
  })

  app.post('/invites/:token/accept', { preHandler: [authenticate] }, async (req, reply) => {
    const { token } = req.params as { token: string }
    const inv = await prisma.shelterInvite.findUnique({ where: { token } })
    if (!inv || inv.usedAt || inv.revokedAt || inv.expiresAt < new Date()) return reply.status(410).send({ message: 'La invitación ya se usó o venció. Pedí una nueva.' })
    if (await prisma.shelterMember.findUnique({ where: { shelterId_userId: { shelterId: inv.shelterId, userId: req.user.sub } } })) return { shelterId: inv.shelterId }
    // Un solo uso: si dos personas la aceptan a la vez, gana la primera
    const { count } = await prisma.shelterInvite.updateMany({ where: { id: inv.id, usedAt: null }, data: { usedAt: new Date() } })
    if (count === 0) return reply.status(410).send({ message: 'La invitación ya se usó.' })
    await prisma.shelterMember.create({ data: { shelterId: inv.shelterId, userId: req.user.sub, role: 'VOLUNTEER' } })
    return reply.status(201).send({ shelterId: inv.shelterId })
  })

  // ---------- Página pública de adopción (solo refugios verificados) ----------
  app.get('/public/:slug', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { slug } = req.params as { slug: string }
    const shelter = await prisma.shelter.findFirst({
      where: { slug, status: 'APPROVED' },
      select: { id: true, name: true, kind: true, city: true, province: true, phone: true, email: true, instagram: true, description: true, logoUrl: true },
    })
    if (!shelter) return reply.status(404).send({ message: 'No encontramos este refugio' })
    const { id, ...info } = shelter // el id interno no sale en la página pública
    const animals = await prisma.pet.findMany({
      where: { shelterId: id, adoptionStatus: { in: ['AVAILABLE', 'RESERVED'] } },
      orderBy: [{ adoptionStatus: 'asc' }, { createdAt: 'desc' }],
      select: { id: true, name: true, species: true, breed: true, gender: true, birthDate: true, isCastrated: true, weight: true, profileImageUrl: true, adoptionStatus: true, adoptionNotes: true },
    })
    return { shelter: info, animals }
  })
}
