import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, BedDouble, Check, HeartPulse } from 'lucide-react'
import { api } from '../../lib/axios'
import { fullName, timeOf } from '../../lib/clinic'
import { DISCHARGE_LABEL, hospitalDay, isContinuous, nextVitalsDue, orderSummary, slotsFor } from '../../lib/hospital'
import type { HospOrder, Hospitalization } from '../../lib/hospital'
import { SpeciesIcon } from '../../components/SpeciesIcon'
import { AdministrationModal } from '../../components/clinic/hospital-forms'
import { card } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// TABLERO DE INTERNACIÓN (/clinica/internacion)
// Cada internado con lo que toca ahora: dosis atrasadas (rojo), las de la próxima hora
// y si falta tomar el control. Se actualiza solo: pensado para la PC o tablet de la sala.
// ==========================================================

const MIN = 60_000

type Due = { order: HospOrder; at: Date; overdue: boolean }

// Dosis pendientes de las últimas 12 horas y de la próxima hora
function dueItems(h: Hospitalization, now: Date): Due[] {
  const from = new Date(now.getTime() - 12 * 60 * MIN)
  const to = new Date(now.getTime() + 60 * MIN)
  const done = new Set(h.administrations.map((a) => `${a.orderId}|${new Date(a.scheduledAt).getTime()}`))
  return h.orders
    .flatMap((o) => slotsFor(o, from, to).map((at) => ({ order: o, at, overdue: at.getTime() < now.getTime() - 30 * MIN })))
    .filter((d) => !done.has(`${d.order.id}|${d.at.getTime()}`))
    .sort((a, b) => a.at.getTime() - b.at.getTime())
}

