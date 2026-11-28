import { useMemo, useState } from 'react'
import type React from 'react'
import { Link, Navigate, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { api } from '../../lib/axios'
import { apiMessage, canClinical } from '../../lib/clinic'
import type { DocumentKind, PatientDetail, PrescriptionItem } from '../../lib/clinic'
import { formatDay, todayInput } from '../../lib/dates'
import { FREQUENCY_OPTIONS } from '../../lib/treatments'
import { speciesName } from '../../lib/species'
import { Field, card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// RECETA O CERTIFICADO NUEVO
// /clinica/pacientes/:patientId/receta/nueva
// /clinica/pacientes/:patientId/certificado/nuevo
// Al firmar se abre el documento (/documento/:code) para imprimirlo o guardarlo en PDF.
// ==========================================================

type Medication = { id: string; name: string; presentation: string; defaultDose: string | null }
type CertKind = Exclude<DocumentKind, 'PRESCRIPTION'>

const emptyItem = (): PrescriptionItem => ({ drug: '', presentation: '', dose: '', frequencyHours: 24, durationDays: 7, instructions: '' })

export function ClinicDocumentForm({ kind }: { kind: 'PRESCRIPTION' | 'CERTIFICATE' }) {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const { patientId } = useParams()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const { data: patient } = useQuery<PatientDetail>({
    queryKey: ['clinic', clinicId, 'patient', patientId],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/patients/${patientId}`)).data,
  })
  const meds = useQuery<Medication[]>({
    queryKey: ['clinic', clinicId, 'medications'],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/medications`)).data,
    enabled: kind === 'PRESCRIPTION',
  })

  const [date, setDate] = useState(todayInput())
  const [share, setShare] = useState(true)
  const [items, setItems] = useState<PrescriptionItem[]>([emptyItem()])
  const [notes, setNotes] = useState('')
  const [certKind, setCertKind] = useState<CertKind>('CERT_VACCINATION')
  const [cert, setCert] = useState<{ title: string; body: string; destination: string } | null>(null)
  const [vaccineIds, setVaccineIds] = useState<Set<string> | null>(null)
  const [saving, setSaving] = useState(false)

  const vaccines = useMemo(() => patient?.preventives.filter((p) => p.kind === 'VACCINE') ?? [], [patient])

  if (!canClinical(membership.role)) return <Navigate to={`/clinica/pacientes/${patientId}`} replace />
  if (!patient) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>

  const back = `/clinica/pacientes/${patient.id}`
  if (membership.licenseStatus !== 'APPROVED') {
    return (
      <div className={`${card} mx-auto max-w-xl text-center`}>
        <p className="font-semibold text-gray-900 dark:text-white">Tu matrícula todavía no está aprobada</p>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Vas a poder firmar recetas y certificados apenas la revisemos.</p>
        <Link to={back} className={`${secondaryButton} mt-4`}>Volver</Link>
      </div>
    )
  }

  // Plantillas de certificado: se arman la primera vez con los datos del paciente
  const petLine = `${patient.name}, ${speciesName(patient.species, patient.sex).toLowerCase()}${patient.breed ? ` ${patient.breed}` : ''}${patient.sex ? `, ${patient.sex.toLowerCase()}` : ''}${patient.microchip ? `, microchip ${patient.microchip}` : ''}`
  const owner = `${patient.client.name} ${patient.client.lastname}`
  const lastRecord = patient.records[0]
  const templates: Record<CertKind, { title: string; body: string }> = {
    CERT_VACCINATION: {
      title: 'Certificado de vacunación',
      body: `Certifico que ${petLine}, cuyo responsable es ${owner}, recibió las vacunas que se detallan a continuación.`,
    },
    CERT_HEALTH: {
      title: 'Certificado de salud',
      body: `Certifico que examiné a ${petLine}, cuyo responsable es ${owner}, y que al momento del examen clínico se encuentra en buen estado de salud, sin signos de enfermedad infectocontagiosa ni parasitaria${lastRecord?.weightKg ? `. Peso: ${lastRecord.weightKg.toLocaleString('es-AR')} kg` : ''}${lastRecord?.temperatureC ? `. Temperatura: ${lastRecord.temperatureC.toLocaleString('es-AR')} °C` : ''}. Se encuentra apto para viajar.`,
    },
    CERT_OTHER: { title: 'Certificado', body: `Certifico que ${petLine}, cuyo responsable es ${owner}, ` },
  }
  const currentCert = cert ?? { ...templates[certKind], destination: '' }
  const selectedVaccines = vaccineIds ?? new Set(vaccines.filter((v) => new Date(v.dateApplied).getTime() > Date.now() - 400 * 86_400_000).map((v) => v.id))

  const setItem = (i: number, patch: Partial<PrescriptionItem>) => setItems((list) => list.map((it, j) => (j === i ? { ...it, ...patch } : it)))
  const pickMedication = (i: number, value: string) => {
    const med = meds.data?.find((m) => `${m.name}${m.presentation ? ` — ${m.presentation}` : ''}` === value)
    if (med) setItem(i, { drug: med.name, presentation: med.presentation, dose: items[i].dose || med.defaultDose || '' })
    else setItem(i, { drug: value })
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const body = kind === 'PRESCRIPTION'
      ? { kind: 'PRESCRIPTION', date, shareWithOwner: share, content: { items: items.filter((it) => it.drug.trim()), notes } }
      : {
          kind: certKind, date, shareWithOwner: share,
          content: {
            ...currentCert,
            vaccines: certKind === 'CERT_VACCINATION'
              ? vaccines.filter((v) => selectedVaccines.has(v.id)).map((v) => ({ name: v.name, lot: v.lot, dateApplied: v.dateApplied, nextDueDate: v.nextDueDate }))
              : [],
          },
        }
    // Abrimos la pestaña antes del await para que el navegador no la bloquee
    const tab = window.open('', '_blank')
    try {
      const { data } = await api.post(`/clinics/${clinicId}/patients/${patient.id}/documents`, body)
      await queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })
      toast.success(kind === 'PRESCRIPTION' ? `Receta N° ${data.number} firmada` : `Certificado N° ${data.number} firmado`)
      if (tab) tab.location.href = `/documento/${data.verifyCode}`
      else window.location.assign(`/documento/${data.verifyCode}`)
      navigate(`${back}?tab=documentos`)
    } catch (err) {
      tab?.close()
      toast.error(apiMessage(err, 'No se pudo firmar el documento'))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link to={back} className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:underline dark:text-gray-300">
          <ArrowLeft size={16} aria-hidden="true" /> {patient.name}
        </Link>
        <h2 className="mt-2 font-brand text-2xl font-bold text-gray-900 dark:text-white">{kind === 'PRESCRIPTION' ? 'Nueva receta' : 'Nuevo certificado'}</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">Paciente {patient.name} · {owner} · firma {membership.licenseNumber}</p>
      </div>

      <section className={`${card} grid gap-4 sm:grid-cols-[12rem_1fr]`} aria-label="Datos del documento">
        <Field label="Fecha">{(id) => <input id={id} type="date" required max={todayInput()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />}</Field>
        {kind === 'CERTIFICATE' && (
          <Field label="Tipo de certificado">
            {(id) => (
              <select id={id} value={certKind} onChange={(e) => { setCertKind(e.target.value as CertKind); setCert(null) }} className={inputClass}>
                <option value="CERT_VACCINATION">Vacunación</option>
                <option value="CERT_HEALTH">Salud / apto para viajar</option>
                <option value="CERT_OTHER">Libre</option>
              </select>
            )}
          </Field>
        )}
      </section>

      {kind === 'PRESCRIPTION' ? (
        <section className={`${card} space-y-5`} aria-labelledby="rp-title">
          <h3 id="rp-title" className="font-semibold text-gray-900 dark:text-white">Medicamentos</h3>
          <datalist id="clinic-medications">
            {meds.data?.map((m) => <option key={m.id} value={`${m.name}${m.presentation ? ` — ${m.presentation}` : ''}`} />)}
          </datalist>
          {items.map((it, i) => (
            <fieldset key={i} className="grid gap-3 rounded-2xl border border-gray-200 p-4 dark:border-zinc-800 sm:grid-cols-6">
              <legend className="px-1 text-sm font-semibold text-gray-700 dark:text-gray-300">Medicamento {i + 1}</legend>
              <Field label="Nombre" className="sm:col-span-3">{(id) => <input id={id} required list="clinic-medications" value={it.drug} onChange={(e) => pickMedication(i, e.target.value)} className={inputClass} placeholder="Ej: Amoxicilina" />}</Field>
              <Field label="Presentación" className="sm:col-span-3">{(id) => <input id={id} value={it.presentation} onChange={(e) => setItem(i, { presentation: e.target.value })} className={inputClass} placeholder="Ej: comprimidos 250 mg" />}</Field>
              <Field label="Dosis" className="sm:col-span-2">{(id) => <input id={id} value={it.dose} onChange={(e) => setItem(i, { dose: e.target.value })} className={inputClass} placeholder="Ej: 1/2 comprimido" />}</Field>
              <Field label="Frecuencia" className="sm:col-span-2">
                {(id) => (
                  <select id={id} value={it.frequencyHours} onChange={(e) => setItem(i, { frequencyHours: Number(e.target.value) })} className={inputClass}>
                    {FREQUENCY_OPTIONS.map((o) => <option key={o.hours} value={o.hours}>{o.label}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Duración (días)" hint="Vacío = continuo" className="sm:col-span-2">
                {(id) => <input id={id} inputMode="numeric" value={it.durationDays ?? ''} onChange={(e) => setItem(i, { durationDays: e.target.value ? Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) : null })} className={inputClass} />}
              </Field>
              <Field label="Indicaciones (opcional)" className="sm:col-span-6">{(id) => <input id={id} value={it.instructions} onChange={(e) => setItem(i, { instructions: e.target.value })} className={inputClass} placeholder="Ej: con comida" />}</Field>
              {items.length > 1 && (
                <div className="sm:col-span-6">
                  <button type="button" onClick={() => setItems((l) => l.filter((_, j) => j !== i))} className="inline-flex items-center gap-1 text-sm font-semibold text-red-700 hover:underline dark:text-red-400"><Trash2 size={15} aria-hidden="true" /> Quitar</button>
                </div>
              )}
            </fieldset>
          ))}
          {items.length < 15 && (
            <button type="button" onClick={() => setItems((l) => [...l, emptyItem()])} className={secondaryButton}><Plus size={16} aria-hidden="true" /> Agregar medicamento</button>
          )}
          <Field label="Indicaciones generales (opcional)">{(id) => <textarea id={id} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />}</Field>
        </section>
      ) : (
        <section className={`${card} space-y-4`} aria-labelledby="cert-title">
          <h3 id="cert-title" className="font-semibold text-gray-900 dark:text-white">Texto del certificado</h3>
          <Field label="Título">{(id) => <input id={id} required value={currentCert.title} onChange={(e) => setCert({ ...currentCert, title: e.target.value })} className={inputClass} />}</Field>
          <Field label="Texto" hint="Lo armamos con los datos del paciente: revisalo y completalo.">{(id) => <textarea id={id} required rows={6} value={currentCert.body} onChange={(e) => setCert({ ...currentCert, body: e.target.value })} className={inputClass} />}</Field>
          {certKind === 'CERT_HEALTH' && (
            <Field label="Destino (opcional)">{(id) => <input id={id} value={currentCert.destination} onChange={(e) => setCert({ ...currentCert, destination: e.target.value })} className={inputClass} placeholder="Ej: Montevideo, Uruguay (vuelo del 20/12)" />}</Field>
          )}
          {certKind === 'CERT_VACCINATION' && (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-200">Vacunas a incluir</legend>
              {vaccines.length === 0 ? (
                <p className="text-sm text-gray-600 dark:text-gray-400">No hay vacunas cargadas en la clínica para este paciente. Registralas en la ficha antes de emitir el certificado.</p>
              ) : (
                <ul className="space-y-1.5">
                  {vaccines.map((v) => (
                    <li key={v.id}>
                      <label className="flex items-center gap-3 text-sm text-gray-800 dark:text-gray-200">
                        <input type="checkbox" className="h-4 w-4" checked={selectedVaccines.has(v.id)} onChange={() => { const n = new Set(selectedVaccines); if (n.has(v.id)) n.delete(v.id); else n.add(v.id); setVaccineIds(n) }} />
                        <span><strong>{v.name}</strong> · {formatDay(v.dateApplied)}{v.lot ? ` · lote ${v.lot}` : ''}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          )}
        </section>
      )}

      {patient.petId && (
        <label className={`${card} flex cursor-pointer items-start gap-3 text-sm`}>
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={share} onChange={(e) => setShare(e.target.checked)} />
          <span>
            <strong className="text-gray-900 dark:text-white">Compartir con {patient.client.name} en su app</strong>
            <span className="block text-gray-600 dark:text-gray-400">
              {kind === 'PRESCRIPTION'
                ? 'Le aparece la receta para descargarla y cada medicamento se suma a los tratamientos de su mascota, con aviso cuando termina.'
                : 'Le aparece el certificado para descargarlo desde la app.'}
            </span>
          </span>
        </label>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link to={back} className={secondaryButton}>Cancelar</Link>
        <button type="submit" disabled={saving} className={`${primaryButton} px-8`}>{saving ? 'Firmando...' : 'Firmar y abrir'}</button>
      </div>
    </form>
  )
}
