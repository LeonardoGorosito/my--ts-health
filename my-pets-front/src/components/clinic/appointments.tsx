import { useEffect, useState } from 'react'
import type React from 'react'
import { Link } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { AlertTriangle, Check, MessageCircle, Pencil, Plus, Receipt, Stethoscope, UserPlus, X } from 'lucide-react'
import { api } from '../../lib/axios'
import { STATUS_CLASS, STATUS_LABEL, apiMessage, canClinical, fullName, localDay, reminderText, timeOf, useClinicVets, waLink } from '../../lib/clinic'
import type { Appointment, AppointmentStatus, ClinicRole } from '../../lib/clinic'
import { SpeciesIcon } from '../SpeciesIcon'
import { SPECIES, SPECIES_ORDER } from '../../lib/species'
import type { Species } from '../../lib/species'
import { Field, Modal, inputClass, primaryButton, secondaryButton } from './ui'

type PatientOption = { id: string; name: string; species: string; client: { name: string; lastname: string } }
type ClientOption = { id: string; name: string; lastname: string; phone: string | null }

const DURATIONS = [15, 20, 30, 45, 60, 90, 120]

// ---------------------------------------------------------------
// FORMULARIO DE TURNO (nuevo o edición)
// ---------------------------------------------------------------
export function AppointmentFormModal({ clinicId, appointment, patient, defaultDate, defaultVetId, onClose, onSaved }: {
  clinicId: string
  appointment?: Appointment | null
  patient?: PatientOption | null // fijo cuando se da el turno desde la ficha del paciente
  defaultDate?: Date
  defaultVetId?: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const vets = useClinicVets(clinicId)
  const start = appointment ? new Date(appointment.startsAt) : null
  const [selected, setSelected] = useState<PatientOption | null>(appointment ? { ...appointment.patient } : patient ?? null)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<PatientOption[]>([])
  const [clientResults, setClientResults] = useState<ClientOption[]>([])
  const [searched, setSearched] = useState(false)
  // Alta rápida: dueño nuevo (null) o mascota nueva de un cliente que ya existe
  const [quick, setQuick] = useState<{ client: ClientOption | null } | null>(null)
  const [f, setF] = useState({
    date: localDay(start ?? defaultDate ?? new Date()),
    time: start ? timeOf(start.toISOString()) : '',
    durationMin: appointment?.durationMin ?? 30,
    vetId: appointment ? appointment.vetId ?? '' : defaultVetId ?? '',
    reason: appointment?.reason ?? '',
    notes: appointment?.notes ?? '',
  })
  const [saving, setSaving] = useState(false)

  // Búsqueda de paciente (por nombre, dueño, teléfono o microchip)
  useEffect(() => {
    if (selected || q.trim().length < 2) { setResults([]); setClientResults([]); setSearched(false); return }
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get(`/clinics/${clinicId}/search`, { params: { q: q.trim() } })
        setResults(data.patients)
        setClientResults(data.clients)
      } catch { setResults([]); setClientResults([]) }
      setSearched(true)
    }, 250)
    return () => clearTimeout(t)
  }, [q, selected, clinicId])

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: k === 'durationMin' ? Number(e.target.value) : e.target.value }))

  const save = async (force = false) => {
    if (!selected) return toast.error('Elegí el paciente')
    if (!f.time) return toast.error('Elegí la hora')
    setSaving(true)
    const body = {
      patientId: selected.id,
      vetId: f.vetId || null,
      startsAt: new Date(`${f.date}T${f.time}`).toISOString(),
      durationMin: f.durationMin,
      reason: f.reason,
      notes: f.notes,
      ...(appointment ? { status: appointment.status } : {}),
      force,
    }
    try {
      if (appointment) await api.put(`/clinics/${clinicId}/appointments/${appointment.id}`, body)
      else await api.post(`/clinics/${clinicId}/appointments`, body)
      toast.success(appointment ? 'Turno actualizado' : 'Turno agendado')
      onSaved()
    } catch (err) {
      setSaving(false)
      if (isAxiosError(err) && err.response?.data?.code === 'OVERLAP') {
        if (window.confirm(`${err.response.data.message}. ¿Agendarlo igual?`)) return save(true)
        return
      }
      toast.error(apiMessage(err, 'No se pudo guardar el turno'))
    }
  }

  return (
    <Modal title={appointment ? 'Editar turno' : 'Nuevo turno'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {selected ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 px-4 py-3 dark:bg-black/20">
              <span className="flex min-w-0 items-center gap-3">
                <SpeciesIcon species={selected.species} size={20} className="flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="min-w-0 text-sm">
                  <span className="block font-semibold text-gray-900 dark:text-white">{selected.name}</span>
                  <span className="block truncate text-gray-600 dark:text-gray-400">{fullName(selected.client)}</span>
                </span>
              </span>
              {!patient && !appointment && (
                <button type="button" onClick={() => setSelected(null)} className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Cambiar</button>
              )}
            </div>
          ) : (
            quick ? (
              <QuickPatient
                clinicId={clinicId}
                client={quick.client}
                initialName={q}
                onCancel={() => setQuick(null)}
                onCreated={(p) => { setQuick(null); setSelected(p) }}
              />
            ) : (
            <Field label="Paciente" hint="Buscá por nombre del paciente, del dueño, teléfono o microchip.">
              {(id) => (
                <div className="relative">
                  <input id={id} autoFocus value={q} onChange={(e) => setQ(e.target.value)} className={inputClass} placeholder="Ej: Chicho, Gorosito" autoComplete="off" />
                  {searched && (
                    <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
                      {results.map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => setSelected(p)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-zinc-800">
                            <SpeciesIcon species={p.species} size={18} className="text-emerald-600 dark:text-emerald-400" />
                            <span><span className="font-semibold text-gray-900 dark:text-white">{p.name}</span> <span className="text-gray-600 dark:text-gray-400">· {fullName(p.client)}</span></span>
                          </button>
                        </li>
                      ))}
                      {clientResults.map((c) => (
                        <li key={c.id}>
                          <button type="button" onClick={() => setQuick({ client: c })} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-zinc-800">
                            <UserPlus size={18} aria-hidden="true" className="text-gray-500" />
                            <span><span className="font-semibold text-gray-900 dark:text-white">{fullName(c)}</span> <span className="text-gray-600 dark:text-gray-400">· agregarle una mascota nueva</span></span>
                          </button>
                        </li>
                      ))}
                      <li className={results.length || clientResults.length ? 'border-t border-gray-100 dark:border-zinc-800' : ''}>
                        <button type="button" onClick={() => setQuick({ client: null })} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/20">
                          <Plus size={18} aria-hidden="true" /> {results.length || clientResults.length ? 'Es otra persona: cargarla acá' : 'No está cargado: cargarlo acá'}
                        </button>
                      </li>
                    </ul>
                  )}
                </div>
              )}
            </Field>
            )
          )}
        </div>
        <Field label="Día">{(id) => <input id={id} type="date" required value={f.date} onChange={set('date')} className={inputClass} />}</Field>
        <Field label="Hora">{(id) => <input id={id} type="time" required step={300} value={f.time} onChange={set('time')} className={inputClass} />}</Field>
        <Field label="Duración">
          {(id) => (
            <select id={id} value={f.durationMin} onChange={set('durationMin')} className={inputClass}>
              {DURATIONS.map((d) => <option key={d} value={d}>{d < 60 ? `${d} min` : `${d / 60} h${d % 60 ? ` ${d % 60} min` : ''}`}</option>)}
            </select>
          )}
        </Field>
        <Field label="Veterinario/a">
          {(id) => (
            <select id={id} value={f.vetId} onChange={set('vetId')} className={inputClass}>
              <option value="">Sin asignar</option>
              {vets.data?.map((v) => <option key={v.id} value={v.id}>{v.user.name} {v.user.lastname}</option>)}
            </select>
          )}
        </Field>
        <Field label="Motivo" className="sm:col-span-2">{(id) => <input id={id} required value={f.reason} onChange={set('reason')} className={inputClass} placeholder="Ej: vacuna anual, control post quirúrgico" />}</Field>
        <Field label="Notas (opcional)" className="sm:col-span-2">{(id) => <textarea id={id} rows={2} value={f.notes} onChange={set('notes')} className={inputClass} />}</Field>
        <div className="mt-2 flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button>
          <button type="submit" disabled={saving} className={primaryButton}>{saving ? 'Guardando...' : appointment ? 'Guardar' : 'Agendar turno'}</button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------
