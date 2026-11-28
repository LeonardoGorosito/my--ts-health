import { useMemo, useState } from 'react'
import type React from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, ArrowLeft, Check, ChevronLeft, ChevronRight, HeartPulse, Pencil, Plus, Receipt, X } from 'lucide-react'
import { api } from '../../lib/axios'
import { apiMessage, canClinical, canDelete, fullName, localDay, timeOf } from '../../lib/clinic'
import { DISCHARGE_LABEL, ROUTE_LABEL, hospitalDay, isContinuous, nextVitalsDue, orderSummary, slotsFor } from '../../lib/hospital'
import type { HospAdministration, HospOrder, HospVitals, Hospitalization } from '../../lib/hospital'
import { SpeciesIcon } from '../../components/SpeciesIcon'
import { AdministrationModal, AdmitModal, DischargeModal, OrderModal, VitalsModal } from '../../components/clinic/hospital-forms'
import { card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// INTERNACIÓN DE UN PACIENTE (/clinica/internacion/:id)
// Planilla horaria del día, controles, evolución y alta.
// ==========================================================

type Tab = 'sheet' | 'vitals' | 'notes'
const HOURS = Array.from({ length: 24 }, (_, i) => i)

export function HospitalizationPage() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const clinical = canClinical(membership.role)
  const { id } = useParams()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<Tab>('sheet')
  const [modal, setModal] = useState<
    | { kind: 'order'; order: HospOrder | null }
    | { kind: 'mark'; order: HospOrder; at: Date; existing: HospAdministration | null }
    | { kind: 'vitals' } | { kind: 'discharge' } | { kind: 'edit' } | null
  >(null)

  const key = ['clinic', clinicId, 'hospitalization', id]
  const { data: h, isLoading } = useQuery<Hospitalization>({
    queryKey: key,
    queryFn: async () => (await api.get(`/clinics/${clinicId}/hospitalizations/${id}`)).data,
    refetchInterval: 60_000,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })
  const close = () => setModal(null)
  const saved = () => { setModal(null); refresh() }

  if (isLoading) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
  if (!h) return <p className="text-gray-600 dark:text-gray-400">No encontramos la internación. <Link to="/clinica/internacion" className="font-semibold underline">Volver</Link></p>

  const active = h.status === 'ACTIVE'
  const vitalsAt = active ? nextVitalsDue(h) : null

  const stopOrder = async (o: HospOrder, resume = false) => {
    if (!resume && !window.confirm(`¿Suspender ${o.drug}? Deja de aparecer en la planilla desde ahora.`)) return
    try {
      await api.post(`/clinics/${clinicId}/hospitalizations/${h.id}/orders/${o.id}/stop`, { resume })
      refresh()
    } catch (err) { toast.error(apiMessage(err, 'No se pudo cambiar la indicación')) }
  }

  return (
    <div className="space-y-6">
      <Link to="/clinica/internacion" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:underline dark:text-gray-300">
        <ArrowLeft size={16} aria-hidden="true" /> Internación
      </Link>

      {/* Encabezado */}
      <section className={`${card} flex flex-col gap-4 sm:flex-row sm:items-start`}>
        <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
          <SpeciesIcon species={h.patient.species} size={28} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">
            <Link to={`/clinica/pacientes/${h.patient.id}`} className="hover:underline">{h.patient.name}</Link>
            <span className={`ml-3 align-middle rounded-full px-2.5 py-0.5 text-xs font-semibold ${active ? 'bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200' : 'bg-gray-100 text-gray-700 dark:bg-zinc-800 dark:text-gray-300'}`}>
              {active ? `Internado · día ${hospitalDay(h.admittedAt)}` : h.dischargeType ? DISCHARGE_LABEL[h.dischargeType] : 'Alta'}
            </span>
          </h2>
          <p className="text-gray-700 dark:text-gray-300">{h.reason}{h.diagnosis ? ` · ${h.diagnosis}` : ''}</p>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Ingreso {new Date(h.admittedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}
            {h.location && ` · ${h.location}`}
            {h.vet && ` · ${h.vet.user.name} ${h.vet.user.lastname}`}
            {h.admissionWeightKg && ` · ${h.admissionWeightKg.toLocaleString('es-AR')} kg al ingreso`}
            {' · '}{fullName(h.patient.client)}{h.patient.client.phone && ` (${h.patient.client.phone})`}
          </p>
        </div>
        {!active && (
          <Link to={`/clinica/caja/cobros/nuevo?internacion=${h.id}`} className={`${secondaryButton} flex-shrink-0`}><Receipt size={16} aria-hidden="true" /> Cobrar internación</Link>
        )}
        {active && clinical && (
          <div className="flex flex-shrink-0 flex-wrap gap-2 sm:flex-col sm:items-end">
            <button type="button" onClick={() => setModal({ kind: 'discharge' })} className={primaryButton}>Dar el alta</button>
            <button type="button" onClick={() => setModal({ kind: 'edit' })} className={secondaryButton}><Pencil size={15} aria-hidden="true" /> Editar datos</button>
          </div>
        )}
      </section>

      {h.patient.alerts && (
        <div role="note" className="flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-100">
          <AlertTriangle size={20} aria-hidden="true" className="mt-0.5 flex-shrink-0 text-amber-700 dark:text-amber-300" />
          <p className="whitespace-pre-line"><strong>Alertas:</strong> {h.patient.alerts}</p>
        </div>
      )}

      {!active && h.dischargeSummary && (
        <section className={card} aria-labelledby="epicrisis">
          <h3 id="epicrisis" className="font-semibold text-gray-900 dark:text-white">
            Epicrisis · {h.dischargedAt && new Date(h.dischargedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}
          </h3>
          <p className="mt-2 whitespace-pre-line text-gray-800 dark:text-gray-200">{h.dischargeSummary}</p>
        </section>
      )}

      <div role="tablist" aria-label="Secciones de la internación" className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-zinc-800">
        {([['sheet', 'Planilla'], ['vitals', 'Controles'], ['notes', 'Evolución']] as const).map(([t, label]) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-3 pb-3 pt-1 text-sm font-semibold ${tab === t ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400' : 'border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'}`}>
            {label}
            {t === 'vitals' && vitalsAt && vitalsAt.getTime() < Date.now() && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-red-500" aria-label="control atrasado" />}
          </button>
        ))}
      </div>

      {tab === 'sheet' && (
        <Sheet
          h={h}
          clinical={clinical && active}
          canMark={active}
          onAdd={() => setModal({ kind: 'order', order: null })}
          onEdit={(o) => setModal({ kind: 'order', order: o })}
          onStop={stopOrder}
          onMark={(order, at, existing) => setModal({ kind: 'mark', order, at, existing })}
        />
      )}
      {tab === 'vitals' && (
        <Vitals
          vitals={h.vitals}
          nextAt={vitalsAt}
          canAdd={active}
          canRemove={canDelete(membership.role)}
          onAdd={() => setModal({ kind: 'vitals' })}
          onRemove={async (v) => {
            if (!window.confirm('¿Borrar este control?')) return
            try { await api.delete(`/clinics/${clinicId}/hospitalizations/${h.id}/vitals/${v.id}`); refresh() } catch (err) { toast.error(apiMessage(err, 'No se pudo borrar')) }
          }}
        />
      )}
      {tab === 'notes' && <Notes h={h} clinicId={clinicId} canWrite={clinical} onSaved={refresh} />}

      {modal?.kind === 'order' && <OrderModal clinicId={clinicId} hospId={h.id} order={modal.order} onClose={close} onSaved={saved} />}
      {modal?.kind === 'mark' && <AdministrationModal clinicId={clinicId} hospId={h.id} order={modal.order} scheduledAt={modal.at} existing={modal.existing} onClose={close} onSaved={saved} />}
      {modal?.kind === 'vitals' && <VitalsModal clinicId={clinicId} hospId={h.id} onClose={close} onSaved={saved} />}
      {modal?.kind === 'discharge' && <DischargeModal clinicId={clinicId} hospId={h.id} patientName={h.patient.name} onClose={close} onSaved={saved} />}
      {modal?.kind === 'edit' && (
        <AdmitModal clinicId={clinicId} patientId={h.patient.id} patientName={h.patient.name} hosp={h} onClose={close} onSaved={saved} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------
// PLANILLA HORARIA (una fila por indicación, una columna por hora)
// ---------------------------------------------------------------
function Sheet({ h, clinical, canMark, onAdd, onEdit, onStop, onMark }: {
  h: Hospitalization
  clinical: boolean
  canMark: boolean
  onAdd: () => void
  onEdit: (o: HospOrder) => void
  onStop: (o: HospOrder, resume?: boolean) => void
  onMark: (o: HospOrder, at: Date, existing: HospAdministration | null) => void
}) {
  const [day, setDay] = useState(() => new Date())
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600_000)
  const now = Date.now()
  const nowHour = localDay(new Date()) === localDay(day) ? new Date().getHours() : -1
  const marks = useMemo(() => new Map(h.administrations.map((a) => [`${a.orderId}|${new Date(a.scheduledAt).getTime()}`, a])), [h.administrations])
  const shift = (n: number) => setDay((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))

  // Se muestran las indicaciones vigentes ese día (las suspendidas antes, no)
  const orders = h.orders.filter((o) => {
    const start = new Date(o.startsAt).getTime()
    const end = Math.min(...[o.endsAt, o.stoppedAt].filter(Boolean).map((d) => new Date(d!).getTime()), Infinity)
    return start < dayEnd.getTime() && end > dayStart.getTime()
  })

  return (
    <section className={card} aria-label="Planilla">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => shift(-1)} aria-label="Día anterior" className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-zinc-800"><ChevronLeft size={18} aria-hidden="true" /></button>
        <p className="font-semibold capitalize text-gray-900 dark:text-white">{day.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <button type="button" onClick={() => shift(1)} aria-label="Día siguiente" className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-zinc-800"><ChevronRight size={18} aria-hidden="true" /></button>
        {nowHour === -1 && <button type="button" onClick={() => setDay(new Date())} className={`${secondaryButton} px-3 py-1.5`}>Hoy</button>}
        {clinical && <button type="button" onClick={onAdd} className={`${primaryButton} ml-auto`}><Plus size={16} aria-hidden="true" /> Indicación</button>}
      </div>

      {orders.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">{clinical ? 'Todavía no hay indicaciones para este día. Agregá la primera.' : 'No hay indicaciones para este día.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 w-64 bg-white pb-2 text-left text-xs font-semibold text-gray-600 dark:bg-zinc-900 dark:text-gray-400">Indicación</th>
                {HOURS.map((hr) => (
                  <th key={hr} scope="col" className={`pb-2 text-center text-xs font-semibold tabular-nums ${hr === nowHour ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'}`}>{String(hr).padStart(2, '0')}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const slots = slotsFor(o, dayStart, dayEnd)
                const stopped = !!o.stoppedAt
                return (
                  <tr key={o.id} className={stopped ? 'opacity-60' : ''}>
                    <th scope="row" className="sticky left-0 z-10 border-t border-gray-100 bg-white py-2 pr-3 text-left align-top font-normal dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="font-semibold text-gray-900 dark:text-white">{o.drug}{o.presentation ? <span className="font-normal text-gray-600 dark:text-gray-400"> {o.presentation}</span> : null}</p>
                      <p className="text-xs text-gray-700 dark:text-gray-300" title={ROUTE_LABEL[o.route]}>{orderSummary(o)}</p>
                      {o.instructions && <p className="text-xs text-gray-500 dark:text-gray-400">{o.instructions}</p>}
                      {clinical && (
                        <p className="mt-1 flex gap-3 text-xs">
                          <button type="button" onClick={() => onEdit(o)} className="font-semibold text-gray-700 hover:underline dark:text-gray-300">Editar</button>
                          <button type="button" onClick={() => onStop(o, stopped)} className="font-semibold text-red-700 hover:underline dark:text-red-400">{stopped ? 'Reactivar' : 'Suspender'}</button>
                        </p>
                      )}
                    </th>
                    {isContinuous(o) ? (
                      <td colSpan={24} className="border-t border-gray-100 py-2 dark:border-zinc-800">
                        <div className="rounded-lg bg-sky-100 px-3 py-1.5 text-xs font-semibold text-sky-900 dark:bg-sky-900/40 dark:text-sky-100">Goteo continuo · {o.rateMlH?.toLocaleString('es-AR')} ml/h</div>
                      </td>
                    ) : (
                      HOURS.map((hr) => {
                        const inHour = slots.filter((s) => s.getHours() === hr)
                        return (
                          <td key={hr} className={`border-t border-gray-100 px-0.5 py-2 text-center align-top dark:border-zinc-800 ${hr === nowHour ? 'bg-emerald-50/60 dark:bg-emerald-900/10' : ''}`}>
                            {inHour.map((at) => {
                              const mark = marks.get(`${o.id}|${at.getTime()}`) ?? null
                              const overdue = !mark && at.getTime() < now - 30 * 60_000
                              const cls = mark?.status === 'GIVEN'
                                ? 'bg-emerald-600 text-white'
                                : mark?.status === 'SKIPPED'
                                  ? 'bg-amber-400 text-amber-950'
                                  : overdue
                                    ? 'bg-red-100 text-red-800 ring-1 ring-red-400 dark:bg-red-900/40 dark:text-red-100'
                                    : 'bg-gray-100 text-gray-700 dark:bg-zinc-800 dark:text-gray-300'
                              const label = `${o.drug} ${timeOf(at.toISOString())}: ${mark ? (mark.status === 'GIVEN' ? `dada por ${mark.byName}` : `omitida (${mark.note})`) : overdue ? 'atrasada' : 'pendiente'}`
                              return (
                                <button
                                  key={at.getTime()}
                                  type="button"
                                  disabled={!canMark}
                                  onClick={() => onMark(o, at, mark)}
                                  aria-label={label}
                                  title={label}
                                  className={`mx-auto flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-semibold tabular-nums ${cls} disabled:cursor-default`}
                                >
                                  {mark?.status === 'GIVEN' ? <Check size={14} aria-hidden="true" /> : mark?.status === 'SKIPPED' ? <X size={14} aria-hidden="true" /> : String(at.getMinutes()).padStart(2, '0')}
                                </button>
                              )
                            })}
                          </td>
                        )
                      })
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
        <span><span className="mr-1 inline-block h-3 w-3 rounded bg-gray-200 align-middle dark:bg-zinc-700" /> Pendiente</span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded bg-emerald-600 align-middle" /> Dada</span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded bg-amber-400 align-middle" /> No se dio</span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded bg-red-200 ring-1 ring-red-400 align-middle" /> Atrasada</span>
      </p>
    </section>
  )
}

// ---------------------------------------------------------------
// CONTROLES
// ---------------------------------------------------------------
function Vitals({ vitals, nextAt, canAdd, canRemove, onAdd, onRemove }: {
  vitals: HospVitals[]
  nextAt: Date | null
  canAdd: boolean
  canRemove: boolean
  onAdd: () => void
  onRemove: (v: HospVitals) => void
}) {
  const late = nextAt && nextAt.getTime() < Date.now()
  const temps = vitals.filter((v) => v.temperatureC != null)
  return (
    <section className={`${card} space-y-4`} aria-label="Controles">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={`flex items-center gap-1.5 text-sm ${late ? 'font-semibold text-red-700 dark:text-red-400' : 'text-gray-700 dark:text-gray-300'}`}>
          <HeartPulse size={16} aria-hidden="true" />
          {nextAt ? (late ? `Control atrasado: tocaba a las ${timeOf(nextAt.toISOString())}` : `Próximo control: ${nextAt.toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`) : 'Controles a criterio'}
        </p>
        {canAdd && <button type="button" onClick={onAdd} className={primaryButton}><Plus size={16} aria-hidden="true" /> Nuevo control</button>}
      </div>

      {temps.length >= 2 && <TempChart points={temps} />}

      {vitals.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">Todavía no hay controles.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-gray-600 dark:text-gray-400">
              <tr>
                {['Hora', 'T°', 'FC', 'FR', 'Mucosas', 'TLLC', 'Dolor', 'Apetito', 'Orina / MF', 'Peso', 'Notas', ''].map((t) => <th key={t} scope="col" className="pb-2 pr-3 font-semibold">{t}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
              {[...vitals].reverse().map((v) => (
                <tr key={v.id} className="align-top">
                  <td className="py-2 pr-3 tabular-nums text-gray-900 dark:text-white">{new Date(v.takenAt).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}<span className="block text-xs text-gray-500">{v.byName}</span></td>
                  <td className={`py-2 pr-3 tabular-nums ${v.temperatureC != null && (v.temperatureC >= 39.5 || v.temperatureC < 37.5) ? 'font-semibold text-red-700 dark:text-red-400' : ''}`}>{v.temperatureC?.toLocaleString('es-AR') ?? '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.heartRate ?? '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.respiratoryRate ?? '—'}</td>
                  <td className="py-2 pr-3">{v.mucous ?? '—'}</td>
                  <td className="py-2 pr-3">{v.capillaryRefill ?? '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.painScore ?? '—'}</td>
                  <td className="py-2 pr-3">{v.appetite ?? '—'}</td>
                  <td className="py-2 pr-3">{[v.urine, v.feces].filter(Boolean).join(' / ') || '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.weightKg?.toLocaleString('es-AR') ?? '—'}</td>
                  <td className="py-2 pr-3 text-gray-700 dark:text-gray-300">{v.notes}</td>
                  <td className="py-2">{canRemove && <button type="button" onClick={() => onRemove(v)} aria-label="Borrar control" className="text-xs font-semibold text-red-700 hover:underline dark:text-red-400">Borrar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// Gráfico simple de temperatura (línea), con la franja normal de referencia
function TempChart({ points }: { points: HospVitals[] }) {
  const W = 640, H = 160, P = { l: 36, r: 12, t: 10, b: 22 }
  const xs = points.map((p) => new Date(p.takenAt).getTime())
  const ys = points.map((p) => p.temperatureC!)
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(36.5, ...ys) - 0.3, maxY = Math.max(40, ...ys) + 0.3
  const x = (t: number) => P.l + ((t - minX) / Math.max(1, maxX - minX)) * (W - P.l - P.r)
  const y = (v: number) => P.t + (1 - (v - minY) / (maxY - minY)) * (H - P.t - P.b)
  const ticks = [37, 38, 39, 40].filter((t) => t >= minY && t <= maxY)
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Temperatura: de ${ys[0]} a ${ys[ys.length - 1]} °C`}>
        <rect x={P.l} y={y(39.2)} width={W - P.l - P.r} height={y(37.5) - y(39.2)} className="fill-emerald-50 dark:fill-emerald-900/20" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="stroke-gray-200 dark:stroke-zinc-800" />
            <text x={P.l - 6} y={y(t) + 4} textAnchor="end" className="fill-gray-500 text-[11px]">{t}°</text>
          </g>
        ))}
        <polyline fill="none" strokeWidth={2} className="stroke-emerald-600" points={points.map((p) => `${x(new Date(p.takenAt).getTime())},${y(p.temperatureC!)}`).join(' ')} />
        {points.map((p) => (
          <circle key={p.id} cx={x(new Date(p.takenAt).getTime())} cy={y(p.temperatureC!)} r={3.5} className={p.temperatureC! >= 39.5 || p.temperatureC! < 37.5 ? 'fill-red-600' : 'fill-emerald-600'} />
        ))}
      </svg>
      <figcaption className="text-xs text-gray-600 dark:text-gray-400">Temperatura (°C). La franja verde marca el rango normal aproximado.</figcaption>
    </figure>
  )
}

// ---------------------------------------------------------------
// EVOLUCIÓN
// ---------------------------------------------------------------
function Notes({ h, clinicId, canWrite, onSaved }: { h: Hospitalization; clinicId: string; canWrite: boolean; onSaved: () => void }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api.post(`/clinics/${clinicId}/hospitalizations/${h.id}/notes`, { text })
      setText('')
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className={`${card} space-y-4`} aria-label="Evolución">
      {canWrite && (
        <form onSubmit={submit} className="space-y-2">
          <label htmlFor="hosp-note" className="text-sm font-semibold text-gray-800 dark:text-gray-200">Nueva nota de evolución</label>
          <textarea id="hosp-note" rows={3} value={text} onChange={(e) => setText(e.target.value)} className={inputClass} placeholder="Ej: Día 2. Sin vómitos desde anoche, comenzó a comer. Se baja fluidoterapia a mantenimiento." />
          <button type="submit" disabled={saving || text.trim().length < 2} className={primaryButton}>{saving ? 'Guardando...' : 'Agregar nota'}</button>
        </form>
      )}
      {!h.notes?.length ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">Todavía no hay notas de evolución.</p>
      ) : (
        <ol className="space-y-4">
          {h.notes.map((n) => (
            <li key={n.id} className="border-l-0">
              <p className="text-xs text-gray-600 dark:text-gray-400"><span className="font-semibold tabular-nums text-gray-900 dark:text-white">{new Date(n.at).toLocaleString('es-AR', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> · Día {hospitalDay(h.admittedAt, new Date(n.at))} · {n.authorName}</p>
              <p className="mt-1 whitespace-pre-line text-gray-800 dark:text-gray-200">{n.text}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
