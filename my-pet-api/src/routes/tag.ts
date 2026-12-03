import { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { randomBytes } from 'node:crypto'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { accessibleBy, guardPet, petAccess } from '../lib/access.js'
import { MAIL_FROM, isDev, resend } from '../lib/mailer.js'
import { sendPush } from '../lib/push.js'

// ==========================================================
// PLACA QR (/pets/...)
// - GET  /public/:id                    página pública (muestra solo lo que el dueño habilitó)
// - POST /public/:id/scan               registra el escaneo (no cuenta si lo abre alguien de la familia)
// - POST /public/:id/scan/:token/location   quien encontró comparte su ubicación (botón, con permiso)
// - POST /public/:id/scan/:token/message    quien encontró deja un mensaje (sin ver los datos del dueño)
// - GET  /:id/scans, POST /:id/scans/read   historial para la familia
// - PUT  /:id/tag-settings              qué muestra la placa y su diseño (solo el dueño)
// Avisos: quedan en la campanita y además llega un mail al dueño.
//   Modo perdida: siempre (como mucho uno cada 10 min por escaneos sin datos).
//   Modo normal: si el dueño lo dejó activado (como mucho uno por hora).
//   Ubicación o mensaje: siempre, al momento.
// La placa sigue funcionando aunque el plan del dueño esté vencido.
// ==========================================================

const MIN = 60 * 1000
// FRONTEND_URL puede traer varias URLs separadas por coma: usamos la primera para los links
const APP_URL = (process.env.FRONTEND_URL ?? '').split(',')[0].trim()
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const optText = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null)

// ¿El que abre la página es de la familia? (token opcional: la página pública no exige login)
async function viewerHasAccess(req: FastifyRequest, petId: string) {
  try {
    await req.jwtVerify()
    return !!(await petAccess(petId, req.user.sub))
  } catch {
    return false
  }
}

type ScanForMail = { createdAt: Date; wasLost: boolean; lat: number | null; lng: number | null; accuracy: number | null; finderName: string | null; finderPhone: string | null; message: string | null }