// ALTA RÁPIDA DESDE EL TURNO (alguien que todavía no está cargado en la clínica)
// Lo mínimo para agendar; el resto se completa después en la ficha.
// ---------------------------------------------------------------
function QuickPatient({ clinicId, client, initialName, onCancel, onCreated }: {
  clinicId: string
  client: ClientOption | null // cliente existente al que se le agrega una mascota
  initialName: string
  onCancel: () => void
  onCreated: (p: PatientOption) => void
}) {
  const [f, setF] = useState({ name: '', lastname: '', phone: '', petName: client ? '' : initialName, species: 'DOG' as Species })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }))

  const create = async () => {
    if (!client && (f.name.trim().length < 2 || f.lastname.trim().length < 2)) return toast.error('Completá nombre y apellido del dueño')
    if (!f.petName.trim()) return toast.error('Completá el nombre de la mascota')
    setSaving(true)
    try {
      const owner = client ?? (await api.post(`/clinics/${clinicId}/clients`, { name: f.name, lastname: f.lastname, phone: f.phone })).data
      const { data: pet } = await api.post(`/clinics/${clinicId}/patients`, { clientId: owner.id, name: f.petName, species: f.species, isCastrated: false })
      toast.success(client ? 'Mascota agregada' : 'Cliente y paciente cargados')
      onCreated({ id: pet.id, name: pet.name, species: pet.species, client: { name: owner.name, lastname: owner.lastname } })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo cargar'))
      setSaving(false)
    }
  }

  return (
    <div
      className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-900/10"
      // Enter acá carga al cliente en vez de enviar el formulario del turno
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); create() } }}
    >
      <p className="text-sm font-semibold text-gray-900 dark:text-white">
        {client ? `Nueva mascota de ${fullName(client)}` : 'Cliente nuevo'}
        <span className="block font-normal text-gray-600 dark:text-gray-400">Lo mínimo para dar el turno; el resto lo completás después en la ficha.</span>
      </p>
      {!client && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nombre">{(id) => <input id={id} autoFocus value={f.name} onChange={set('name')} className={inputClass} />}</Field>
          <Field label="Apellido">{(id) => <input id={id} value={f.lastname} onChange={set('lastname')} className={inputClass} />}</Field>
          <Field label="Teléfono">{(id) => <input id={id} type="tel" value={f.phone} onChange={set('phone')} className={inputClass} placeholder="Para el recordatorio" />}</Field>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mascota">{(id) => <input id={id} autoFocus={!!client} value={f.petName} onChange={set('petName')} className={inputClass} />}</Field>
        <Field label="Especie">
          {(id) => (
            <select id={id} value={f.species} onChange={set('species')} className={inputClass}>
              {SPECIES_ORDER.map((sp) => <option key={sp} value={sp}>{SPECIES[sp].label}</option>)}
            </select>
          )}
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={secondaryButton}>Volver a buscar</button>
        <button type="button" onClick={create} disabled={saving} className={primaryButton}>{saving ? 'Cargando...' : 'Cargar y usar'}</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------
// FILA DE TURNO (agenda y panel del día)
// ---------------------------------------------------------------
const NEXT_ACTIONS: Partial<Record<AppointmentStatus, { status: AppointmentStatus; label: string }[]>> = {
  SCHEDULED: [{ status: 'CONFIRMED', label: 'Confirmó' }, { status: 'CHECKED_IN', label: 'Llegó' }],
  CONFIRMED: [{ status: 'CHECKED_IN', label: 'Llegó' }],
  CHECKED_IN: [{ status: 'ATTENDED', label: 'Atendido' }],
}

export function AppointmentRow({ a, clinicId, clinicName, role, showDate = false, onChange, onEdit }: {
  a: Appointment
  clinicId: string
  clinicName: string
  role: ClinicRole
  showDate?: boolean
  onChange: () => void
  onEdit: (a: Appointment) => void
}) {
  const setStatus = async (status: AppointmentStatus) => {
    try {
      await api.patch(`/clinics/${clinicId}/appointments/${a.id}/status`, { status })
      onChange()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo cambiar el estado'))
    }
  }
  const closed = a.status === 'CANCELLED' || a.status === 'NO_SHOW'
  const wa = !closed && a.status !== 'ATTENDED' ? waLink(a.patient.client.phone, reminderText(a, clinicName)) : null
  const end = new Date(new Date(a.startsAt).getTime() + a.durationMin * 60_000)

  return (
    <li className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center ${closed ? 'opacity-60' : ''}`}>
      <div className="w-20 flex-shrink-0">
        <p className="font-brand text-lg font-bold tabular-nums text-gray-900 dark:text-white">{timeOf(a.startsAt)}</p>
        <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
          {showDate ? new Date(a.startsAt).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' }) : `hasta ${timeOf(end.toISOString())}`}
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <Link to={`/clinica/pacientes/${a.patient.id}`} className="font-semibold text-gray-900 hover:underline dark:text-white">
            <SpeciesIcon species={a.patient.species} size={16} className="mr-1 inline-block align-[-2px] text-emerald-600 dark:text-emerald-400" />
            {a.patient.name}
          </Link>
          <span className="text-sm text-gray-600 dark:text-gray-400">· {fullName(a.patient.client)}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[a.status]}`}>{STATUS_LABEL[a.status]}</span>
          {a.patient.alerts && <AlertTriangle size={15} aria-label={`Alertas: ${a.patient.alerts}`} className="text-amber-600" />}
        </p>
        <p className="truncate text-sm text-gray-700 dark:text-gray-300">
          {a.reason}{a.vet && <span className="text-gray-500 dark:text-gray-400"> · {a.vet.user.name} {a.vet.user.lastname}</span>}
        </p>
        {a.notes && <p className="truncate text-xs text-gray-500 dark:text-gray-400">{a.notes}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {NEXT_ACTIONS[a.status]?.map((act) => (
          <button key={act.status} type="button" onClick={() => setStatus(act.status)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-50 dark:text-emerald-300 dark:ring-emerald-900 dark:hover:bg-emerald-900/20">
            <Check size={14} aria-hidden="true" /> {act.label}
          </button>
        ))}
        {canClinical(role) && (a.status === 'CHECKED_IN' || a.status === 'ATTENDED') && !a.recordId && (
          <Link to={`/clinica/pacientes/${a.patient.id}/consulta/nueva?turno=${a.id}`} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">
            <Stethoscope size={14} aria-hidden="true" /> Cargar consulta
          </Link>
        )}
        {a.status === 'ATTENDED' && (
          <Link to={`/clinica/caja/cobros/nuevo?turno=${a.id}${a.recordId ? `&consulta=${a.recordId}` : ''}`} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-gray-800 ring-1 ring-gray-300 hover:bg-gray-50 dark:text-gray-200 dark:ring-zinc-700 dark:hover:bg-zinc-800">
            <Receipt size={14} aria-hidden="true" /> Cobrar
          </Link>
        )}
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Mandar recordatorio por WhatsApp a ${a.patient.client.name}`} title="Recordatorio por WhatsApp" className="rounded-lg p-2 text-[#128C7E] hover:bg-emerald-50 dark:hover:bg-emerald-900/20">
            <MessageCircle size={18} aria-hidden="true" />
          </a>
        )}
        <button type="button" onClick={() => onEdit(a)} aria-label="Editar turno" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-zinc-800 dark:hover:text-white">
          <Pencil size={16} aria-hidden="true" />
        </button>
        {!closed && a.status !== 'ATTENDED' && (
          <select
            aria-label="Marcar como no vino o cancelado"
            value=""
            onChange={(e) => e.target.value && setStatus(e.target.value as AppointmentStatus)}
            className="rounded-lg border border-gray-200 bg-white px-1.5 py-1.5 text-xs text-gray-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-gray-300"
          >
            <option value="">Más…</option>
            <option value="NO_SHOW">No vino</option>
            <option value="CANCELLED">Cancelar</option>
          </select>
        )}
        {closed && (
          <button type="button" onClick={() => setStatus('SCHEDULED')} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-zinc-800">
            <X size={13} aria-hidden="true" /> Deshacer
          </button>
        )}
      </div>
    </li>
  )
}
