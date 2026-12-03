import webpush from 'web-push'
import { prisma } from '../db.js'

// ==========================================================
// NOTIFICACIONES AL CELULAR (Web Push con claves VAPID)
// Env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...).
// Sin claves, las notificaciones quedan apagadas y todo lo demás sigue igual.
// Cada usuario elige qué tipos recibe (User.push*); una suscripción por dispositivo.
// ==========================================================

export type PushKind = 'scans' | 'reminders' | 'doses' | 'appointments'
export type PushPayload = { title: string; body: string; url: string; tag?: string }

const PREF: Record<PushKind, 'pushScans' | 'pushReminders' | 'pushDoses' | 'pushAppointments'> = {
  scans: 'pushScans',
  reminders: 'pushReminders',
  doses: 'pushDoses',
  appointments: 'pushAppointments',
}

const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env
export const pushEnabled = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT)
export const vapidPublicKey = VAPID_PUBLIC_KEY ?? null
if (pushEnabled) webpush.setVapidDetails(VAPID_SUBJECT!, VAPID_PUBLIC_KEY!, VAPID_PRIVATE_KEY!)

// Manda a todos los dispositivos de esos usuarios que tengan ese tipo activado. Devuelve cuántos llegaron.
export async function sendPush(userIds: string[], kind: PushKind | 'test', payload: PushPayload) {
  if (!pushEnabled || userIds.length === 0) return 0
  const subs = await prisma.pushSubscription.findMany({
    where: { userId: { in: [...new Set(userIds)] }, ...(kind === 'test' ? {} : { user: { [PREF[kind]]: true } }) },
  })
  const body = JSON.stringify(payload)
  let delivered = 0
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
        TTL: kind === 'doses' ? 60 * 60 : 24 * 60 * 60, // una toma vieja ya no sirve
        urgency: kind === 'scans' || kind === 'doses' ? 'high' : 'normal',
      })
      delivered++
      await prisma.pushSubscription.update({ where: { id: s.id }, data: { lastUsedAt: new Date() } })
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      // 404/410: el navegador dio de baja la suscripción (desinstaló la app, borró datos, revocó el permiso)
      if (status === 404 || status === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {})
      else console.error('Push fallido', s.id, status, (error as Error).message)
    }
  }))
  return delivered
}
