import { useState } from 'react'
import type React from 'react'
import { toast } from 'sonner'
import { api } from '../../lib/axios'
import { apiMessage } from '../../lib/clinic'
import { formatDay, todayInput } from '../../lib/dates'
import { KIND_LABEL, UNITS, qty } from '../../lib/stock'
import type { ProductKind, StockLot, StockProduct } from '../../lib/stock'
import { Field, Modal, inputClass, primaryButton, secondaryButton } from './ui'

// ==========================================================
// FORMULARIOS DE STOCK: producto, ingreso de lote y movimiento
// ==========================================================

function Actions({ saving, onCancel, label }: { saving: boolean; onCancel: () => void; label: string }) {
  return (
    <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" onClick={onCancel} className={secondaryButton}>Cancelar</button>
      <button type="submit" disabled={saving} className={primaryButton}>{saving ? 'Guardando...' : label}</button>
    </div>
  )
}

// ---------------------------------------------------------------
// PRODUCTO
// ---------------------------------------------------------------
export function ProductModal({ clinicId, product, onClose, onSaved }: {
  clinicId: string
  product?: Pick<StockProduct, 'id' | 'name' | 'presentation' | 'kind' | 'unit' | 'minStock' | 'defaultDose'> | null
  onClose: () => void
  onSaved: (id: string) => void
}) {
  const [f, setF] = useState({
    name: product?.name ?? '',
    presentation: product?.presentation ?? '',
    kind: (product?.kind ?? 'MEDICATION') as ProductKind,
    unit: product?.unit ?? 'unidad',
    minStock: product?.minStock?.toString() ?? '',
    defaultDose: product?.defaultDose ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const body = { ...f, minStock: f.minStock || null }
    try {
      const { data } = product
        ? await api.put(`/clinics/${clinicId}/stock/products/${product.id}`, body).then((r) => ({ data: { id: product.id, ...r.data } }))
        : await api.post(`/clinics/${clinicId}/stock/products`, body)
      toast.success(product ? 'Producto actualizado' : 'Producto agregado al stock')
      onSaved(data.id)
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar el producto'))
      setSaving(false)
    }
  }

  return (
    <Modal title={product ? 'Editar producto' : 'Nuevo producto'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" className="sm:col-span-2">{(id) => <input id={id} required value={f.name} onChange={set('name')} className={inputClass} autoFocus placeholder="Ej: Séxtuple canina, Amoxicilina" />}</Field>
        <Field label="Presentación" className="sm:col-span-2">{(id) => <input id={id} value={f.presentation} onChange={set('presentation')} className={inputClass} placeholder="Ej: frasco 1 dosis, comprimidos 500 mg" />}</Field>
        <Field label="Tipo">
          {(id) => (
            <select id={id} value={f.kind} onChange={(e) => setF((s) => ({ ...s, kind: e.target.value as ProductKind, unit: e.target.value === 'VACCINE' && s.unit === 'unidad' ? 'dosis' : s.unit }))} className={inputClass}>
              {(Object.keys(KIND_LABEL) as ProductKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Unidad">
          {(id) => (
            <select id={id} value={f.unit} onChange={set('unit')} className={inputClass}>
              {[...new Set([f.unit, ...UNITS])].map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          )}
        </Field>
        <Field label="Stock mínimo (opcional)" hint="Te avisamos cuando quede esto o menos.">{(id) => <input id={id} inputMode="decimal" value={f.minStock} onChange={set('minStock')} className={inputClass} />}</Field>
        <Field label="Dosis habitual (opcional)" hint="Para autocompletar recetas.">{(id) => <input id={id} value={f.defaultDose} onChange={set('defaultDose')} className={inputClass} />}</Field>
        <div className="sm:col-span-2"><Actions saving={saving} onCancel={onClose} label={product ? 'Guardar' : 'Agregar'} /></div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------
// INGRESO DE UN LOTE (compra)
// ---------------------------------------------------------------
export function LotModal({ clinicId, product, onClose, onSaved }: { clinicId: string; product: Pick<StockProduct, 'id' | 'name' | 'unit'>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ lot: '', expiresAt: '', quantity: '', unitCost: '', supplier: '' })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api.post(`/clinics/${clinicId}/stock/products/${product.id}/lots`, { ...f, expiresAt: f.expiresAt || null, unitCost: f.unitCost || null })
      toast.success('Ingreso registrado')
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo registrar el ingreso'))
      setSaving(false)
    }
  }

  return (
    <Modal title={`Ingreso de ${product.name}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={`Cantidad (${product.unit})`}>{(id) => <input id={id} required inputMode="decimal" value={f.quantity} onChange={set('quantity')} className={inputClass} autoFocus />}</Field>
        <Field label="Lote">{(id) => <input id={id} value={f.lot} onChange={set('lot')} className={inputClass} placeholder="Ej: A1234" />}</Field>
        <Field label="Vencimiento">{(id) => <input id={id} type="date" min={todayInput()} value={f.expiresAt} onChange={set('expiresAt')} className={inputClass} />}</Field>
        <Field label="Costo por unidad (opcional)">{(id) => <input id={id} inputMode="decimal" value={f.unitCost} onChange={set('unitCost')} className={inputClass} placeholder="$" />}</Field>
        <Field label="Proveedor (opcional)" className="sm:col-span-2">{(id) => <input id={id} value={f.supplier} onChange={set('supplier')} className={inputClass} />}</Field>
        <div className="sm:col-span-2"><Actions saving={saving} onCancel={onClose} label="Registrar ingreso" /></div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------
// USO / MERMA / VENCIDO / AJUSTE
// ---------------------------------------------------------------
const OUT_TYPES = [
  { type: 'USE', label: 'Uso', hint: 'Se usó en la clínica (cirugía, internación, consulta)' },
  { type: 'WASTE', label: 'Merma', hint: 'Se rompió, se perdió o se contaminó' },
  { type: 'EXPIRED', label: 'Vencido', hint: 'Se descarta por vencimiento' },
  { type: 'ADJUST', label: 'Ajuste', hint: 'Corrección al contar el inventario (puede sumar o restar)' },
] as const

export function MovementModal({ clinicId, product, lots, onClose, onSaved }: {
  clinicId: string
  product: Pick<StockProduct, 'id' | 'name' | 'unit'>
  lots: StockLot[]
  onClose: () => void
  onSaved: () => void
}) {
  const [type, setType] = useState<(typeof OUT_TYPES)[number]['type']>('USE')
  const [f, setF] = useState({ quantity: '', lotId: '', reason: '', direction: '-' })
  const [saving, setSaving] = useState(false)
  const available = lots.filter((l) => l.quantity > 0)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = Number(f.quantity.replace(',', '.'))
    if (!n || n <= 0) return toast.error('Ingresá una cantidad mayor a 0')
    setSaving(true)
    try {
      await api.post(`/clinics/${clinicId}/stock/products/${product.id}/movements`, {
        type,
        quantity: type === 'ADJUST' && f.direction === '+' ? n : type === 'ADJUST' ? -n : n,
        lotId: f.lotId || null,
        reason: f.reason,
      })
      toast.success('Movimiento registrado')
      onSaved()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo registrar'))
      setSaving(false)
    }
  }

  return (
    <Modal title={`Registrar salida de ${product.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-200">Tipo</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {OUT_TYPES.map((t) => (
              <label key={t.type} className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm ${type === t.type ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-900/20' : 'border-gray-200 dark:border-zinc-700'}`}>
                <input type="radio" name="mtype" checked={type === t.type} onChange={() => setType(t.type)} className="mt-0.5" />
                <span><span className="block font-semibold text-gray-900 dark:text-white">{t.label}</span><span className="text-gray-600 dark:text-gray-400">{t.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          {type === 'ADJUST' && (
            <Field label="El ajuste">
              {(id) => (
                <select id={id} value={f.direction} onChange={(e) => setF((s) => ({ ...s, direction: e.target.value }))} className={inputClass}>
                  <option value="-">Resta (había menos)</option>
                  <option value="+">Suma (había más)</option>
                </select>
              )}
            </Field>
          )}
          <Field label={`Cantidad (${product.unit})`}>{(id) => <input id={id} required inputMode="decimal" value={f.quantity} onChange={(e) => setF((s) => ({ ...s, quantity: e.target.value }))} className={inputClass} autoFocus />}</Field>
          <Field label="Lote" hint="Si no elegís, sale del que vence antes.">
            {(id) => (
              <select id={id} value={f.lotId} onChange={(e) => setF((s) => ({ ...s, lotId: e.target.value }))} className={inputClass}>
                <option value="">Automático</option>
                {(type === 'ADJUST' ? lots : available).map((l) => (
                  <option key={l.id} value={l.id}>{l.lot || 'Sin lote'}{l.expiresAt ? ` · vence ${formatDay(l.expiresAt)}` : ''} · {qty(l.quantity, product.unit)}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Motivo (opcional)" className="sm:col-span-2">{(id) => <input id={id} value={f.reason} onChange={(e) => setF((s) => ({ ...s, reason: e.target.value }))} className={inputClass} placeholder="Ej: cirugía de Chicho, conteo mensual" />}</Field>
        </div>
        <Actions saving={saving} onCancel={onClose} label="Registrar" />
      </form>
    </Modal>
  )
}
