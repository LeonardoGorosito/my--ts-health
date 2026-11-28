import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, MessageCircle } from 'lucide-react'
import { api } from '../../lib/axios'
import { dayRange, fullName, localDay, waLink } from '../../lib/clinic'
import type { Appointment, Membership } from '../../lib/clinic'
import { daysFromToday, formatDay } from '../../lib/dates'
import { daysToExpiry, qty } from '../../lib/stock'
import { SpeciesIcon } from '../SpeciesIcon'
import { AppointmentFormModal, AppointmentRow } from './appointments'
import { card, primaryButton } from './ui'

// ==========================================================
// PANEL DEL DÍA (Inicio de la clínica)
// Turnos de hoy, vacunas/desparasitaciones por vencer y controles de la semana,
// con botón de WhatsApp para avisar a cada dueño.
// ==========================================================

type PatientRef = { id: string; name: string; species: string; sex: string | null; client: { name: string; lastname: string; phone: string | null } }
type Dashboard = {
  appointments: Appointment[]
  preventives: { id: string; kind: 'VACCINE' | 'DEWORMING'; name: string; nextDueDate: string; patient: PatientRef }[]
  controls: { id: string; nextControl: string; reason: string; patient: PatientRef }[]
  stock?: {
    lowStock: { id: string; name: string; presentation: string; unit: string; minStock: number | null; total: number }[]
    expiringLots: { id: string; lot: string; expiresAt: string; quantity: number; product: { id: string; name: string; presentation: string; unit: string } }[]
  }
}

const dueLabel = (iso: string) => {
  const d = daysFromToday(iso)
  if (d < 0) return { text: `Venció hace ${-d} ${d === -1 ? 'día' : 'días'}`, cls: 'text-red-700 dark:text-red-400' }
  if (d === 0) return { text: 'Vence hoy', cls: 'text-amber-800 dark:text-amber-300' }
  return { text: `Vence ${d === 1 ? 'mañana' : `en ${d} días`} (${formatDay(iso)})`, cls: 'text-amber-800 dark:text-amber-300' }
}

