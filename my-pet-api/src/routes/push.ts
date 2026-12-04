import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../db.js'
import { authenticate } from '../hooks/authenticate.js'
import { pushEnabled, sendPush, vapidPublicKey } from '../lib/push.js'

// ==========================================================
// NOTIFICACIONES AL CELULAR (/push): suscribir este dispositivo, tipos de aviso y prueba
// ==========================================================

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
})
const prefsSchema = z.object({
  pushScans: z.boolean(),
  pushReminders: z.boolean(),
  pushDoses: z.boolean(),
  pushAppointments: z.boolean(),
})
const prefsSelect = { pushScans: true, pushReminders: true, pushDoses: true, pushAppointments: true } as const

export default async function pushRoutes(app: FastifyInstance) {
  // Clave pública para que el navegador se suscriba (no es secreta)
  app.get('/key', async (_req, reply) => {
    if (!pushEnabled) return reply.status(503).send({ message: 'Las notificaciones todavía no están configuradas' })
    return { key: vapidPublicKey }
  })

  // Suscribir este dispositivo. Si el mismo navegador ya estaba suscripto con otra cuenta, pasa a esta.
  app.post('/subscribe', { preHandler: [authenticate] }, async (req, reply) => {
    const parsed = subscriptionSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: 'Suscripción inválida' })
    const { endpoint, keys } = parsed.data
    const userAgent = String(req.headers['user-agent'] ?? '').slice(0, 200) || null
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent, userId: req.user.sub },
      update: { p256dh: keys.p256dh, auth: keys.auth, userAgent, userId: req.user.sub, lastUsedAt: new Date() },
    })
    return reply.status(201).send({ message: 'Notificaciones activadas en este dispositivo' })
  })

  app.post('/unsubscribe', { preHandler: [authenticate] }, async (req) => {
    const { endpoint } = (req.body ?? {}) as { endpoint?: string }
    if (endpoint) await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: req.user.sub } })
    return { message: 'Notificaciones desactivadas en este dispositivo' }
  })

  app.get('/prefs', { preHandler: [authenticate] }, async (req) => {
    const [prefs, devices] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: req.user.sub }, select: prefsSelect }),
      prisma.pushSubscription.count({ where: { userId: req.user.sub } }),
    ])
    return { ...prefs, devices, enabled: pushEnabled }
  })

  app.put('/prefs', { preHandler: [authenticate] }, async (req, reply) => {
    const parsed = prefsSchema.safeParse(req.body)
    if (!parsed.success) return reply.status(400).send({ message: 'Datos inválidos' })
    return prisma.user.update({ where: { id: req.user.sub }, data: parsed.data, select: prefsSelect })
  })

  app.post('/test', { preHandler: [authenticate], config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    // Con petName es un escaneo de ejemplo: muestra cómo llega el aviso real de la placa
    const petName = String((req.body as { petName?: unknown } | undefined)?.petName ?? '').trim().slice(0, 40)
    const payload = petName
      ? { title: `Así te va a llegar: escanearon la placa de ${petName}`, body: 'Esto es una prueba. Si alguien la escanea de verdad, te avisamos al instante.', url: '/app/qr?tab=escaneos', tag: 'test' }
      : { title: 'PetHealth', body: '¡Listo! Las notificaciones funcionan en este dispositivo.', url: '/configuracion', tag: 'test' }
    const delivered = await sendPush([req.user.sub], 'test', payload)
    return { delivered }
  })
}
