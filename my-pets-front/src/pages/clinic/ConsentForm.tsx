import { useMemo, useState } from 'react'
import type React from 'react'
import { Link, Navigate, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft } from 'lucide-react'
import { api } from '../../lib/axios'
import { ageFrom, apiMessage, canClinical, fullName, useClinicVets } from '../../lib/clinic'
import type { PatientDetail } from '../../lib/clinic'
import { CONSENT_KIND_LABEL, DEFAULT_TEMPLATES, PLACEHOLDERS, fillTemplate } from '../../lib/consents'
import type { ConsentKind, ConsentTemplate } from '../../lib/consents'
import { speciesName } from '../../lib/species'
import { Field, card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// CONSENTIMIENTO NUEVO (/clinica/pacientes/:patientId/consentimiento/nuevo)
// Se elige una plantilla (de PetHealth o de la clínica), se completa con los datos
// del paciente y del responsable, y queda listo para firmar.
// ==========================================================

export function ConsentForm() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const { patientId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const { data: patient } = useQuery<PatientDetail>({
    queryKey: ['clinic', clinicId, 'patient', patientId],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/patients/${patientId}`)).data,
  })
  const own = useQuery<(ConsentTemplate & { id: string })[]>({
    queryKey: ['clinic', clinicId, 'consent-templates'],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/consent-templates`)).data,
  })
  const vets = useClinicVets(clinicId)

  const templates = useMemo(() => [
    ...(own.data ?? []).map((t) => ({ ...t, value: `own:${t.id}`, group: 'De la clínica' })),
    ...DEFAULT_TEMPLATES.map((t, i) => ({ ...t, value: `base:${i}`, group: 'PetHealth' })),
  ], [own.data])

  const [choice, setChoice] = useState('base:0')
  const [kind, setKind] = useState<ConsentKind>(DEFAULT_TEMPLATES[0].kind)
  const [title, setTitle] = useState(DEFAULT_TEMPLATES[0].title)
  const [procedure, setProcedure] = useState('')
  const [vetId, setVetId] = useState(membership.role === 'STAFF' ? '' : membership.memberId)
  const [rawBody, setRawBody] = useState(DEFAULT_TEMPLATES[0].body)
  const [saveTemplate, setSaveTemplate] = useState(false)
  const [saving, setSaving] = useState(false)

  // Al elegir una plantilla se carga su texto (con los {datos} sin completar, para poder editarlo)
  const pickTemplate = (value: string) => {
    const t = templates.find((x) => x.value === value)
    if (!t) return
    if (rawBody !== templates.find((x) => x.value === choice)?.body && !window.confirm('Vas a perder los cambios que hiciste al texto. ¿Seguir?')) return
    setChoice(value)
    setKind(t.kind)
    setTitle(t.title)
    setRawBody(t.body)
  }

  if (!canClinical(membership.role)) return <Navigate to={`/clinica/pacientes/${patientId}`} replace />
  if (!patient) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>

  const vet = vets.data?.find((v) => v.id === vetId)
  const vars: Record<string, string | null> = {
    responsable: fullName(patient.client),
    dni: patient.client.dni,
    domicilio: patient.client.address,
    telefono: patient.client.phone,
    mascota: patient.name,
    especie: speciesName(patient.species, patient.sex).toLowerCase(),
    raza: patient.breed,
    sexo: patient.sex?.toLowerCase() ?? null,
    edad: ageFrom(patient.birthDate),
    peso: patient.weightKg ? `${patient.weightKg.toLocaleString('es-AR')} kg` : null,
    microchip: patient.microchip,
    procedimiento: procedure.trim() || null,
    veterinario: vet ? `${vet.user.name} ${vet.user.lastname}` : null,
    matricula: vet?.licenseNumber ?? null,
    clinica: membership.clinic.name,
    fecha: new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }),
  }
  const body = fillTemplate(rawBody, vars)
  const back = `/clinica/pacientes/${patient.id}`

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (rawBody.includes('{procedimiento}') && !procedure.trim()) return toast.error('Escribí el procedimiento')
    // El texto se completa con el equipo: si todavía no cargó, el nombre y la matrícula quedarían en blanco
    if (vetId && !vet) return toast.error('Esperá un segundo: estamos cargando los datos del veterinario')
    setSaving(true)
    try {
      if (saveTemplate) await api.post(`/clinics/${clinicId}/consent-templates`, { kind, title, body: rawBody })
      const { data } = await api.post(`/clinics/${clinicId}/patients/${patient.id}/consents`, { kind, title, body, procedure, vetId })
      await queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })
      navigate(`/clinica/consentimientos/${data.id}`, { replace: true })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo crear el consentimiento'))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-4xl space-y-6">
      <Link to={back} className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:underline dark:text-gray-300"><ArrowLeft size={16} aria-hidden="true" /> {patient.name}</Link>
      <h2 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">Consentimiento informado</h2>

      <section className={`${card} grid gap-4 sm:grid-cols-2`}>
        <Field label="Plantilla" className="sm:col-span-2">
          {(id) => (
            <select id={id} value={choice} onChange={(e) => pickTemplate(e.target.value)} className={inputClass}>
              {['De la clínica', 'PetHealth'].map((g) => {
                const list = templates.filter((t) => t.group === g)
                return list.length ? <optgroup key={g} label={g}>{list.map((t) => <option key={t.value} value={t.value}>{t.title}</option>)}</optgroup> : null
              })}
            </select>
          )}
        </Field>
        <Field label="Tipo">
          {(id) => (
            <select id={id} value={kind} onChange={(e) => setKind(e.target.value as ConsentKind)} className={inputClass}>
              {(Object.keys(CONSENT_KIND_LABEL) as ConsentKind[]).map((k) => <option key={k} value={k}>{CONSENT_KIND_LABEL[k]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Título">{(id) => <input id={id} required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />}</Field>
        <Field label="Procedimiento" hint="Ej: ovariohisterectomía, extracción dental, ecografía con sedación.">
          {(id) => <input id={id} value={procedure} onChange={(e) => setProcedure(e.target.value)} className={inputClass} />}
        </Field>
        <Field label="Veterinario/a responsable">
          {(id) => (
            <select id={id} value={vetId} onChange={(e) => setVetId(e.target.value)} className={inputClass}>
              <option value="">Sin indicar</option>
              {vets.data?.map((v) => <option key={v.id} value={v.id}>{v.user.name} {v.user.lastname}</option>)}
            </select>
          )}
        </Field>
      </section>

      <section className={`${card} space-y-3`} aria-labelledby="consent-text">
        <h3 id="consent-text" className="font-semibold text-gray-900 dark:text-white">Texto</h3>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Lo que está entre llaves se completa solo con los datos de la ficha ({PLACEHOLDERS.slice(0, 5).map((p) => `{${p.key}}`).join(', ')}…). Lo que falta en la ficha queda como una línea para completar a mano.
        </p>
        <label htmlFor="consent-body" className="sr-only">Texto del consentimiento</label>
        <textarea id="consent-body" value={rawBody} onChange={(e) => setRawBody(e.target.value)} rows={16} className={`${inputClass} font-mono text-sm`} />
        <label className="flex items-center gap-2 text-sm text-gray-800 dark:text-gray-200">
          <input type="checkbox" checked={saveTemplate} onChange={(e) => setSaveTemplate(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
          Guardar este texto como plantilla de la clínica (con el título “{title}”)
        </label>
      </section>

      <section className={card} aria-labelledby="consent-preview">
        <h3 id="consent-preview" className="mb-3 font-semibold text-gray-900 dark:text-white">Así queda</h3>
        <p className="whitespace-pre-line rounded-2xl bg-gray-50 p-5 text-sm leading-relaxed text-gray-900 dark:bg-black/20 dark:text-gray-100">{body}</p>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Las plantillas de PetHealth son un punto de partida: revisalas con tu colegio profesional y adaptalas a tu práctica.</p>
      </section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link to={back} className={secondaryButton}>Cancelar</Link>
        <button type="submit" disabled={saving || (!!vetId && vets.isLoading)} className={`${primaryButton} px-8`}>{saving ? 'Guardando...' : 'Crear y pasar a la firma'}</button>
      </div>
    </form>
  )
}
