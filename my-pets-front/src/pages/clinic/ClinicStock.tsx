import { useMemo, useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, ArrowLeft, PackagePlus, Pencil, Plus } from 'lucide-react'
import { api } from '../../lib/axios'
import { apiMessage, canClinical } from '../../lib/clinic'
import { formatDay } from '../../lib/dates'
import { KIND_LABEL, MOVEMENT_LABEL, daysToExpiry, qty } from '../../lib/stock'
import type { ProductKind, StockLot, StockMovement, StockProduct } from '../../lib/stock'
import { LotModal, MovementModal, ProductModal } from '../../components/clinic/stock-forms'
import { card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// STOCK (/clinica/stock y /clinica/stock/:id)
// Productos con su total, alertas de stock bajo y vencimientos, ingresos por lote y movimientos.
// ==========================================================

const expiryClass = (iso: string | null) => {
  if (!iso) return 'text-gray-600 dark:text-gray-400'
  const d = daysToExpiry(iso)
  return d < 0 ? 'font-semibold text-red-700 dark:text-red-400' : d <= 60 ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-gray-700 dark:text-gray-300'
}

// ---------------------------------------------------------------
// LISTADO
// ---------------------------------------------------------------
export function ClinicStock() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const navigate = useNavigate()
  const [filter, setFilter] = useState('')
  const [kind, setKind] = useState<ProductKind | ''>('')
  const [creating, setCreating] = useState(false)
  const { data, isLoading } = useQuery<StockProduct[]>({
    queryKey: ['clinic', clinicId, 'stock'],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/stock`)).data,
  })

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return (data ?? []).filter((p) => (!kind || p.kind === kind) && (!q || `${p.name} ${p.presentation}`.toLowerCase().includes(q)))
  }, [data, filter, kind])
  const alerts = (data ?? []).filter((p) => p.low || p.expired || p.expiringSoon)

  return (
    <div className="space-y-5">
      {alerts.length > 0 && (
        <section aria-labelledby="stock-alerts" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-100">
          <h2 id="stock-alerts" className="flex items-center gap-2 font-semibold"><AlertTriangle size={18} aria-hidden="true" /> Para revisar</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {alerts.map((p) => (
              <li key={p.id}>
                <Link to={`/clinica/stock/${p.id}`} className="font-semibold underline">{p.name}{p.presentation ? ` ${p.presentation}` : ''}</Link>
                {': '}
                {[
                  p.low && `quedan ${qty(p.total, p.unit)} (mínimo ${p.minStock})`,
                  p.expired && 'tiene unidades vencidas',
                  p.expiringSoon && !p.expired && p.nextExpiry && `vence el ${formatDay(p.nextExpiry)}`,
                ].filter(Boolean).join(' · ')}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="stock-filter" className="sr-only">Buscar producto</label>
        <input id="stock-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar producto" className={`${inputClass} flex-1`} />
        <label htmlFor="stock-kind" className="sr-only">Tipo</label>
        <select id="stock-kind" value={kind} onChange={(e) => setKind(e.target.value as ProductKind | '')} className={`${inputClass} sm:w-48`}>
          <option value="">Todos los tipos</option>
          {(Object.keys(KIND_LABEL) as ProductKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <button type="button" onClick={() => setCreating(true)} className={primaryButton}><Plus size={18} aria-hidden="true" /> Producto</button>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
      ) : rows.length === 0 ? (
        <div className={`${card} text-center`}>
          <p className="text-gray-700 dark:text-gray-300">{data?.length ? 'Ningún producto coincide con el filtro.' : 'Todavía no cargaste productos en el stock.'}</p>
          {!data?.length && <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Empezá por las vacunas: al aplicarlas desde la ficha del paciente se descuentan solas.</p>}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-gray-200 text-xs text-gray-600 dark:border-zinc-800 dark:text-gray-400">
              <tr>
                <th scope="col" className="px-5 py-3 font-semibold">Producto</th>
                <th scope="col" className="px-5 py-3 font-semibold">Tipo</th>
                <th scope="col" className="px-5 py-3 text-right font-semibold">Stock</th>
                <th scope="col" className="px-5 py-3 font-semibold">Próximo vencimiento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
              {rows.map((p) => (
                <tr key={p.id} onClick={() => navigate(`/clinica/stock/${p.id}`)} className="cursor-pointer hover:bg-gray-50 dark:hover:bg-zinc-800/60">
                  <td className="px-5 py-3">
                    <Link to={`/clinica/stock/${p.id}`} className="font-medium text-gray-900 hover:underline dark:text-white" onClick={(e) => e.stopPropagation()}>{p.name}</Link>
                    {p.presentation && <span className="block text-xs text-gray-600 dark:text-gray-400">{p.presentation}</span>}
                  </td>
                  <td className="px-5 py-3 text-gray-700 dark:text-gray-300">{KIND_LABEL[p.kind]}</td>
                  <td className={`px-5 py-3 text-right tabular-nums ${p.low ? 'font-semibold text-red-700 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>{qty(p.total, p.unit)}</td>
                  <td className={`px-5 py-3 tabular-nums ${expiryClass(p.nextExpiry)}`}>{p.nextExpiry ? formatDay(p.nextExpiry) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && <ProductModal clinicId={clinicId} onClose={() => setCreating(false)} onSaved={(id) => navigate(`/clinica/stock/${id}?ingreso=1`)} />}
    </div>
  )
}

// ---------------------------------------------------------------
// DETALLE DE UN PRODUCTO
// ---------------------------------------------------------------
type ProductDetail = Omit<StockProduct, 'total' | 'nextExpiry' | 'low' | 'expiringSoon' | 'expired'> & { movements: StockMovement[] }

export function StockProductPage() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const startWithLot = new URLSearchParams(window.location.search).get('ingreso') === '1'
  const [modal, setModal] = useState<'lot' | 'out' | 'edit' | null>(startWithLot ? 'lot' : null)
  const { data: p, isLoading } = useQuery<ProductDetail>({
    queryKey: ['clinic', clinicId, 'stock-product', id],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/stock/products/${id}`)).data,
  })
  const refresh = () => { setModal(null); queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] }) }

  if (isLoading) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
  if (!p) return <p className="text-gray-600 dark:text-gray-400">No encontramos el producto. <Link to="/clinica/stock" className="font-semibold underline">Volver</Link></p>

  const total = p.lots.reduce((s, l) => s + l.quantity, 0)
  const lotsWithStock = p.lots.filter((l) => l.quantity > 0)
  const remove = async () => {
    if (!window.confirm(`¿Quitar ${p.name} del stock? Sigue en el listado para recetar y se conserva su historial.`)) return
    try {
      await api.delete(`/clinics/${clinicId}/stock/products/${p.id}`)
      queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })
      navigate('/clinica/stock', { replace: true })
    } catch (err) { toast.error(apiMessage(err, 'No se pudo quitar')) }
  }

  return (
    <div className="space-y-6">
      <Link to="/clinica/stock" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:underline dark:text-gray-300"><ArrowLeft size={16} aria-hidden="true" /> Stock</Link>

      <section className={`${card} flex flex-col gap-4 sm:flex-row sm:items-start`}>
        <div className="min-w-0 flex-1">
          <h2 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">{p.name}</h2>
          <p className="text-gray-700 dark:text-gray-300">{[p.presentation, KIND_LABEL[p.kind], p.defaultDose && `dosis habitual ${p.defaultDose}`].filter(Boolean).join(' · ')}</p>
          <p className="mt-3 font-brand text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{qty(total, p.unit)}</p>
          <p className={`text-sm ${p.minStock !== null && total <= p.minStock ? 'font-semibold text-red-700 dark:text-red-400' : 'text-gray-600 dark:text-gray-400'}`}>
            {p.minStock !== null ? `Mínimo: ${qty(p.minStock, p.unit)}` : 'Sin stock mínimo'}
          </p>
        </div>
        <div className="flex flex-shrink-0 flex-wrap gap-2 sm:flex-col sm:items-end">
          <button type="button" onClick={() => setModal('lot')} className={primaryButton}><PackagePlus size={18} aria-hidden="true" /> Ingreso</button>
          <button type="button" onClick={() => setModal('out')} disabled={!p.lots.length} className={secondaryButton}>Registrar salida</button>
          <button type="button" onClick={() => setModal('edit')} className={secondaryButton}><Pencil size={15} aria-hidden="true" /> Editar</button>
        </div>
      </section>

      <section className={card} aria-labelledby="lots-title">
        <h3 id="lots-title" className="mb-3 font-semibold text-gray-900 dark:text-white">Lotes</h3>
        {lotsWithStock.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">No hay unidades en stock. Registrá un ingreso.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-gray-600 dark:text-gray-400">
              <tr><th scope="col" className="pb-2 font-semibold">Lote</th><th scope="col" className="pb-2 font-semibold">Vence</th><th scope="col" className="pb-2 text-right font-semibold">Quedan</th><th scope="col" className="hidden pb-2 font-semibold sm:table-cell">Ingreso</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
              {lotsWithStock.map((l: StockLot) => (
                <tr key={l.id}>
                  <td className="py-2 font-medium text-gray-900 dark:text-white">{l.lot || 'Sin lote'}</td>
                  <td className={`py-2 tabular-nums ${expiryClass(l.expiresAt)}`}>
                    {l.expiresAt ? formatDay(l.expiresAt) : '—'}
                    {l.expiresAt && daysToExpiry(l.expiresAt) < 0 && ' (vencido)'}
                  </td>
                  <td className="py-2 text-right tabular-nums text-gray-900 dark:text-white">{qty(l.quantity, p.unit)}</td>
                  <td className="hidden py-2 text-gray-600 dark:text-gray-400 sm:table-cell">{new Date(l.receivedAt).toLocaleDateString('es-AR')}{l.supplier ? ` · ${l.supplier}` : ''}{l.unitCost != null ? ` · $${l.unitCost.toLocaleString('es-AR')} c/u` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={card} aria-labelledby="moves-title">
        <h3 id="moves-title" className="mb-3 font-semibold text-gray-900 dark:text-white">Movimientos</h3>
        {p.movements.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">Sin movimientos todavía.</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm dark:divide-zinc-800">
            {p.movements.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 dark:text-white">{MOVEMENT_LABEL[m.type]}{m.lot?.lot ? <span className="font-normal text-gray-600 dark:text-gray-400"> · lote {m.lot.lot}</span> : null}</p>
                  <p className="text-gray-600 dark:text-gray-400">{new Date(m.at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })} · {m.byName}{m.reason ? ` · ${m.reason}` : ''}</p>
                </div>
                <span className={`flex-shrink-0 font-semibold tabular-nums ${m.quantity > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-900 dark:text-white'}`}>
                  {m.quantity > 0 ? '+' : '−'}{qty(Math.abs(m.quantity), p.unit)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canClinical(membership.role) && (
        <div className="border-t border-gray-200 pt-4 dark:border-zinc-800">
          <button type="button" onClick={remove} className="text-sm font-semibold text-red-700 hover:underline dark:text-red-400">Quitar del stock</button>
        </div>
      )}

      {modal === 'lot' && <LotModal clinicId={clinicId} product={p} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal === 'out' && <MovementModal clinicId={clinicId} product={p} lots={p.lots} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal === 'edit' && <ProductModal clinicId={clinicId} product={p} onClose={() => setModal(null)} onSaved={refresh} />}
    </div>
  )
}
