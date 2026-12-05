import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { HeartHandshake } from 'lucide-react'
import { api } from '../lib/axios'
import { apiMessage } from '../lib/clinic'
import { KIND_LABEL, SHELTER_STATUS_LABEL, adoptUrl } from '../lib/shelter'
import type { Shelter, ShelterStatus } from '../lib/shelter'

type Row = Shelter & { createdAt: string; docUrl: string | null; owner: { name: string; lastname: string; email: string } | null; _count: { animals: number } }

// Verificación manual de refugios (solo ADMIN). Aprobar = plan Refugio gratis + página pública.
export function AdminShelters() {
  const [status, setStatus] = useState<ShelterStatus>('PENDING')
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery<Row[]>({
    queryKey: ['admin', 'shelters', status],
    queryFn: async () => (await api.get('/admin/shelters', { params: { status } })).data,
  })

  const review = async (row: Row, next: 'APPROVED' | 'REJECTED') => {
    let note: string | undefined
    if (next === 'REJECTED') {
      const answer = window.prompt('Motivo (lo va a ver el refugio):')
      if (!answer?.trim()) return
      note = answer.trim()
    }
    try {
      await api.put(`/admin/shelters/${row.id}`, { status: next, note })
      toast.success(next === 'APPROVED' ? 'Refugio verificado' : 'Refugio rechazado')
      queryClient.invalidateQueries({ queryKey: ['admin', 'shelters'] })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar'))
    }
  }

  return (
    <section aria-labelledby="shelters-title" className="rounded-3xl border border-gray-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="shelters-title" className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
          <HeartHandshake size={20} aria-hidden="true" className="text-emerald-600" /> Refugios
        </h2>
        <div role="group" aria-label="Estado" className="inline-flex rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
          {(['PENDING', 'APPROVED', 'REJECTED'] as ShelterStatus[]).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${status === s ? 'bg-white text-emerald-800 shadow-sm dark:bg-zinc-900 dark:text-emerald-300' : 'text-gray-600 dark:text-gray-400'}`}>
              {s === 'PENDING' ? 'Pendientes' : s === 'APPROVED' ? 'Verificados' : 'Rechazados'}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? <p className="mt-4 text-sm text-gray-500">Cargando...</p> : !data?.length ? (
        <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">No hay refugios en “{SHELTER_STATUS_LABEL[status]}”.</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {data.map((r) => (
            <li key={r.id} className="flex flex-col gap-4 rounded-2xl border border-gray-200 p-4 sm:flex-row dark:border-zinc-800">
              {r.docUrl
                ? <a href={r.docUrl} target="_blank" rel="noreferrer" className="flex-shrink-0"><img src={r.docUrl} alt={`Respaldo de ${r.name}`} className="h-32 w-44 rounded-xl object-cover ring-1 ring-gray-200 dark:ring-zinc-700" /></a>
                : <div className="flex h-32 w-44 flex-shrink-0 items-center justify-center rounded-xl bg-gray-100 text-xs text-gray-500 dark:bg-zinc-800">Sin foto</div>}
              <div className="min-w-0 flex-1 text-sm">
                <p className="text-base font-semibold text-gray-900 dark:text-white">{r.name} <span className="font-normal text-gray-600 dark:text-gray-400">· {KIND_LABEL[r.kind]}</span></p>
                <p className="text-gray-700 dark:text-gray-300">{r.city}, {r.province} · {r.phone}{r.email ? ` · ${r.email}` : ''}{r.instagram ? ` · ${r.instagram}` : ''}</p>
                {r.taxId && <p className="text-gray-700 dark:text-gray-300">CUIT/personería: {r.taxId}</p>}
                {r.owner && <p className="text-gray-600 dark:text-gray-400">Administra: {r.owner.name} {r.owner.lastname} ({r.owner.email})</p>}
                <p className="text-gray-600 dark:text-gray-400">{r._count.animals} animales · alta {new Date(r.createdAt).toLocaleDateString('es-AR')}</p>
                {r.description && <p className="mt-1 line-clamp-3 text-gray-700 dark:text-gray-300">{r.description}</p>}
                {r.reviewNote && <p className="mt-1 text-red-700 dark:text-red-400">Motivo: {r.reviewNote}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.status !== 'APPROVED' && <button type="button" onClick={() => review(r, 'APPROVED')} className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">Verificar</button>}
                  {r.status !== 'REJECTED' && <button type="button" onClick={() => review(r, 'REJECTED')} className="rounded-xl px-4 py-2 font-semibold text-red-700 ring-1 ring-red-300 hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950">Rechazar</button>}
                  {r.status === 'APPROVED' && <a href={adoptUrl(r.slug)} target="_blank" rel="noreferrer" className="px-2 py-2 font-semibold text-emerald-700 underline dark:text-emerald-400">Ver página</a>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
