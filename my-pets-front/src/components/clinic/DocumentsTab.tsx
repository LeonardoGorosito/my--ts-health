import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileSignature, Pill } from 'lucide-react'
import { api } from '../../lib/axios'
import { DOC_KIND_LABEL, apiMessage } from '../../lib/clinic'
import type { DocumentSummary, Membership } from '../../lib/clinic'
import { formatDay } from '../../lib/dates'
import { card, primaryButton, secondaryButton } from './ui'

// Pestaña "Recetas y certificados" de la ficha del paciente en la clínica
export function DocumentsTab({ membership, patientId, clinical }: { membership: Membership; patientId: string; clinical: boolean }) {
  const clinicId = membership.clinic.id
  const queryClient = useQueryClient()
  const key = ['clinic', clinicId, 'documents', patientId]
  const { data, isLoading } = useQuery<DocumentSummary[]>({
    queryKey: key,
    queryFn: async () => (await api.get(`/clinics/${clinicId}/patients/${patientId}/documents`)).data,
  })
  const approved = membership.licenseStatus === 'APPROVED'

  const voidDoc = async (d: DocumentSummary) => {
    if (!window.confirm(`¿Anular ${DOC_KIND_LABEL[d.kind].toLowerCase()} N° ${d.number}? Va a figurar como anulado al verificarlo${d.sharedWithOwner && d.kind === 'PRESCRIPTION' ? ' y se quitan los tratamientos que se habían sumado a la app del dueño' : ''}.`)) return
    try {
      await api.post(`/clinics/${clinicId}/documents/${d.id}/void`)
      toast.success('Documento anulado')
      queryClient.invalidateQueries({ queryKey: key })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo anular'))
    }
  }

  return (
    <section className={card} aria-label="Recetas y certificados">
      {clinical && (
        <div className="mb-5">
          <div className="flex flex-wrap gap-2">
            <Link to={`/clinica/pacientes/${patientId}/receta/nueva`} aria-disabled={!approved} className={`${primaryButton} ${approved ? '' : 'pointer-events-none opacity-50'}`}>
              <Pill size={18} aria-hidden="true" /> Nueva receta
            </Link>
            <Link to={`/clinica/pacientes/${patientId}/certificado/nuevo`} aria-disabled={!approved} className={`${secondaryButton} ${approved ? '' : 'pointer-events-none opacity-50'}`}>
              <FileSignature size={18} aria-hidden="true" /> Nuevo certificado
            </Link>
          </div>
          {!approved && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Vas a poder firmar recetas y certificados cuando tu matrícula esté aprobada.</p>}
        </div>
      )}
      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
      ) : !data?.length ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">Todavía no hay recetas ni certificados.</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-zinc-800">
          {data.map((d) => (
            <li key={d.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${d.voidedAt ? 'opacity-60' : ''}`}>
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-gray-900 dark:text-white">
                  {DOC_KIND_LABEL[d.kind]} N° {d.number}
                  {d.voidedAt && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-900/30 dark:text-red-200">Anulado</span>}
                  {d.sharedWithOwner && !d.voidedAt && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-900/30 dark:text-sky-200">Compartido con la familia</span>}
                </p>
                <p className="truncate text-gray-600 dark:text-gray-400">
                  {formatDay(d.date)} · {d.authorName}
                  {d.content.items ? ` · ${d.content.items.map((i) => i.drug).join(', ')}` : d.content.title ? ` · ${d.content.title}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <a href={`/documento/${d.verifyCode}`} target="_blank" rel="noopener" className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Ver / imprimir</a>
                {clinical && !d.voidedAt && <button type="button" onClick={() => voidDoc(d)} className="text-sm font-semibold text-red-700 hover:underline dark:text-red-400">Anular</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
