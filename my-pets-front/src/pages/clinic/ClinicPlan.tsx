import { Link, useOutletContext } from 'react-router-dom'
import { Check, Mail } from 'lucide-react'
import { canManage } from '../../lib/clinic'
import { CLINIC_PLAN, CLINIC_TIER_LABEL, formatPrice } from '../../lib/plans'
import { LEGAL } from '../../lib/legal'
import { card, primaryButton } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// PLAN DE LA CLÍNICA (/clinica/plan)
// Estado de la prueba o del plan, veterinarios usados y cómo activarlo.
// Sin pago online todavía: el admin lo asigna a mano en /admin.
// ==========================================================

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—')

export function ClinicPlan() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const sub = membership.subscription
  const owner = canManage(membership.role)
  const mail = LEGAL.email
    ? `mailto:${LEGAL.email}?subject=${encodeURIComponent(`Plan Clínica - ${membership.clinic.name}`)}&body=${encodeURIComponent(`Hola, quiero activar el plan Clínica para ${membership.clinic.name} (${membership.clinic.city}) con ${Math.max(sub.vetsUsed, 1)} veterinario(s).`)}`
    : null

  return (
    <div className="mx-auto grid max-w-4xl gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className={card} aria-labelledby="plan-status">
        <h2 id="plan-status" className="text-sm font-semibold text-gray-600 dark:text-gray-400">Estado</h2>
        <p className={`mt-1 font-brand text-2xl font-bold ${sub.readOnly ? 'text-red-700 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>{CLINIC_TIER_LABEL[sub.tier]}</p>
        <dl className="mt-4 space-y-2 text-sm">
          {sub.tier === 'TRIAL' && (
            <div className="flex justify-between gap-3"><dt className="text-gray-600 dark:text-gray-400">Prueba hasta</dt><dd className="font-semibold">{fmt(sub.trialEndsAt)} ({sub.trialDaysLeft} {sub.trialDaysLeft === 1 ? 'día' : 'días'})</dd></div>
          )}
          {sub.tier === 'ACTIVE' && sub.planExpiresAt && (
            <div className="flex justify-between gap-3"><dt className="text-gray-600 dark:text-gray-400">Vigente hasta</dt><dd className="font-semibold">{fmt(sub.planExpiresAt)}</dd></div>
          )}
          <div className="flex justify-between gap-3">
            <dt className="text-gray-600 dark:text-gray-400">Veterinarios</dt>
            <dd className="font-semibold tabular-nums">{sub.seats === null ? `${sub.vetsUsed} (sin límite en la prueba)` : `${sub.vetsUsed} de ${sub.seats}`}</dd>
          </div>
          <div className="flex justify-between gap-3"><dt className="text-gray-600 dark:text-gray-400">Recepción</dt><dd className="font-semibold">Sin costo</dd></div>
        </dl>
        {sub.readOnly && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-900/20 dark:text-red-100">
            La clínica está en <strong>solo lectura</strong>: podés ver y descargar todo, pero no cargar datos nuevos. Lo que ya compartiste con los dueños sigue en sus apps y las recetas se siguen verificando.
          </p>
        )}
      </section>

      <section className={card} aria-labelledby="plan-name">
        <h2 id="plan-name" className="font-brand text-2xl font-bold text-gray-900 dark:text-white">Plan {CLINIC_PLAN.name}</h2>
        <p className="text-gray-600 dark:text-gray-400">{CLINIC_PLAN.tagline}</p>
        <p className="mt-3 font-semibold text-gray-900 dark:text-white">
          {CLINIC_PLAN.pricePerVet ? `${formatPrice(CLINIC_PLAN.pricePerVet.ARS, 'ARS')} por veterinario al mes` : 'Precio por veterinario: a confirmar'}
        </p>
        <ul className="mt-4 space-y-2 text-sm text-gray-800 dark:text-gray-200">
          {CLINIC_PLAN.features.map((f) => (
            <li key={f} className="flex gap-2"><Check size={16} aria-hidden="true" className="mt-0.5 flex-shrink-0 text-emerald-600" />{f}</li>
          ))}
        </ul>
        {owner ? (
          mail && <a href={mail} className={`${primaryButton} mt-6`}><Mail size={18} aria-hidden="true" /> Escribinos para activarlo</a>
        ) : (
          <p className="mt-6 text-sm text-gray-600 dark:text-gray-400">El plan lo activa quien administra la clínica.</p>
        )}
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Todavía no hay pago online: te pasamos los datos para transferir y lo activamos a mano. Más info en los <Link to="/terminos" className="underline">términos</Link>.</p>
      </section>
    </div>
  )
}
