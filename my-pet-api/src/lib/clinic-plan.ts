import type { FastifyReply, FastifyRequest } from 'fastify'
import { prisma } from '../db.js'

// ==========================================================
// PLAN DE LA CLÍNICA
// - Al registrarse: 30 días de prueba con todo y equipo ilimitado.
// - Plan "Clínica": todo incluido; el precio escala por veterinario (OWNER + VET).
//   La recepción (STAFF) no cuenta. Vigente hasta planExpiresAt, con planSeats lugares.
// - Sin prueba ni plan: SOLO LECTURA. Se ve y se descarga todo, pero no se carga nada.
//   Lo compartido con los dueños sigue en sus apps y las recetas se siguen verificando.
// - Si quien administra la clínica es ADMIN de PetHealth, siempre está activa.
// Precios y textos: my-pets-front/src/lib/plans.ts (CLINIC_PLAN).
// ==========================================================

const DAY_MS = 24 * 60 * 60 * 1000
export type ClinicTier = 'TRIAL' | 'ACTIVE' | 'EXPIRED'

export async function getClinicSubscription(clinicId: string) {
  const [clinic, vetsUsed, adminOwner] = await Promise.all([
    prisma.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { trialEndsAt: true, planExpiresAt: true, planSeats: true } }),
    prisma.clinicMember.count({ where: { clinicId, role: { in: ['OWNER', 'VET'] } } }),
    prisma.clinicMember.count({ where: { clinicId, role: 'OWNER', user: { role: 'ADMIN' } } }),
  ])
  const now = new Date()
  const tier: ClinicTier = adminOwner > 0 || (clinic.planExpiresAt && clinic.planExpiresAt > now)
    ? 'ACTIVE'
    : clinic.trialEndsAt > now ? 'TRIAL' : 'EXPIRED'
  // En la prueba (y para el admin) no hay límite de veterinarios
  const seats = tier === 'ACTIVE' && adminOwner === 0 ? clinic.planSeats ?? 1 : null
  return {
    tier,
    trialEndsAt: clinic.trialEndsAt,
    planExpiresAt: clinic.planExpiresAt,
    trialDaysLeft: tier === 'TRIAL' ? Math.ceil((clinic.trialEndsAt.getTime() - now.getTime()) / DAY_MS) : 0,
    seats,
    vetsUsed,
    readOnly: tier === 'EXPIRED',
  }
}

export const CLINIC_EXPIRED = {
  code: 'CLINIC_EXPIRED',
  message: 'La prueba o el plan de la clínica terminó: podés ver todo, pero no cargar datos nuevos.',
}

// Rutas que se permiten aunque la clínica esté en solo lectura (achicar el equipo, cerrar la caja)
const ALLOWED_WHEN_EXPIRED = [
  /^DELETE \/clinics\/:clinicId\/members\/:memberId$/,
  /^DELETE \/clinics\/:clinicId\/invites\/:inviteId$/,
  /^POST \/clinics\/:clinicId\/cash\/close$/,
]

// preHandler que server.ts agrega (con onRoute) a toda ruta que escribe bajo /clinics/:clinicId
export async function requireClinicActive(req: FastifyRequest, reply: FastifyReply) {
  const key = `${req.method} ${req.routeOptions.url}`
  if (ALLOWED_WHEN_EXPIRED.some((r) => r.test(key))) return
  const { clinicId } = (req.params ?? {}) as { clinicId?: string }
  if (!clinicId) return
  // Si no es del equipo, guardClinic responde 404 después: acá no se revela nada
  const member = await prisma.clinicMember.findUnique({ where: { clinicId_userId: { clinicId, userId: req.user.sub } }, select: { id: true } })
  if (!member) return
  const sub = await getClinicSubscription(clinicId)
  if (sub.readOnly) return reply.code(402).send(CLINIC_EXPIRED)
}

// ¿Entra un veterinario más? (para invitar o aceptar una invitación de VET)
export async function vetSeatAvailable(clinicId: string, pendingInvites = 0) {
  const sub = await getClinicSubscription(clinicId)
  if (sub.readOnly) return { ok: false as const, error: CLINIC_EXPIRED }
  if (sub.seats !== null && sub.vetsUsed + pendingInvites >= sub.seats) {
    return {
      ok: false as const,
      error: { code: 'CLINIC_SEATS', message: `El plan de la clínica incluye ${sub.seats} ${sub.seats === 1 ? 'veterinario' : 'veterinarios'}. Sumá lugares al plan para invitar a otro.` },
    }
  }
  return { ok: true as const }
}
