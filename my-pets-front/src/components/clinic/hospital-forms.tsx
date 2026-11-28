import { useState } from 'react'
import type React from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '../../lib/axios'
import { apiMessage, timeOf, useClinicVets } from '../../lib/clinic'
import { DISCHARGE_LABEL, ROUTE_LABEL, toLocalInput } from '../../lib/hospital'
import type { DischargeType, HospAdministration, HospOrder } from '../../lib/hospital'
import { Field, Modal, inputClass, primaryButton, secondaryButton } from './ui'

// ==========================================================
// FORMULARIOS DE INTERNACIÓN (modales)
// ==========================================================

const iso = (local: string) => new Date(local).toISOString()

function Actions({ saving, onCancel, label, danger = false }: { saving: boolean; onCancel: () => void; label: string; danger?: boolean }) {
  return (
    <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" onClick={onCancel} className={secondaryButton}>Cancelar</button>
      <button type="submit" disabled={saving} className={danger ? `${primaryButton} bg-red-600 hover:bg-red-700` : primaryButton}>{saving ? 'Guardando...' : label}</button>
    </div>
  )
}

// ---------------------------------------------------------------
// INTERNAR / EDITAR DATOS DE LA INTERNACIÓN
// ---------------------------------------------------------------
export function AdmitModal({ clinicId, patientId, patientName, currentWeight, hosp, onClose, onSaved }: {
  clinicId: string
  patientId: string
  patientName: string
  currentWeight?: number | null
  hosp?: { id: string; admittedAt: string; reason: string; diagnosis: string | null; location: string | null; vetId: string | null; admissionWeightKg: number | null; vitalsEveryHours: number | null } | null
  onClose: () => void
  onSaved: (id: string) => void
}) {
  const vets = useClinicVets(clinicId)
  const [f, setF] = useState({
    admittedAt: toLocalInput(hosp ? new Date(hosp.admittedAt) : new Date()),
    reason: hosp?.reason ?? '',
    diagnosis: hosp?.diagnosis ?? '',
    location: hosp?.location ?? '',
    vetId: hosp?.vetId ?? '',
    admissionWeightKg: (hosp?.admissionWeightKg ?? currentWeight)?.toString() ?? '',
    vitalsEveryHours: hosp ? hosp.vitalsEveryHours?.toString() ?? '' : '6',
  })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const body = { ...f, admittedAt: iso(f.admittedAt), vitalsEveryHours: f.vitalsEveryHours || null, admissionWeightKg: f.admissionWeightKg || null }
    try {
      const { data } = hosp
        ? await api.put(`/clinics/${clinicId}/hospitalizations/${hosp.id}`, body)
        : await api.post(`/clinics/${clinicId}/patients/${patientId}/hospitalizations`, body)
      toast.success(hosp ? 'Datos actualizados' : `${patientName} quedó internado/a`)
      onSaved(data.id)
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar'))
      setSaving(false)
    }
  }

  return (
    <Modal title={hosp ? 'Datos de la internación' : `Internar a ${patientName}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Ingreso">{(id) => <input id={id} type="datetime-local" required value={f.admittedAt} onChange={set('admittedAt')} className={inputClass} />}</Field>
        <Field label="Ubicación (opcional)">{(id) => <input id={id} value={f.location} onChange={set('location')} className={inputClass} placeholder="Ej: Jaula 3" />}</Field>
        <Field label="Motivo" className="sm:col-span-2">{(id) => <input id={id} required value={f.reason} onChange={set('reason')} className={inputClass} placeholder="Ej: gastroenteritis con deshidratación" autoFocus />}</Field>
        <Field label="Diagnóstico (opcional)" className="sm:col-span-2">{(id) => <textarea id={id} rows={2} value={f.diagnosis} onChange={set('diagnosis')} className={inputClass} />}</Field>
        <Field label="Veterinario/a responsable">
          {(id) => (
            <select id={id} value={f.vetId} onChange={set('vetId')} className={inputClass}>
              <option value="">Sin asignar</option>
              {vets.data?.map((v) => <option key={v.id} value={v.id}>{v.user.name} {v.user.lastname}</option>)}
            </select>
          )}
        </Field>
        <Field label="Peso de ingreso (kg)">{(id) => <input id={id} inputMode="decimal" value={f.admissionWeightKg} onChange={set('admissionWeightKg')} className={inputClass} />}</Field>
        <Field label="Controles cada" hint="Para avisar cuándo toca tomar los signos vitales." className="sm:col-span-2">
          {(id) => (
            <select id={id} value={f.vitalsEveryHours} onChange={set('vitalsEveryHours')} className={inputClass}>
              <option value="">A criterio (sin aviso)</option>
              {[1, 2, 4, 6, 8, 12, 24].map((h) => <option key={h} value={h}>{h === 24 ? '24 horas' : `${h} ${h === 1 ? 'hora' : 'horas'}`}</option>)}
            </select>
          )}
        </Field>
        <div className="sm:col-span-2"><Actions saving={saving} onCancel={onClose} label={hosp ? 'Guardar' : 'Internar'} /></div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------
// INDICACIÓN DE LA HOJA DE TRATAMIENTO
// ---------------------------------------------------------------
type Medication = { id: string; name: string; presentation: string; defaultDose: string | null }

export function OrderModal({ clinicId, hospId, order, onClose, onSaved }: {
  clinicId: string
  hospId: string
  order?: HospOrder | null
  onClose: () => void
  onSaved: () => void
}) {
  const meds = useQuery<Medication[]>({
    queryKey: ['clinic', clinicId, 'medications'],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/medications`)).data,
  })
  const [mode, setMode] = useState<'every' | 'times' | 'continuous'>(order ? (order.times ? 'times' : order.frequencyHours ? 'every' : 'continuous') : 'every')
  const [f, setF] = useState({
    drug: order?.drug ?? '',
    presentation: order?.presentation ?? '',
    dose: order?.dose ?? '',
    route: order?.route ?? 'VO',
    frequencyHours: order?.frequencyHours?.toString() ?? '8',
    times: order?.times ?? '08:00,20:00',
    rateMlH: order?.rateMlH?.toString() ?? '',
    startsAt: toLocalInput(order ? new Date(order.startsAt) : new Date()),
    endsAt: order?.endsAt ? toLocalInput(new Date(order.endsAt)) : '',
    instructions: order?.instructions ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }))

  const pickDrug = (value: string) => {
    const med = meds.data?.find((m) => `${m.name}${m.presentation ? ` — ${m.presentation}` : ''}` === value)
    if (med) setF((s) => ({ ...s, drug: med.name, presentation: med.presentation, dose: s.dose || med.defaultDose || '' }))
    else setF((s) => ({ ...s, drug: value }))
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const body = {
      drug: f.drug, presentation: f.presentation, dose: f.dose, route: f.route, instructions: f.instructions,
      frequencyHours: mode === 'every' ? Number(f.frequencyHours) : null,
      times: mode === 'times' ? f.times.replace(/\s/g, '') : null,
      rateMlH: f.rateMlH || null,
      startsAt: iso(f.startsAt),
      endsAt: f.endsAt ? iso(f.endsAt) : null,
    }
    try {
      if (order) await api.put(`/clinics/${clinicId}/hospitalizations/${hospId}/orders/${order.id}`, body)
      else await api.post(`/clinics/${clinicId}/hospitalizations/${hospId}/orders`, body)
      toast.success(order ? 'Indicación actualizada' : 'Indicación agregada')
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar la indicación'))
      setSaving(false)
    }
  }

  return (
    <Modal title={order ? 'Editar indicación' : 'Nueva indicación'} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-6">
        <datalist id="hosp-medications">
          {meds.data?.map((m) => <option key={m.id} value={`${m.name}${m.presentation ? ` — ${m.presentation}` : ''}`} />)}
        </datalist>
        <Field label="Medicamento o fluido" className="sm:col-span-3">{(id) => <input id={id} required list="hosp-medications" value={f.drug} onChange={(e) => pickDrug(e.target.value)} className={inputClass} autoFocus placeholder="Ej: Metoclopramida, Ringer lactato" />}</Field>
        <Field label="Presentación" className="sm:col-span-3">{(id) => <input id={id} value={f.presentation} onChange={set('presentation')} className={inputClass} placeholder="Ej: ampolla 10 mg/2 ml" />}</Field>
        <Field label="Dosis" className="sm:col-span-2">{(id) => <input id={id} value={f.dose} onChange={set('dose')} className={inputClass} placeholder="Ej: 0,5 mg/kg" />}</Field>
        <Field label="Vía" className="sm:col-span-2">
          {(id) => (
            <select id={id} value={f.route} onChange={set('route')} className={inputClass}>
              {Object.entries(ROUTE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
        </Field>
        <Field label="Velocidad (ml/h, fluidos)" className="sm:col-span-2">{(id) => <input id={id} inputMode="decimal" value={f.rateMlH} onChange={set('rateMlH')} className={inputClass} />}</Field>

        <fieldset className="sm:col-span-6">
          <legend className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-200">Cuándo se da</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-800 dark:text-gray-200">
            <label className="flex items-center gap-2"><input type="radio" name="when" checked={mode === 'every'} onChange={() => setMode('every')} /> Cada tantas horas</label>
            <label className="flex items-center gap-2"><input type="radio" name="when" checked={mode === 'times'} onChange={() => setMode('times')} /> En horarios fijos</label>
            <label className="flex items-center gap-2"><input type="radio" name="when" checked={mode === 'continuous'} onChange={() => setMode('continuous')} /> Goteo continuo</label>
          </div>
        </fieldset>
        {mode === 'every' && (
          <Field label="Cada" className="sm:col-span-2">
            {(id) => (
              <select id={id} value={f.frequencyHours} onChange={set('frequencyHours')} className={inputClass}>
                {[1, 2, 4, 6, 8, 12, 24, 48, 72].map((h) => <option key={h} value={h}>{h} {h === 1 ? 'hora' : 'horas'}</option>)}
              </select>
            )}
          </Field>
        )}
        {mode === 'times' && (
          <Field label="Horarios" hint="Separados por coma, ej: 08:00,14:00,20:00" className="sm:col-span-2">{(id) => <input id={id} required value={f.times} onChange={set('times')} className={inputClass} />}</Field>
        )}
        {mode === 'continuous' && (
          <p className="text-sm text-gray-600 dark:text-gray-400 sm:col-span-2">Se muestra como goteo en curso; completá la velocidad en ml/h.</p>
        )}
        <Field label={mode === 'every' ? 'Primera dosis' : 'Desde'} className="sm:col-span-2">{(id) => <input id={id} type="datetime-local" required value={f.startsAt} onChange={set('startsAt')} className={inputClass} />}</Field>
        <Field label="Hasta (opcional)" className="sm:col-span-2">{(id) => <input id={id} type="datetime-local" value={f.endsAt} onChange={set('endsAt')} className={inputClass} />}</Field>
        <Field label="Indicaciones (opcional)" className="sm:col-span-6">{(id) => <input id={id} value={f.instructions} onChange={set('instructions')} className={inputClass} placeholder="Ej: diluir en 5 ml, pasar lento" />}</Field>
        <div className="sm:col-span-6"><Actions saving={saving} onCancel={onClose} label={order ? 'Guardar' : 'Agregar indicación'} /></div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------
// MARCAR UNA DOSIS (dada / omitida / deshacer)
// ---------------------------------------------------------------
export function AdministrationModal({ clinicId, hospId, order, scheduledAt, existing, onClose, onSaved }: {
  clinicId: string
  hospId: string
  order: HospOrder
  scheduledAt: Date
  existing?: HospAdministration | null
  onClose: () => void
  onSaved: () => void
}) {
  const [note, setNote] = useState(existing?.note ?? '')
  const [saving, setSaving] = useState(false)

  const mark = async (status: 'GIVEN' | 'SKIPPED') => {
    if (status === 'SKIPPED' && !note.trim()) return toast.error('Contá por qué no se dio')
    setSaving(true)
    try {
      await api.post(`/clinics/${clinicId}/hospitalizations/${hospId}/administrations`, { orderId: order.id, scheduledAt: scheduledAt.toISOString(), status, note })
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar'))
      setSaving(false)
    }
  }
  const undo = async () => {
    if (!existing) return
    setSaving(true)
    try {
      await api.delete(`/clinics/${clinicId}/hospitalizations/${hospId}/administrations/${existing.id}`)
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo deshacer'))
      setSaving(false)
    }
  }

  return (
    <Modal title={`${order.drug} · ${timeOf(scheduledAt.toISOString())}`} onClose={onClose}>
      <p className="text-sm text-gray-700 dark:text-gray-300">
        {[order.presentation, order.dose, ROUTE_LABEL[order.route] ?? order.route].filter(Boolean).join(' · ')}
        {order.instructions && <span className="block text-gray-600 dark:text-gray-400">{order.instructions}</span>}
      </p>
      {existing && (
        <p className={`mt-3 rounded-xl p-3 text-sm ${existing.status === 'GIVEN' ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100' : 'bg-amber-50 text-amber-950 dark:bg-amber-900/20 dark:text-amber-100'}`}>
          {existing.status === 'GIVEN' ? 'Dada' : 'Omitida'} por {existing.byName} a las {timeOf(existing.doneAt)}{existing.note ? ` · ${existing.note}` : ''}
        </p>
      )}
      <div className="mt-4">
        <Field label="Nota (obligatoria si no se dio)">{(id) => <input id={id} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} placeholder="Ej: vomitó, no hubo vena, se dio con comida" />}</Field>
      </div>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
        {existing && <button type="button" onClick={undo} disabled={saving} className={secondaryButton}>Deshacer marca</button>}
        <button type="button" onClick={() => mark('SKIPPED')} disabled={saving} className={secondaryButton}>No se dio</button>
        <button type="button" onClick={() => mark('GIVEN')} disabled={saving} className={primaryButton}>Dada</button>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------
// CONTROL DE SIGNOS VITALES
// ---------------------------------------------------------------
export function VitalsModal({ clinicId, hospId, onClose, onSaved }: { clinicId: string; hospId: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    takenAt: toLocalInput(new Date()), temperatureC: '', heartRate: '', respiratoryRate: '', mucous: '', capillaryRefill: '',
    painScore: '', appetite: '', urine: '', feces: '', weightKg: '', notes: '',
  })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api.post(`/clinics/${clinicId}/hospitalizations/${hospId}/vitals`, { ...f, takenAt: iso(f.takenAt) })
      toast.success('Control guardado')
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar el control'))
      setSaving(false)
    }
  }

  return (
    <Modal title="Nuevo control" onClose={onClose} wide>
      <form onSubmit={submit} className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Field label="Hora" className="col-span-2">{(id) => <input id={id} type="datetime-local" required value={f.takenAt} onChange={set('takenAt')} className={inputClass} />}</Field>
        <Field label="Temperatura (°C)">{(id) => <input id={id} inputMode="decimal" value={f.temperatureC} onChange={set('temperatureC')} className={inputClass} autoFocus />}</Field>
        <Field label="Peso (kg)">{(id) => <input id={id} inputMode="decimal" value={f.weightKg} onChange={set('weightKg')} className={inputClass} />}</Field>
        <Field label="FC (lpm)">{(id) => <input id={id} inputMode="numeric" value={f.heartRate} onChange={set('heartRate')} className={inputClass} />}</Field>
        <Field label="FR (rpm)">{(id) => <input id={id} inputMode="numeric" value={f.respiratoryRate} onChange={set('respiratoryRate')} className={inputClass} />}</Field>
        <Field label="Mucosas">{(id) => <input id={id} value={f.mucous} onChange={set('mucous')} className={inputClass} placeholder="Rosadas" />}</Field>
        <Field label="TLLC">{(id) => <input id={id} value={f.capillaryRefill} onChange={set('capillaryRefill')} className={inputClass} placeholder="< 2 s" />}</Field>
        <Field label="Dolor (0 a 4)">
          {(id) => (
            <select id={id} value={f.painScore} onChange={set('painScore')} className={inputClass}>
              <option value="">—</option>
              {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          )}
        </Field>
        <Field label="Apetito">{(id) => <input id={id} value={f.appetite} onChange={set('appetite')} className={inputClass} placeholder="Comió / no comió" />}</Field>
        <Field label="Orina">{(id) => <input id={id} value={f.urine} onChange={set('urine')} className={inputClass} />}</Field>
        <Field label="Materia fecal">{(id) => <input id={id} value={f.feces} onChange={set('feces')} className={inputClass} />}</Field>
        <Field label="Observaciones" className="col-span-2 sm:col-span-4">{(id) => <textarea id={id} rows={2} value={f.notes} onChange={set('notes')} className={inputClass} />}</Field>
        <div className="col-span-2 sm:col-span-4"><Actions saving={saving} onCancel={onClose} label="Guardar control" /></div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------
// ALTA
// ---------------------------------------------------------------
export function DischargeModal({ clinicId, hospId, patientName, onClose, onSaved }: { clinicId: string; hospId: string; patientName: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ type: 'MEDICAL' as DischargeType, at: toLocalInput(new Date()), summary: '' })
  const [saving, setSaving] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (f.type === 'DECEASED' && !window.confirm(`¿Registrar el fallecimiento de ${patientName}? El paciente queda marcado como fallecido.`)) return
    setSaving(true)
    try {
      await api.post(`/clinics/${clinicId}/hospitalizations/${hospId}/discharge`, { ...f, at: iso(f.at) })
      toast.success('Alta registrada')
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo registrar el alta'))
      setSaving(false)
    }
  }

  return (
    <Modal title={`Alta de ${patientName}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo de alta">
          {(id) => (
            <select id={id} value={f.type} onChange={(e) => setF((s) => ({ ...s, type: e.target.value as DischargeType }))} className={inputClass}>
              {(Object.keys(DISCHARGE_LABEL) as DischargeType[]).map((t) => <option key={t} value={t}>{DISCHARGE_LABEL[t]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Fecha y hora">{(id) => <input id={id} type="datetime-local" required value={f.at} onChange={(e) => setF((s) => ({ ...s, at: e.target.value }))} className={inputClass} />}</Field>
        <Field label="Epicrisis" hint="Resumen de la internación, evolución y las indicaciones para casa." className="sm:col-span-2">
          {(id) => <textarea id={id} required rows={6} value={f.summary} onChange={(e) => setF((s) => ({ ...s, summary: e.target.value }))} className={inputClass} />}
        </Field>
        <div className="sm:col-span-2"><Actions saving={saving} onCancel={onClose} label="Dar el alta" danger={f.type === 'DECEASED'} /></div>
      </form>
    </Modal>
  )
}
