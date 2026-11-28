import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Camera, PenLine, Printer } from 'lucide-react'
import { api } from '../../lib/axios'
import { apiMessage, canClinical, fullName } from '../../lib/clinic'
import { CONSENT_KIND_LABEL, CONSENT_STATUS_CLASS, CONSENT_STATUS_LABEL } from '../../lib/consents'
import type { ConsentKind, ConsentStatus } from '../../lib/consents'
import { SignaturePad } from '../../components/clinic/SignaturePad'
import type { SignaturePadHandle } from '../../components/clinic/SignaturePad'
import { Field, Modal, card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// CONSENTIMIENTO (/clinica/consentimientos/:id)
// Hoja para imprimir, firma en pantalla o foto del papel firmado, y anulación.
// ==========================================================

type Consent = {
  id: string
  kind: ConsentKind
  title: string
  body: string
  procedure: string | null
  status: ConsentStatus
  signerName: string | null
  signerDni: string | null
  signerRelation: string | null
  signedAt: string | null
  signatureMethod: 'SCREEN' | 'PAPER' | null
  signatureUrl: string | null
  paperUrl: string | null
  createdBy: string
  createdAt: string
  voidedAt: string | null
  voidReason: string | null
  clinic: { name: string; address: string; city: string; province: string; phone: string; logoUrl: string | null }
  patient: { id: string; name: string; client: { id: string; name: string; lastname: string; dni: string | null; phone: string | null; address: string | null } }
  vet: { licenseNumber: string | null; licenseIssuer: string | null; user: { name: string; lastname: string } } | null
}

const when = (iso: string) => new Date(iso).toLocaleString('es-AR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function ConsentPage() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const { id } = useParams()
  const queryClient = useQueryClient()
  const [modal, setModal] = useState<'screen' | 'paper' | null>(null)
  const { data: c, isLoading } = useQuery<Consent>({
    queryKey: ['clinic', clinicId, 'consent', id],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/consents/${id}`)).data,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })

  // Al imprimir solo sale la hoja (ver .print-only-sheet en index.css)
  useEffect(() => {
    document.body.classList.add('print-only-sheet')
    return () => document.body.classList.remove('print-only-sheet')
  }, [])

  if (isLoading) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
  if (!c) return <p className="text-gray-600 dark:text-gray-400">No encontramos el consentimiento.</p>

  const clinical = canClinical(membership.role)
  const voidIt = async () => {
    const reason = window.prompt('Motivo de la anulación:')
    if (!reason?.trim()) return
    try { await api.post(`/clinics/${clinicId}/consents/${c.id}/void`, { reason }); toast.success('Consentimiento anulado'); refresh() } catch (err) { toast.error(apiMessage(err, 'No se pudo anular')) }
  }

  return (
    <div className="space-y-6">
      <Link to={`/clinica/pacientes/${c.patient.id}?tab=consentimientos`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:underline dark:text-gray-300"><ArrowLeft size={16} aria-hidden="true" /> {c.patient.name}</Link>

      <section className={`${card} flex flex-col gap-4 sm:flex-row sm:items-center`}>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-gray-900 dark:text-white">{CONSENT_KIND_LABEL[c.kind]}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${CONSENT_STATUS_CLASS[c.status]}`}>{CONSENT_STATUS_LABEL[c.status]}</span>
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {c.status === 'SIGNED' && c.signedAt ? `Firmó ${c.signerName} el ${when(c.signedAt)} (${c.signatureMethod === 'SCREEN' ? 'en pantalla' : 'en papel'})` : `Armado por ${c.createdBy} el ${when(c.createdAt)}`}
            {c.status === 'VOID' && c.voidReason && ` · Anulado: ${c.voidReason}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.status === 'PENDING' && (
            <>
              <button type="button" onClick={() => setModal('screen')} className={primaryButton}><PenLine size={18} aria-hidden="true" /> Firmar en pantalla</button>
              <button type="button" onClick={() => setModal('paper')} className={secondaryButton}><Camera size={16} aria-hidden="true" /> Subir papel firmado</button>
            </>
          )}
          <button type="button" onClick={() => window.print()} className={secondaryButton}><Printer size={16} aria-hidden="true" /> {c.status === 'PENDING' ? 'Imprimir para firmar' : 'Imprimir / PDF'}</button>
        </div>
      </section>

      {/* Hoja */}
      <article className="print-area record-sheet relative mx-auto max-w-[180mm] bg-white px-6 py-8 text-[13px] leading-relaxed text-gray-900 shadow-xl ring-1 ring-gray-200 sm:px-10">
        {c.status === 'VOID' && <p aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center font-brand text-7xl font-bold text-red-600/15 [transform:rotate(-20deg)]">ANULADO</p>}
        <header className="flex items-center gap-3 border-b-2 border-emerald-600 pb-4">
          {c.clinic.logoUrl && <img src={c.clinic.logoUrl} alt="" className="h-12 w-12 rounded-xl object-cover" />}
          <div>
            <p className="font-brand text-lg font-bold">{c.clinic.name}</p>
            <p className="text-xs text-gray-600">{c.clinic.address}, {c.clinic.city}, {c.clinic.province} · Tel. {c.clinic.phone}</p>
          </div>
        </header>
        <h1 className="mt-5 text-center font-brand text-lg font-bold uppercase tracking-wide">{c.title}</h1>
        <div className="mt-4 whitespace-pre-line">{c.body}</div>

        {c.status === 'SIGNED' && c.signatureMethod === 'PAPER' && c.paperUrl ? (
          <div className="mt-8 break-inside-avoid">
            <p className="text-xs text-gray-600">Firmado en papel por {c.signerName}{c.signerDni ? `, DNI ${c.signerDni}` : ''}{c.signedAt ? ` · cargado el ${when(c.signedAt)}` : ''}. Foto del original:</p>
            <img src={c.paperUrl} alt="Foto del consentimiento firmado en papel" className="mt-2 max-h-[220mm] w-full rounded border border-gray-200 object-contain" />
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-10 break-inside-avoid">
            <div className="text-center">
              <div className="flex h-24 items-end justify-center border-b border-gray-400">
                {c.signatureUrl && <img src={c.signatureUrl} alt={`Firma de ${c.signerName}`} className="max-h-24 object-contain" />}
              </div>
              <p className="mt-1 text-xs">{c.signerName ?? fullName(c.patient.client)}</p>
              <p className="text-xs text-gray-600">DNI {c.signerDni ?? c.patient.client.dni ?? '__________'}{c.signerRelation ? ` · ${c.signerRelation}` : ''}</p>
              {c.signedAt && <p className="text-[11px] text-gray-600">Firmado el {when(c.signedAt)}</p>}
            </div>
            <div className="text-center">
              <div className="h-24 border-b border-gray-400" />
              <p className="mt-1 text-xs">{c.vet ? `${c.vet.user.name} ${c.vet.user.lastname}` : 'Veterinario/a'}</p>
              <p className="text-xs text-gray-600">{c.vet?.licenseNumber ? `Matrícula ${c.vet.licenseNumber}${c.vet.licenseIssuer ? ` · ${c.vet.licenseIssuer}` : ''}` : 'Firma y sello'}</p>
            </div>
          </div>
        )}
        <p className="mt-8 border-t border-gray-200 pt-3 text-center text-[11px] text-gray-500">Documento generado con PetHealth · {c.id}</p>
      </article>

      {clinical && c.status !== 'VOID' && (
        <div className="border-t border-gray-200 pt-4 dark:border-zinc-800">
          {c.status === 'PENDING' ? (
            <button type="button" onClick={async () => {
              if (!window.confirm('¿Borrar este consentimiento sin firmar?')) return
              try { await api.delete(`/clinics/${clinicId}/consents/${c.id}`); toast.success('Borrado'); await refresh(); window.history.back() } catch (err) { toast.error(apiMessage(err, 'No se pudo borrar')) }
            }} className="text-sm font-semibold text-red-700 hover:underline dark:text-red-400">Borrar (sin firmar)</button>
          ) : (
            <button type="button" onClick={voidIt} className="text-sm font-semibold text-red-700 hover:underline dark:text-red-400">Anular consentimiento</button>
          )}
        </div>
      )}

      {modal && <SignModal consent={c} clinicId={clinicId} method={modal} onClose={() => setModal(null)} onSigned={() => { setModal(null); refresh() }} />}
    </div>
  )
}

function SignModal({ consent: c, clinicId, method, onClose, onSigned }: { consent: Consent; clinicId: string; method: 'screen' | 'paper'; onClose: () => void; onSigned: () => void }) {
  const pad = useRef<SignaturePadHandle>(null)
  const [f, setF] = useState({ signerName: fullName(c.patient.client), signerDni: c.patient.client.dni ?? '', signerRelation: 'Titular' })
  const [file, setFile] = useState<File | null>(null)
  const [accepted, setAccepted] = useState(false)
  const [saving, setSaving] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    let blob: Blob | null = file
    if (method === 'screen') {
      if (!accepted) return toast.error('Falta confirmar que leyó el consentimiento')
      blob = (await pad.current?.toBlob()) ?? null
      if (!blob) return toast.error('Falta la firma')
    } else if (!file) return toast.error('Elegí la foto del papel firmado')
    const data = new FormData()
    data.append('method', method === 'screen' ? 'SCREEN' : 'PAPER')
    data.append('signerName', f.signerName)
    data.append('signerDni', f.signerDni)
    data.append('signerRelation', f.signerRelation)
    data.append('file', blob!, method === 'screen' ? 'firma.png' : (file?.name ?? 'papel.jpg'))
    setSaving(true)
    try {
      await api.post(`/clinics/${clinicId}/consents/${c.id}/sign`, data)
      toast.success('Consentimiento firmado')
      onSigned()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar la firma'))
      setSaving(false)
    }
  }

  return (
    <Modal title={method === 'screen' ? 'Firma del responsable' : 'Subir el papel firmado'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Nombre y apellido" className="sm:col-span-2">{(id) => <input id={id} required value={f.signerName} onChange={(e) => setF((s) => ({ ...s, signerName: e.target.value }))} className={inputClass} />}</Field>
          <Field label="DNI">{(id) => <input id={id} inputMode="numeric" value={f.signerDni} onChange={(e) => setF((s) => ({ ...s, signerDni: e.target.value }))} className={inputClass} />}</Field>
          <Field label="Carácter" className="sm:col-span-3">
            {(id) => (
              <select id={id} value={f.signerRelation} onChange={(e) => setF((s) => ({ ...s, signerRelation: e.target.value }))} className={inputClass}>
                <option>Titular</option>
                <option>Autorizado/a por el titular</option>
                <option>Familiar a cargo</option>
              </select>
            )}
          </Field>
        </div>
        {method === 'screen' ? (
          <>
            <label className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-200">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
              Leí el consentimiento “{c.title}”, me explicaron el procedimiento y sus riesgos, y estoy de acuerdo.
            </label>
            <SignaturePad ref={pad} label={`Firma de ${f.signerName}`} />
          </>
        ) : (
          <Field label="Foto del consentimiento firmado" hint="Sacale una foto con el celular, que se lean bien el texto y la firma.">
            {(id) => <input id={id} type="file" accept="image/*" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm text-gray-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-semibold file:text-emerald-800 dark:text-gray-300 dark:file:bg-emerald-900/30 dark:file:text-emerald-200" />}
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button>
          <button type="submit" disabled={saving} className={primaryButton}>{saving ? 'Guardando...' : 'Guardar firma'}</button>
        </div>
      </form>
    </Modal>
  )
}
