import { useState } from 'react'
import type React from 'react'
import { Navigate, useOutletContext } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { api } from '../../../lib/axios'
import { apiMessage, canManage } from '../../../lib/clinic'
import { ars, parseMoney } from '../../../lib/billing'
import type { CatalogProduct, ClinicService } from '../../../lib/billing'
import { KIND_LABEL } from '../../../lib/stock'
import type { ProductKind } from '../../../lib/stock'
import { Field, Modal, card, inputClass, primaryButton, secondaryButton } from '../../../components/clinic/ui'
import type { ClinicOutlet } from '../ClinicShell'

// ==========================================================
// PRECIOS (/clinica/caja/precios) — solo quien administra la clínica
// Servicios (consulta, cirugías, internación…) y precio de venta de los productos.
// ==========================================================

const SUGGESTED = [
  { name: 'Consulta', category: 'Consultas' },
  { name: 'Control', category: 'Consultas' },
  { name: 'Urgencia', category: 'Consultas' },
  { name: 'Vacunación', category: 'Prevención' },
  { name: 'Desparasitación', category: 'Prevención' },
  { name: 'Internación', category: 'Internación' },
  { name: 'Cirugía', category: 'Cirugías' },
]

export function Prices() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<ClinicService | { name: string; category: string } | null>(null)
  const catalog = useQuery<{ services: ClinicService[]; products: CatalogProduct[] }>({
    queryKey: ['clinic', clinicId, 'catalog'],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/catalog`)).data,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })

  if (!canManage(membership.role)) return <Navigate to="/clinica/caja" replace />
  const services = catalog.data?.services ?? []
  const missing = SUGGESTED.filter((s) => !services.some((x) => x.name.toLowerCase() === s.name.toLowerCase()))

  const removeService = async (s: ClinicService) => {
    if (!window.confirm(`¿Quitar "${s.name}" de la lista de precios?`)) return
    try { await api.delete(`/clinics/${clinicId}/services/${s.id}`); refresh() } catch (err) { toast.error(apiMessage(err, 'No se pudo quitar')) }
  }
  const savePrice = async (p: CatalogProduct, value: string) => {
    const n = value.trim() ? parseMoney(value) : null
    if (n !== null && (Number.isNaN(n) || n < 0)) return toast.error('Precio inválido')
    if (n === p.salePrice) return
    try { await api.put(`/clinics/${clinicId}/products/${p.id}/price`, { salePrice: n }); toast.success('Precio guardado'); refresh() } catch (err) { toast.error(apiMessage(err, 'No se pudo guardar')) }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className={card} aria-labelledby="services-title">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="services-title" className="font-semibold text-gray-900 dark:text-white">Servicios</h2>
          <button type="button" onClick={() => setEditing({ name: '', category: '' })} className={primaryButton}><Plus size={16} aria-hidden="true" /> Servicio</button>
        </div>
        <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
          Si un servicio se llama “Consulta”, “Control”, “Urgencia”, “Cirugía” o “Internación”, se propone solo al cobrar una consulta, un turno o una internación.
        </p>
        {services.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">Todavía no cargaste servicios.</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-zinc-800">
            {services.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0"><span className="font-semibold text-gray-900 dark:text-white">{s.name}</span>{s.category && <span className="block text-gray-600 dark:text-gray-400">{s.category}</span>}</span>
                <span className="flex items-center gap-1">
                  <span className="mr-2 font-semibold tabular-nums">{ars(s.price)}</span>
                  <button type="button" onClick={() => setEditing(s)} aria-label={`Editar ${s.name}`} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-zinc-800"><Pencil size={15} aria-hidden="true" /></button>
                  <button type="button" onClick={() => removeService(s)} aria-label={`Quitar ${s.name}`} className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:bg-red-900/20"><Trash2 size={15} aria-hidden="true" /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {missing.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-400">Sugeridos:</span>
            {missing.map((s) => (
              <button key={s.name} type="button" onClick={() => setEditing(s)} className="rounded-full px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-50 dark:text-emerald-300 dark:ring-emerald-900 dark:hover:bg-emerald-900/20">+ {s.name}</button>
            ))}
          </div>
        )}
      </section>

      <section className={card} aria-labelledby="products-title">
        <h2 id="products-title" className="font-semibold text-gray-900 dark:text-white">Productos</h2>
        <p className="mb-3 mt-1 text-sm text-gray-600 dark:text-gray-400">Precio de venta de lo que tenés en stock. Escribilo y salí del campo para guardarlo.</p>
        {!catalog.data?.products.length ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">Cargá productos en Stock para ponerles precio.</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-zinc-800">
            {catalog.data.products.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0"><span className="font-semibold text-gray-900 dark:text-white">{p.name}</span><span className="block truncate text-gray-600 dark:text-gray-400">{[p.presentation, KIND_LABEL[p.kind as ProductKind]].filter(Boolean).join(' · ')}</span></span>
                <label className="sr-only" htmlFor={`price-${p.id}`}>Precio de {p.name}</label>
                <input
                  id={`price-${p.id}`}
                  inputMode="decimal"
                  defaultValue={p.salePrice != null ? String(p.salePrice).replace('.', ',') : ''}
                  onBlur={(e) => savePrice(p, e.target.value)}
                  placeholder="$ —"
                  className={`${inputClass} w-32 py-1.5 text-right`}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing && <ServiceModal clinicId={clinicId} service={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh() }} />}
    </div>
  )
}

function ServiceModal({ clinicId, service, onClose, onSaved }: { clinicId: string; service: Partial<ClinicService> & { name: string; category: string }; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: service.name, category: service.category, price: service.price != null ? String(service.price).replace('.', ',') : '' })
  const [saving, setSaving] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const price = parseMoney(f.price)
    if (Number.isNaN(price) || price < 0) return toast.error('Precio inválido')
    setSaving(true)
    try {
      if (service.id) await api.put(`/clinics/${clinicId}/services/${service.id}`, { ...f, price })
      else await api.post(`/clinics/${clinicId}/services`, { ...f, price })
      toast.success('Precio guardado')
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar'))
      setSaving(false)
    }
  }
  return (
    <Modal title={service.id ? 'Editar servicio' : 'Nuevo servicio'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" className="sm:col-span-2">{(id) => <input id={id} required value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} className={inputClass} autoFocus={!f.name} />}</Field>
        <Field label="Categoría (opcional)">{(id) => <input id={id} value={f.category} onChange={(e) => setF((s) => ({ ...s, category: e.target.value }))} className={inputClass} placeholder="Ej: Cirugías" />}</Field>
        <Field label="Precio">{(id) => <input id={id} required inputMode="decimal" value={f.price} onChange={(e) => setF((s) => ({ ...s, price: e.target.value }))} className={inputClass} placeholder="$ 0" autoFocus={!!f.name} />}</Field>
        <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button><button type="submit" disabled={saving} className={primaryButton}>Guardar</button></div>
      </form>
    </Modal>
  )
}
