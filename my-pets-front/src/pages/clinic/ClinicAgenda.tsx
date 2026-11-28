import { useMemo, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '../../lib/axios'
import { STATUS_CLASS, localDay, timeOf, useClinicVets } from '../../lib/clinic'
import type { Appointment } from '../../lib/clinic'
import { AppointmentFormModal, AppointmentRow } from '../../components/clinic/appointments'
import { card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// AGENDA (/clinica/agenda?dia=AAAA-MM-DD&vista=semana&vet=id)
// Vista por día (lista con acciones) y por semana (resumen para ver huecos).
// ==========================================================

const parseDay = (s: string | null) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date()
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7)) // lunes

export function ClinicAgenda() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const day = parseDay(params.get('dia'))
  const week = params.get('vista') === 'semana'
  const vetId = params.get('vet') ?? ''
  const vets = useClinicVets(clinicId)
  const [editing, setEditing] = useState<Appointment | null>(null)
  const [creating, setCreating] = useState(false)

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)))
    setParams(next, { replace: true })
  }

  const range = useMemo(() => {
    const start = week ? startOfWeek(day) : new Date(day.getFullYear(), day.getMonth(), day.getDate())
    const end = addDays(start, week ? 7 : 1)
    return { from: start.toISOString(), to: end.toISOString(), start }
  }, [day, week])

  const key = ['clinic', clinicId, 'appointments', range.from, range.to, vetId]
  const { data, isLoading } = useQuery<Appointment[]>({
    queryKey: key,
    queryFn: async () => (await api.get(`/clinics/${clinicId}/appointments`, { params: { from: range.from, to: range.to, ...(vetId ? { vetId } : {}) } })).data,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })

  const isToday = localDay(day) === localDay(new Date())
  const title = week
    ? `Semana del ${range.start.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })}`
    : day.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
  const active = (data ?? []).filter((a) => a.status !== 'CANCELLED')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => update({ dia: localDay(addDays(day, week ? -7 : -1)) })} aria-label={week ? 'Semana anterior' : 'Día anterior'} className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-zinc-800"><ChevronLeft size={20} aria-hidden="true" /></button>
          <button type="button" onClick={() => update({ dia: null })} disabled={isToday && !week} className={`${secondaryButton} px-3 py-1.5`}>Hoy</button>
          <button type="button" onClick={() => update({ dia: localDay(addDays(day, week ? 7 : 1)) })} aria-label={week ? 'Semana siguiente' : 'Día siguiente'} className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-zinc-800"><ChevronRight size={20} aria-hidden="true" /></button>
        </div>
        <h2 className="font-brand text-xl font-bold capitalize text-gray-900 dark:text-white">{title}</h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label htmlFor="agenda-day" className="sr-only">Ir a una fecha</label>
          <input id="agenda-day" type="date" value={localDay(day)} onChange={(e) => update({ dia: e.target.value || null })} className={`${inputClass} w-auto py-2`} />
          <label htmlFor="agenda-vet" className="sr-only">Veterinario</label>
          <select id="agenda-vet" value={vetId} onChange={(e) => update({ vet: e.target.value || null })} className={`${inputClass} w-auto py-2`}>
            <option value="">Todos</option>
            {vets.data?.map((v) => <option key={v.id} value={v.id}>{v.user.name} {v.user.lastname}</option>)}
            <option value="none">Sin asignar</option>
          </select>
          <div role="group" aria-label="Vista" className="inline-flex rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
            {[['', 'Día'], ['semana', 'Semana']].map(([v, label]) => (
              <button key={v} type="button" aria-pressed={(v === 'semana') === week} onClick={() => update({ vista: v || null })} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${(v === 'semana') === week ? 'bg-white text-emerald-800 shadow-sm dark:bg-zinc-900 dark:text-emerald-300' : 'text-gray-600 dark:text-gray-400'}`}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setCreating(true)} className={primaryButton}><CalendarPlus size={18} aria-hidden="true" /> Nuevo turno</button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
      ) : week ? (
        <div className="grid gap-3 md:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addDays(range.start, i)).map((d) => {
            const list = active.filter((a) => localDay(new Date(a.startsAt)) === localDay(d))
            const today = localDay(d) === localDay(new Date())
            return (
              <section key={localDay(d)} aria-label={d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' })} className={`rounded-2xl border p-3 ${today ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-900/10' : 'border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'}`}>
                <button type="button" onClick={() => update({ dia: localDay(d), vista: null })} className="mb-2 w-full text-left text-sm font-semibold capitalize text-gray-900 hover:underline dark:text-white">
                  {d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' })}
                  <span className="ml-1 font-normal text-gray-500 dark:text-gray-400">· {list.length}</span>
                </button>
                <ul className="space-y-1.5">
                  {list.map((a) => (
                    <li key={a.id}>
                      <button type="button" onClick={() => setEditing(a)} className={`w-full rounded-lg px-2 py-1.5 text-left text-xs ${STATUS_CLASS[a.status]}`}>
                        <span className="font-semibold tabular-nums">{timeOf(a.startsAt)}</span> {a.patient.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      ) : (data ?? []).length === 0 ? (
        <div className={`${card} text-center`}>
          <p className="text-gray-700 dark:text-gray-300">No hay turnos {isToday ? 'para hoy' : 'este día'}.</p>
          <button type="button" onClick={() => setCreating(true)} className={`${primaryButton} mt-4`}><CalendarPlus size={18} aria-hidden="true" /> Dar un turno</button>
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-3xl border border-gray-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {(data ?? []).map((a) => (
            <AppointmentRow key={a.id} a={a} clinicId={clinicId} clinicName={membership.clinic.name} role={membership.role} onChange={refresh} onEdit={setEditing} />
          ))}
        </ul>
      )}

      {(creating || editing) && (
        <AppointmentFormModal
          clinicId={clinicId}
          appointment={editing}
          defaultDate={day}
          defaultVetId={vetId && vetId !== 'none' ? vetId : null}
          onClose={() => { setCreating(false); setEditing(null) }}
          onSaved={() => { setCreating(false); setEditing(null); refresh() }}
        />
      )}
    </div>
  )
}
