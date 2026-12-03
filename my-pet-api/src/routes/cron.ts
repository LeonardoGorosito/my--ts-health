import type { FastifyInstance } from 'fastify'
import { prisma } from '../db.js'
import { ENV } from '../env.js'
import { resend, MAIL_FROM, isDev } from '../lib/mailer.js'
import { computeTier, limitsFor, subscriptionSelect } from '../lib/subscription.js'
import { sendPush } from '../lib/push.js'
import { lastDoseAt } from '../lib/doses.js'

// ==========================================================
// RECORDATORIOS DE VENCIMIENTOS (GET /cron/reminders)
// Lo llama el Cron de Vercel una vez por día (ver vercel.json).
// Manda UN email por usuario con las vacunas/desparasitaciones que vencen
// en los próximos días y marca cada una como avisada (reminderSentAt).
// ==========================================================

const DAYS_AHEAD = 7    // avisar lo que vence en los próximos 7 días
const DAYS_BEHIND = 30  // y lo vencido hace poco que nunca se avisó (evita mandar historial viejo)
const DAY_MS = 24 * 60 * 60 * 1000

type Item = {
  kind: 'vaccine' | 'deworming'
  id: string
  name: string
  nextDueDate: Date
  pet: { id: string; name: string; ownerId: string }
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// FRONTEND_URL puede traer varias URLs separadas por coma: usamos la primera para los links
const appUrl = ENV.FRONTEND_URL.split(',')[0].trim().replace(/\/+$/, '')

const describeDue = (date: Date, now: Date) => {
  const days = Math.ceil((date.getTime() - now.getTime()) / DAY_MS)
  if (days < 0) return `venció hace ${-days} día${days === -1 ? '' : 's'}`
  if (days === 0) return 'vence hoy'
  if (days === 1) return 'vence mañana'
  return `vence en ${days} días`
}

const buildEmail = (userName: string, items: Item[], now: Date) => {
  const rows = items
    .sort((a, b) => a.nextDueDate.getTime() - b.nextDueDate.getTime())
    .map((i) => {
      const label = i.kind === 'vaccine' ? 'Vacuna' : 'Desparasitación'
      const date = i.nextDueDate.toLocaleDateString('es-AR', { timeZone: 'UTC' })
      return `<li style="margin-bottom:8px">
        <strong>${escapeHtml(i.pet.name)}</strong>: ${label} <em>${escapeHtml(i.name)}</em>
        — ${describeDue(i.nextDueDate, now)} (${date}).
        <a href="${appUrl}/app/pets/${i.pet.id}">Ver ficha</a>
      </li>`
    })
    .join('')

  return {
    subject: items.length === 1
      ? `Recordatorio: ${items[0].pet.name} tiene una dosis próxima`
      : `Recordatorio: ${items.length} dosis próximas de tus mascotas`,
    html: `<h2>¡Hola ${escapeHtml(userName)}!</h2>
      <p>Estas son las próximas dosis de tus mascotas:</p>
      <ul>${rows}</ul>
      <p style="color:#888;font-size:12px">Podés desactivar estos recordatorios en Configuración: ${appUrl}/configuracion</p>`,
  }
}

// Vercel Cron manda "Authorization: Bearer <CRON_SECRET>"; el cron externo de las tomas manda lo mismo.
// Sin secreto configurado, no se ejecuta.
const authorized = (auth: string | undefined) => !!process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`

export default async function cronRoutes(app: FastifyInstance) {
  app.get('/cron/reminders', async (req, reply) => {
    if (!authorized(req.headers.authorization)) return reply.code(401).send({ message: 'No autorizado' })

    const now = new Date()
    const where = {
      reminderSentAt: null,
      nextDueDate: { gte: new Date(now.getTime() - DAYS_BEHIND * DAY_MS), lte: new Date(now.getTime() + DAYS_AHEAD * DAY_MS) },
      pet: { owner: { isVerified: true, OR: [{ emailReminders: true }, { pushReminders: true }] } },
    }
    const petSelect = { select: { id: true, name: true, ownerId: true } }

    const [vaccines, dewormings] = await Promise.all([
      prisma.vaccination.findMany({ where, select: { id: true, name: true, nextDueDate: true, pet: petSelect } }),
      prisma.deworming.findMany({ where, select: { id: true, name: true, nextDueDate: true, pet: petSelect } }),
    ])

    // Agrupamos por dueño
    const byOwner = new Map<string, Item[]>()
    const push = (kind: Item['kind']) => (r: { id: string; name: string; nextDueDate: Date | null; pet: Item['pet'] }) => {
      if (!r.nextDueDate) return
      const list = byOwner.get(r.pet.ownerId) ?? []
      list.push({ kind, id: r.id, name: r.name, nextDueDate: r.nextDueDate, pet: r.pet })
      byOwner.set(r.pet.ownerId, list)
    }
    vaccines.forEach(push('vaccine'))
    dewormings.forEach(push('deworming'))

    // Los recordatorios son de Pro (y de la prueba gratis): filtramos por plan vigente
    const owners = (await prisma.user.findMany({
      where: { id: { in: [...byOwner.keys()] } },
      select: { id: true, name: true, email: true, emailReminders: true, ...subscriptionSelect },
    })).filter((o) => limitsFor(computeTier(o, now)).reminders)

    let sent = 0
    let failed = 0
    for (const owner of owners) {
      const items = byOwner.get(owner.id)!
      const { subject, html } = buildEmail(owner.name, items, now)

      if (isDev) {
        console.log(`\n📬 [DEV] Recordatorio para ${owner.email} — ${subject}`)
        items.forEach((i) => console.log(`   • ${i.pet.name}: ${i.name} (${describeDue(i.nextDueDate, now)})`))
      }

      const pets = [...new Set(items.map((i) => i.pet.name))]
      const [mail, pushed] = await Promise.all([
        owner.emailReminders ? resend.emails.send({ from: MAIL_FROM, to: owner.email, subject, html }) : Promise.resolve(null),
        sendPush([owner.id], 'reminders', {
          title: items.length === 1 ? `${items[0].pet.name}: ${items[0].name}` : `${items.length} vacunas y desparasitaciones por vencer`,
          body: items.length === 1 ? describeDue(items[0].nextDueDate, now) : `De ${pets.join(', ')}. Tocá para ver el detalle.`,
          url: '/app',
          tag: 'reminders',
        }),
      ])
      if ((!mail || mail.error) && pushed === 0) {
        // No lo marcamos como avisado: se reintenta en la próxima corrida
        failed++
        req.log.warn({ owner: owner.id, error: mail?.error?.message }, 'No se pudo enviar el recordatorio')
        continue
      }

      const ids = (kind: Item['kind']) => items.filter((i) => i.kind === kind).map((i) => i.id)
      await Promise.all([
        prisma.vaccination.updateMany({ where: { id: { in: ids('vaccine') } }, data: { reminderSentAt: now } }),
        prisma.deworming.updateMany({ where: { id: { in: ids('deworming') } }, data: { reminderSentAt: now } }),
      ])
      sent++
    }

    // Turnos de mañana en veterinarias (mascotas vinculadas): notificación al dueño
    const ar = (d: Date) => new Date(d.getTime() - 3 * 60 * 60 * 1000) // shortcut: día de Argentina (UTC-3, sin horario de verano); si hay clínicas en otros husos, guardar el huso de la clínica
    const tomorrow = ar(new Date(now.getTime() + DAY_MS)).toISOString().slice(0, 10)
    const from = new Date(`${tomorrow}T03:00:00.000Z`)
    const appointments = await prisma.appointment.findMany({
      where: { startsAt: { gte: from, lt: new Date(from.getTime() + DAY_MS) }, status: { in: ['SCHEDULED', 'CONFIRMED'] }, ownerRemindedAt: null, patient: { petId: { not: null } } },
      select: { id: true, startsAt: true, reason: true, clinic: { select: { name: true } }, patient: { select: { pet: { select: { id: true, name: true, ownerId: true } } } } },
    })
    let appointmentPushes = 0
    for (const a of appointments) {
      const pet = a.patient.pet
      if (!pet) continue
      const hour = ar(a.startsAt).toISOString().slice(11, 16)
      appointmentPushes += await sendPush([pet.ownerId], 'appointments', { title: `Mañana: turno de ${pet.name} a las ${hour}`, body: `${a.reason} en ${a.clinic.name}`, url: `/app/pets/${pet.id}`, tag: `turno-${a.id}` })
      await prisma.appointment.update({ where: { id: a.id }, data: { ownerRemindedAt: now } })
    }

    return { users: owners.length, sent, failed, appointments: appointments.length, appointmentPushes }
  })

  // TOMAS DE TRATAMIENTOS (GET /cron/doses) — lo llama un cron externo cada 10 minutos
  // (el de Vercel gratis corre una vez por día). Avisa cada dosis una sola vez (lastDoseNotifiedAt).
  app.get('/cron/doses', async (req, reply) => {
    if (!authorized(req.headers.authorization)) return reply.code(401).send({ message: 'No autorizado' })
    const now = new Date()
    const treatments = await prisma.treatment.findMany({
      where: {
        firstDoseTime: { not: null },
        startDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gte: new Date(now.getTime() - 2 * DAY_MS) } }],
        pet: { owner: { pushDoses: true } },
      },
      select: {
        id: true, name: true, dose: true, frequencyHours: true, startDate: true, endDate: true, firstDoseTime: true, doseTzOffset: true, lastDoseNotifiedAt: true,
        pet: { select: { id: true, name: true, ownerId: true, members: { select: { userId: true } }, owner: { select: subscriptionSelect } } },
      },
    })
    let notified = 0
    for (const t of treatments) {
      const dose = lastDoseAt({ ...t, firstDoseTime: t.firstDoseTime!, doseTzOffset: t.doseTzOffset ?? 180 }, now)
      // Solo tomas recientes (si el cron estuvo caído, no avisa dosis viejas) y una vez cada una
      if (!dose || now.getTime() - dose.getTime() > 20 * 60 * 1000) continue
      if (t.lastDoseNotifiedAt && t.lastDoseNotifiedAt >= dose) continue
      // Los recordatorios son de Pro (y de la prueba gratis)
      if (!limitsFor(computeTier(t.pet.owner, now)).reminders) continue
      await prisma.treatment.update({ where: { id: t.id }, data: { lastDoseNotifiedAt: dose } })
      notified += await sendPush([t.pet.ownerId, ...t.pet.members.map((m) => m.userId)], 'doses', {
        title: `Hora de la toma de ${t.pet.name}`,
        body: [t.name, t.dose].filter(Boolean).join(' · '),
        url: `/app/pets/${t.pet.id}`,
        tag: `toma-${t.id}`,
      })
    }
    return { treatments: treatments.length, notified }
  })
}