export function TodayPanel({ membership }: { membership: Membership }) {
  const clinicId = membership.clinic.id
  const clinicName = membership.clinic.name
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<Appointment | null>(null)
  const [creating, setCreating] = useState(false)
  const today = new Date()
  const { data } = useQuery<Dashboard>({
    queryKey: ['clinic', clinicId, 'dashboard', localDay(today)],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/dashboard`, { params: { ...dayRange(today), day: localDay(today) } })).data,
    refetchInterval: 60_000, // la recepción deja el panel abierto: se actualiza solo
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })

  const pending = data?.appointments.filter((a) => a.status !== 'CANCELLED') ?? []
  const done = pending.filter((a) => a.status === 'ATTENDED').length

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section aria-labelledby="today-title">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="today-title" className="font-semibold text-gray-900 dark:text-white">
            Turnos de hoy {pending.length > 0 && <span className="font-normal text-gray-600 dark:text-gray-400">· {done} de {pending.length} atendidos</span>}
          </h2>
          <div className="flex items-center gap-3">
            <Link to="/clinica/agenda" className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Ver agenda</Link>
            <button type="button" onClick={() => setCreating(true)} className={`${primaryButton} px-3 py-2`}><CalendarPlus size={16} aria-hidden="true" /> Turno</button>
          </div>
        </div>
        {!data ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
        ) : data.appointments.length === 0 ? (
          <p className={`${card} text-center text-gray-600 dark:text-gray-400`}>No hay turnos para hoy.</p>
        ) : (
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-3xl border border-gray-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {data.appointments.map((a) => (
              <AppointmentRow key={a.id} a={a} clinicId={clinicId} clinicName={clinicName} role={membership.role} onChange={refresh} onEdit={setEditing} />
            ))}
          </ul>
        )}
      </section>

      <div className="space-y-6">
        <section aria-labelledby="due-title" className={card}>
          <h2 id="due-title" className="mb-3 font-semibold text-gray-900 dark:text-white">Vacunas y desparasitaciones por vencer</h2>
          {!data?.preventives.length ? (
            <p className="text-sm text-gray-600 dark:text-gray-400">Nada vence esta semana.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-zinc-800">
              {data.preventives.map((p) => {
                const due = dueLabel(p.nextDueDate)
                const msg = `Hola ${p.patient.client.name}, te escribimos de ${clinicName}: a ${p.patient.name} le toca ${p.kind === 'VACCINE' ? 'la vacuna' : 'la desparasitación'} ${p.name}. ¿Te damos un turno?`
                return <DueRow key={p.id} patient={p.patient} title={`${p.kind === 'VACCINE' ? 'Vacuna' : 'Desparasitación'} ${p.name}`} detail={due.text} detailCls={due.cls} wa={waLink(p.patient.client.phone, msg)} />
              })}
            </ul>
          )}
        </section>

        {data?.stock && (data.stock.lowStock.length > 0 || data.stock.expiringLots.length > 0) && (
          <section aria-labelledby="stock-title" className={card}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="stock-title" className="font-semibold text-gray-900 dark:text-white">Stock para revisar</h2>
              <Link to="/clinica/stock" className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Ver stock</Link>
            </div>
            <ul className="space-y-1.5 text-sm">
              {data.stock.lowStock.map((p) => (
                <li key={p.id}>
                  <Link to={`/clinica/stock/${p.id}`} className="font-semibold text-gray-900 hover:underline dark:text-white">{p.name}</Link>
                  <span className="text-red-700 dark:text-red-400"> · quedan {qty(p.total, p.unit)}</span>
                </li>
              ))}
              {data.stock.expiringLots.map((l) => {
                const d = daysToExpiry(l.expiresAt)
                return (
                  <li key={l.id}>
                    <Link to={`/clinica/stock/${l.product.id}`} className="font-semibold text-gray-900 hover:underline dark:text-white">{l.product.name}</Link>
                    <span className={d < 0 ? 'text-red-700 dark:text-red-400' : 'text-amber-800 dark:text-amber-300'}>
                      {' '}· lote {l.lot || 's/n'} ({qty(l.quantity, l.product.unit)}) {d < 0 ? 'vencido' : d === 0 ? 'vence hoy' : `vence en ${d} días`}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <section aria-labelledby="controls-title" className={card}>
          <h2 id="controls-title" className="mb-3 font-semibold text-gray-900 dark:text-white">Controles de esta semana</h2>
          {!data?.controls.length ? (
            <p className="text-sm text-gray-600 dark:text-gray-400">No hay controles programados.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-zinc-800">
              {data.controls.map((c) => {
                const d = daysFromToday(c.nextControl)
                const msg = `Hola ${c.patient.client.name}, te escribimos de ${clinicName}: ${c.patient.name} tiene el control ${d === 0 ? 'hoy' : d === 1 ? 'mañana' : `el ${formatDay(c.nextControl)}`}. ¿Te damos un turno?`
                return <DueRow key={c.id} patient={c.patient} title={`Control: ${c.reason}`} detail={d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : formatDay(c.nextControl)} detailCls="text-gray-700 dark:text-gray-300" wa={waLink(c.patient.client.phone, msg)} />
              })}
            </ul>
          )}
        </section>
      </div>

      {(creating || editing) && (
        <AppointmentFormModal
          clinicId={clinicId}
          appointment={editing}
          onClose={() => { setCreating(false); setEditing(null) }}
          onSaved={() => { setCreating(false); setEditing(null); refresh() }}
        />
      )}
    </div>
  )
}

function DueRow({ patient, title, detail, detailCls, wa }: { patient: PatientRef; title: string; detail: string; detailCls: string; wa: string | null }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <Link to={`/clinica/pacientes/${patient.id}`} className="flex min-w-0 items-center gap-3 hover:underline">
        <SpeciesIcon species={patient.species} size={18} className="flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="min-w-0 text-sm">
          <span className="block truncate font-semibold text-gray-900 dark:text-white">{patient.name} <span className="font-normal text-gray-600 dark:text-gray-400">· {fullName(patient.client)}</span></span>
          <span className="block truncate text-gray-700 dark:text-gray-300">{title}</span>
          <span className={`block font-semibold ${detailCls}`}>{detail}</span>
        </span>
      </Link>
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Avisar a ${patient.client.name} por WhatsApp`} className="flex-shrink-0 rounded-lg p-2 text-[#128C7E] hover:bg-emerald-50 dark:hover:bg-emerald-900/20">
          <MessageCircle size={18} aria-hidden="true" />
        </a>
      ) : (
        <span className="flex-shrink-0 text-xs text-gray-500 dark:text-gray-400">Sin teléfono</span>
      )}
    </li>
  )
}