async function emailOwner(petId: string, kind: 'scan' | 'location' | 'message', scan: ScanForMail) {
  const pet = await prisma.pet.findUnique({ where: { id: petId }, select: { name: true, owner: { select: { email: true, name: true } } } })
  if (!pet) return false
  const when = scan.createdAt.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })
  const subject = kind === 'location'
    ? `📍 Compartieron dónde está ${pet.name}`
    : kind === 'message'
      ? `✉️ Te dejaron un mensaje sobre ${pet.name}`
      : scan.wasLost ? `🚨 Escanearon la placa de ${pet.name}` : `Escanearon la placa de ${pet.name}`
  const map = scan.lat != null && scan.lng != null ? `https://www.google.com/maps?q=${scan.lat},${scan.lng}` : null
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111827">
      <h2 style="color:#047857">${esc(subject.replace(/^\S+ /u, ''))}</h2>
      <p>Hola ${esc(pet.owner.name)}: alguien abrió la placa QR de <strong>${esc(pet.name)}</strong> el ${when}.</p>
      ${map ? `<p><strong>Ubicación compartida</strong>${scan.accuracy ? ` (precisión aproximada ${Math.round(scan.accuracy)} m)` : ''}: <a href="${map}">ver en el mapa</a></p>` : ''}
      ${scan.message ? `<p><strong>Mensaje:</strong><br>${esc(scan.message).replace(/\n/g, '<br>')}</p>` : ''}
      ${scan.finderName || scan.finderPhone ? `<p><strong>Contacto que dejó:</strong> ${esc([scan.finderName, scan.finderPhone].filter(Boolean).join(' · '))}</p>` : ''}
      <p><a href="${APP_URL}/app/qr?pet=${petId}&tab=escaneos" style="display:inline-block;background:#059669;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:bold">Ver en PetHealth</a></p>
      <p style="color:#6b7280;font-size:12px">Recibís este aviso porque tenés activados los avisos de escaneo de la placa. Podés cambiarlo en PetHealth, sección Placa QR.</p>
    </div>`
  if (isDev) console.log(`\n📬 [DEV] Aviso de placa a ${pet.owner.email}: ${subject}${map ? ` · ${map}` : ''}${scan.message ? ` · "${scan.message}"` : ''}`)
  try {
    const { error } = await resend.emails.send({ from: MAIL_FROM, to: pet.owner.email, subject, html })
    return !error
  } catch {
    return false
  }
}

// Notificación al celular para toda la familia de la mascota (dueño y con quienes la comparte)
async function pushFamily(petId: string, kind: 'scan' | 'location' | 'message', scan: { wasLost: boolean; message: string | null }) {
  const pet = await prisma.pet.findUnique({ where: { id: petId }, select: { name: true, ownerId: true, members: { select: { userId: true } } } })
  if (!pet) return
  const title = kind === 'location' ? `📍 Compartieron dónde está ${pet.name}` : kind === 'message' ? `✉️ Mensaje sobre ${pet.name}` : scan.wasLost ? `🚨 Escanearon la placa de ${pet.name}` : `Escanearon la placa de ${pet.name}`
  const body = kind === 'location' ? 'Tocá para ver la ubicación en el mapa.' : kind === 'message' ? (scan.message ?? '').slice(0, 140) : 'Alguien abrió su página. Si te deja ubicación o un mensaje, te avisamos.'
  await sendPush([pet.ownerId, ...pet.members.map((m) => m.userId)], 'scans', { title, body, url: `/app/qr?pet=${petId}&tab=escaneos`, tag: `scan-${petId}` })
}

const tagStyleSchema = z.object({
  shape: z.enum(['circle', 'bone', 'rect']),
  size: z.enum(['sm', 'md', 'lg']),
  fg: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  bg: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  backPhone: z.boolean(),
  backText: z.string().trim().max(40).optional().default(''),
}).nullable()

const settingsSchema = z.object({
  showPhonePublicly: z.boolean(),
  showEmailPublicly: z.boolean(),
  showAddressPublicly: z.boolean(),
  showClinicPublicly: z.boolean(),
  scanAlerts: z.boolean(),
  publicMessage: optText(300),
  emergencyName: optText(60),
  emergencyPhone: z.string().trim().max(30).regex(/^[0-9+()\-\s]*$/, 'Teléfono inválido').optional().nullable().transform((v) => v || null),
  lostReward: optText(120),
  tagStyle: tagStyleSchema.optional(),
})

export default async function tagRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------
  // PÁGINA PÚBLICA
  // ---------------------------------------------------------------
  app.get('/public/:id', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const pet = await prisma.pet.findUnique({
      where: { id },
      include: {
        owner: { select: { name: true, email: true, phone: true, address: true } },
        clinicPatients: { take: 1, orderBy: { createdAt: 'desc' }, select: { clinic: { select: { name: true, phone: true, address: true, city: true } } } },
      },
    })
    if (!pet) return reply.status(404).send({ message: 'Mascota no encontrada' })
    // El teléfono se muestra si el dueño lo habilitó, o mientras la mascota esté perdida
    // (al activar el modo perdida el dueño acepta mostrarlo: es la forma más rápida de contacto)
    const showPhone = pet.showPhonePublicly || pet.isLost
    const clinic = pet.showClinicPublicly ? pet.clinicPatients[0]?.clinic ?? null : null
    return {
      id: pet.id,
      name: pet.name,
      species: pet.species,
      breed: pet.breed,
      gender: pet.gender,
      specialNeeds: pet.specialNeeds,
      profileImageUrl: pet.profileImageUrl,
      bannerImageUrl: pet.bannerImageUrl,
      isLost: pet.isLost,
      lostSince: pet.lostSince,
      lostMessage: pet.lostMessage,
      lostReward: pet.isLost ? pet.lostReward : null,
      publicMessage: pet.publicMessage,
      owner: {
        name: pet.owner.name,
        email: pet.showEmailPublicly ? pet.owner.email : null,
        phone: showPhone ? pet.owner.phone : null,
        address: pet.showAddressPublicly ? pet.owner.address : null,
      },
      emergency: pet.emergencyPhone ? { name: pet.emergencyName, phone: pet.emergencyPhone } : null,
      clinic,
    }
  })

  // Registrar el escaneo. Devuelve un token para sumar ubicación o mensaje desde ese navegador.
  app.post('/public/:id/scan', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const pet = await prisma.pet.findUnique({ where: { id }, select: { id: true, isLost: true, scanAlerts: true } })
    if (!pet) return reply.status(404).send({ message: 'Mascota no encontrada' })
    if (await viewerHasAccess(req, id)) return { own: true }

    const scan = await prisma.tagScan.create({ data: { petId: id, token: randomBytes(24).toString('base64url'), wasLost: pet.isLost } })
    const windowMs = pet.isLost ? 10 * MIN : 60 * MIN
    if (pet.isLost || pet.scanAlerts) {
      const recent = await prisma.tagScan.findFirst({ where: { petId: id, emailedAt: { gte: new Date(Date.now() - windowMs) } }, select: { id: true } })
      if (!recent) {
        await Promise.all([emailOwner(id, 'scan', scan), pushFamily(id, 'scan', scan)])
        // emailedAt marca "ya avisamos" (mail o notificación) para el límite de frecuencia
        await prisma.tagScan.update({ where: { id: scan.id }, data: { emailedAt: new Date() } })
      }
    }
    return { token: scan.token }
  })

  app.post('/public/:id/scan/:token/location', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { id, token } = req.params as { id: string; token: string }
    const parsed = z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy: z.number().min(0).max(100_000).optional().nullable(),
    }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: 'Ubicación inválida' })
    const scan = await prisma.tagScan.findFirst({ where: { token, petId: id } })
    if (!scan) return reply.status(404).send({ message: 'Volvé a abrir la página de la placa' })
    if (Date.now() - scan.createdAt.getTime() > 6 * 60 * MIN) return reply.status(410).send({ message: 'Volvé a escanear la placa para compartir la ubicación' })
    const first = !scan.locatedAt
    const updated = await prisma.tagScan.update({
      where: { id: scan.id },
      data: { lat: parsed.data.lat, lng: parsed.data.lng, accuracy: parsed.data.accuracy ?? null, locatedAt: new Date(), readAt: null },
    })
    // Una actualización de la misma persona en menos de 5 minutos no manda otro mail
    if (first || Date.now() - (scan.locatedAt?.getTime() ?? 0) > 5 * MIN) await Promise.all([emailOwner(id, 'location', updated), pushFamily(id, 'location', updated)])
    return { message: 'Ubicación enviada' }
  })

  app.post('/public/:id/scan/:token/message', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { id, token } = req.params as { id: string; token: string }
    const parsed = z.object({
      message: z.string().trim().min(3, 'Escribí un mensaje').max(800),
      finderName: optText(60),
      finderPhone: z.string().trim().max(30).regex(/^[0-9+()\-\s]*$/, 'Teléfono inválido').optional().nullable().transform((v) => v || null),
    }).safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: parsed.error.issues[0]?.message ?? 'Datos inválidos' })
    const scan = await prisma.tagScan.findFirst({ where: { token, petId: id } })
    if (!scan) return reply.status(404).send({ message: 'Volvé a abrir la página de la placa' })
    if (Date.now() - scan.createdAt.getTime() > 6 * 60 * MIN) return reply.status(410).send({ message: 'Volvé a escanear la placa para mandar el mensaje' })
    if (scan.messagedAt && Date.now() - scan.messagedAt.getTime() < MIN) return reply.status(429).send({ message: 'Esperá un minuto para mandar otro mensaje' })
    const updated = await prisma.tagScan.update({ where: { id: scan.id }, data: { ...parsed.data, messagedAt: new Date(), readAt: null } })
    await Promise.all([emailOwner(id, 'message', updated), pushFamily(id, 'message', updated)])
    return { message: 'Mensaje enviado' }
  })

  // ---------------------------------------------------------------
  // PARA LA FAMILIA
  // ---------------------------------------------------------------
  app.get('/:id/scans', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!(await guardPet(reply, id, req.user.sub))) return
    return prisma.tagScan.findMany({
      where: { petId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, createdAt: true, wasLost: true, lat: true, lng: true, accuracy: true, locatedAt: true, finderName: true, finderPhone: true, message: true, messagedAt: true, readAt: true },
    })
  })

  app.post('/:id/scans/read', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!(await guardPet(reply, id, req.user.sub))) return
    await prisma.tagScan.updateMany({ where: { petId: id, readAt: null }, data: { readAt: new Date() } })
    return { message: 'Listo' }
  })

  // Escaneos sin ver de todas mis mascotas (para la campanita)
  app.get('/scans/unread', { preHandler: [authenticate] }, async (req) => {
    return prisma.tagScan.findMany({
      where: { readAt: null, pet: accessibleBy(req.user.sub), createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * MIN) } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, createdAt: true, wasLost: true, lat: true, message: true, pet: { select: { id: true, name: true } } },
    })
  })

  app.put('/:id/tag-settings', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    // Solo el dueño: son sus datos de contacto. No pide plan: la placa funciona siempre.
    if (!(await guardPet(reply, id, req.user.sub, { ownerOnly: true }))) return
    const parsed = settingsSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: parsed.error.issues[0]?.message ?? 'Datos inválidos' })
    const { tagStyle, ...rest } = parsed.data
    await prisma.pet.update({
      where: { id },
      data: { ...rest, ...(tagStyle !== undefined ? { tagStyle: tagStyle ?? undefined } : {}) },
    })
    return { message: 'Placa actualizada' }
  })

  // Solo el diseño (se guarda solo mientras el dueño lo ajusta)
  app.put('/:id/tag-style', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!(await guardPet(reply, id, req.user.sub, { ownerOnly: true }))) return
    const parsed = tagStyleSchema.unwrap().safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: 'Diseño inválido' })
    await prisma.pet.update({ where: { id }, data: { tagStyle: parsed.data } })
    return { message: 'Diseño guardado' }
  })
}