export function ClinicHospital() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const queryClient = useQueryClient()
  const [view, setView] = useState<'active' | 'discharged'>('active')
  const [marking, setMarking] = useState<{ hospId: string; order: HospOrder; at: Date } | null>(null)
  const now = new Date()

  const key = ['clinic', clinicId, 'hospital', view]
  const { data, isLoading } = useQuery<Hospitalization[]>({
    queryKey: key,
    queryFn: async () => (await api.get(`/clinics/${clinicId}/hospitalizations`, {
      params: { status: view === 'active' ? 'ACTIVE' : 'DISCHARGED', from: new Date(Date.now() - 13 * 60 * MIN).toISOString(), to: new Date(Date.now() + 2 * 60 * MIN).toISOString() },
    })).data,
    refetchInterval: view === 'active' ? 60_000 : false,
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-brand text-xl font-bold text-gray-900 dark:text-white">
          Internación {view === 'active' && data && <span className="font-normal text-gray-600 dark:text-gray-400">· {data.length} {data.length === 1 ? 'paciente' : 'pacientes'}</span>}
        </h2>
        <div role="group" aria-label="Vista" className="inline-flex rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
          {([['active', 'Internados'], ['discharged', 'Altas recientes']] as const).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${view === v ? 'bg-white text-emerald-800 shadow-sm dark:bg-zinc-900 dark:text-emerald-300' : 'text-gray-600 dark:text-gray-400'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
      ) : !data?.length ? (
        <div className={`${card} text-center`}>
          <BedDouble size={28} aria-hidden="true" className="mx-auto text-gray-400" />
          <p className="mt-2 text-gray-700 dark:text-gray-300">{view === 'active' ? 'No hay pacientes internados.' : 'Todavía no hubo altas.'}</p>
          {view === 'active' && <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Se interna desde la ficha del paciente, con el botón “Internar”.</p>}
        </div>
      ) : view === 'discharged' ? (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-3xl border border-gray-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {data.map((h) => (
            <li key={h.id}>
              <Link to={`/clinica/internacion/${h.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50 dark:hover:bg-zinc-800/60">
                <SpeciesIcon species={h.patient.species} size={20} className="flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-semibold text-gray-900 dark:text-white">{h.patient.name} <span className="font-normal text-gray-600 dark:text-gray-400">· {h.reason}</span></span>
                  <span className="block text-gray-600 dark:text-gray-400">{new Date(h.admittedAt).toLocaleDateString('es-AR')} al {h.dischargedAt && new Date(h.dischargedAt).toLocaleDateString('es-AR')} · {h.dischargeType && DISCHARGE_LABEL[h.dischargeType]}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {data.map((h) => {
            const due = dueItems(h, now)
            const fluids = h.orders.filter(isContinuous)
            const vitalsAt = nextVitalsDue(h)
            const vitalsLate = vitalsAt && vitalsAt.getTime() < now.getTime()
            return (
              <article key={h.id} className={`${card} flex flex-col gap-3 ${due.some((d) => d.overdue) ? 'ring-2 ring-red-300 dark:ring-red-900' : ''}`}>
                <header className="flex items-start justify-between gap-3">
                  <Link to={`/clinica/internacion/${h.id}`} className="min-w-0 hover:underline">
                    <p className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
                      <SpeciesIcon species={h.patient.species} size={18} className="text-emerald-600 dark:text-emerald-400" />
                      {h.patient.name}
                      {h.patient.alerts && <AlertTriangle size={15} aria-label={`Alertas: ${h.patient.alerts}`} className="text-amber-600" />}
                    </p>
                    <p className="truncate text-sm text-gray-600 dark:text-gray-400">{h.reason} · {fullName(h.patient.client)}</p>
                  </Link>
                  <span className="flex-shrink-0 text-right text-xs text-gray-600 dark:text-gray-400">
                    <span className="block font-semibold text-gray-900 dark:text-white">Día {hospitalDay(h.admittedAt)}</span>
                    {h.location}
                  </span>
                </header>

                {fluids.map((o) => (
                  <p key={o.id} className="rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-900 dark:bg-sky-900/20 dark:text-sky-100">Goteo: {o.drug} · {orderSummary(o)}</p>
                ))}

                {due.length === 0 ? (
                  <p className="flex items-center gap-1.5 text-sm text-emerald-800 dark:text-emerald-300"><Check size={16} aria-hidden="true" /> Medicación al día</p>
                ) : (
                  <ul className="space-y-1.5">
                    {due.slice(0, 6).map((d) => (
                      <li key={`${d.order.id}-${d.at.getTime()}`}>
                        <button
                          type="button"
                          onClick={() => setMarking({ hospId: h.id, order: d.order, at: d.at })}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm ${d.overdue ? 'bg-red-50 text-red-900 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-100' : 'bg-gray-50 text-gray-900 hover:bg-gray-100 dark:bg-black/20 dark:text-gray-100 dark:hover:bg-zinc-800'}`}
                        >
                          <span className="min-w-0">
                            <span className="font-semibold tabular-nums">{timeOf(d.at.toISOString())}</span> {d.order.drug}
                            <span className="block truncate text-xs opacity-80">{orderSummary(d.order)}</span>
                          </span>
                          <span className="flex-shrink-0 text-xs font-semibold">{d.overdue ? 'Atrasada' : 'Marcar'}</span>
                        </button>
                      </li>
                    ))}
                    {due.length > 6 && <li className="text-xs text-gray-600 dark:text-gray-400">y {due.length - 6} más en la planilla</li>}
                  </ul>
                )}

                <p className={`mt-auto flex items-center gap-1.5 text-sm ${vitalsLate ? 'font-semibold text-red-700 dark:text-red-400' : 'text-gray-600 dark:text-gray-400'}`}>
                  <HeartPulse size={16} aria-hidden="true" />
                  {vitalsAt ? (vitalsLate ? `Control atrasado (tocaba a las ${timeOf(vitalsAt.toISOString())})` : `Próximo control: ${timeOf(vitalsAt.toISOString())}`) : 'Controles a criterio'}
                  {h.vitals[0]?.temperatureC != null && <span className="ml-auto tabular-nums">Última T° {h.vitals[0].temperatureC.toLocaleString('es-AR')} °C</span>}
                </p>
              </article>
            )
          })}
        </div>
      )}

      {marking && (
        <AdministrationModal
          clinicId={clinicId}
          hospId={marking.hospId}
          order={marking.order}
          scheduledAt={marking.at}
          onClose={() => setMarking(null)}
          onSaved={() => { setMarking(null); queryClient.invalidateQueries({ queryKey: ['clinic', clinicId, 'hospital'] }) }}
        />
      )}
    </div>
  )
}
