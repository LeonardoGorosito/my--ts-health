import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FileSignature, Plus } from 'lucide-react'
import { api } from '../../lib/axios'
import { CONSENT_KIND_LABEL, CONSENT_STATUS_CLASS, CONSENT_STATUS_LABEL } from '../../lib/consents'
import type { ConsentKind, ConsentStatus } from '../../lib/consents'
import { card, primaryButton } from './ui'

// Pestaña "Consentimientos" de la ficha del paciente en la clínica
type Row = { id: string; kind: ConsentKind; title: string; procedure: string | null; status: ConsentStatus; signedAt: string | null; signerName: string | null; createdAt: string; createdBy: string }

export function ConsentsTab({ clinicId, patientId, clinical }: { clinicId: string; patientId: string; clinical: boolean }) {
  const { data, isLoading } = useQuery<Row[]>({
    queryKey: ['clinic', clinicId, 'consents', patientId],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/patients/${patientId}/consents`)).data,
  })
  const newLink = `/clinica/pacientes/${patientId}/consentimiento/nuevo`

  if (isLoading) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
  if (!data?.length) {
    return (
      <div className={`${card} text-center`}>
        <FileSignature size={28} aria-hidden="true" className="mx-auto text-emerald-600 dark:text-emerald-400" />
        <p className="mt-2 font-semibold text-gray-900 dark:text-white">Sin consentimientos</p>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Armalo desde una plantilla (cirugía, anestesia, eutanasia, internación) y que el responsable lo firme en pantalla o en papel.</p>
        {clinical && <Link to={newLink} className={`${primaryButton} mt-4`}><Plus size={18} aria-hidden="true" /> Nuevo consentimiento</Link>}
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {clinical && <div className="flex justify-end"><Link to={newLink} className={primaryButton}><Plus size={18} aria-hidden="true" /> Nuevo consentimiento</Link></div>}
      <ul className="divide-y divide-gray-100 overflow-hidden rounded-3xl border border-gray-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {data.map((c) => (
          <li key={c.id}>
            <Link to={`/clinica/consentimientos/${c.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50 dark:hover:bg-zinc-800/60">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold text-gray-900 dark:text-white">{c.title}{c.procedure ? ` · ${c.procedure}` : ''}</span>
                <span className="block text-gray-600 dark:text-gray-400">
                  {CONSENT_KIND_LABEL[c.kind]} · {c.status === 'SIGNED' && c.signedAt ? `firmó ${c.signerName} el ${new Date(c.signedAt).toLocaleDateString('es-AR')}` : `armado el ${new Date(c.createdAt).toLocaleDateString('es-AR')} por ${c.createdBy}`}
                </span>
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${CONSENT_STATUS_CLASS[c.status]}`}>{CONSENT_STATUS_LABEL[c.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
