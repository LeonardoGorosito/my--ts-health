import { useEffect, useMemo, useState } from 'react'
import type React from 'react'
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import { api } from '../../../lib/axios'
import { apiMessage, fullName, useClinicVets } from '../../../lib/clinic'
import { METHOD_LABEL, ars, lineTotal, parseMoney } from '../../../lib/billing'
import type { CatalogProduct, ClinicService, PaymentMethod, SaleItemInput } from '../../../lib/billing'
import { qty } from '../../../lib/stock'
import { Field, card, inputClass, primaryButton, secondaryButton } from '../../../components/clinic/ui'
import type { ClinicOutlet } from '../ClinicShell'

// ==========================================================
// NUEVO COBRO (/clinica/caja/cobros/nuevo?cliente&paciente&consulta&turno&internacion)
// Desde una consulta, un turno o una internación llega precargado (sugerencia del API).
// Lo que no se paga queda como saldo en la cuenta corriente del cliente.
// ==========================================================

type ClientRef = { id: string; name: string; lastname: string; phone: string | null }
type Suggest = { client: ClientRef | null; patient: { id: string; name: string; clientId: string } | null; vetId: string | null; items: SaleItemInput[]; existingSaleId: string | null }
type Line = SaleItemInput & { key: number; priceText: string; discountText: string }
type PayLine = { key: number; method: PaymentMethod; amountText: string }

let seq = 0
const toLine = (i: Omit<SaleItemInput, 'discount'> & { discount?: number }): Line => ({
  ...i, discount: i.discount ?? 0, key: ++seq,
  priceText: i.unitPrice ? String(i.unitPrice).replace('.', ',') : '', discountText: '',
})

export function SaleForm() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const context = {
    clientId: params.get('cliente'), patientId: params.get('paciente'), recordId: params.get('consulta'),
    appointmentId: params.get('turno'), hospitalizationId: params.get('internacion'),
  }
  const hasContext = Object.values(context).some(Boolean)

  const vets = useClinicVets(clinicId)
  const catalog = useQuery<{ services: ClinicService[]; products: CatalogProduct[] }>({
    queryKey: ['clinic', clinicId, 'catalog'],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/catalog`)).data,
  })
  const suggest = useQuery<Suggest>({
    queryKey: ['clinic', clinicId, 'sale-suggest', params.toString()],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/sales/suggest`, { params: Object.fromEntries(Object.entries(context).filter(([, v]) => v)) })).data,
    enabled: hasContext,
  })

  const [client, setClient] = useState<ClientRef | null>(null)
  const [patientId, setPatientId] = useState('')
  const [vetId, setVetId] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [discountText, setDiscountText] = useState('')
  const [payments, setPayments] = useState<PayLine[]>([{ key: ++seq, method: 'CASH', amountText: '' }])
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)

  // Precarga con la sugerencia (una sola vez)
  useEffect(() => {
    if (loaded || !suggest.data) return
    setClient(suggest.data.client)
    setPatientId(suggest.data.patient?.id ?? '')
    setVetId(suggest.data.vetId ?? '')
    setLines(suggest.data.items.map(toLine))
    setLoaded(true)
  }, [suggest.data, loaded])

  // Búsqueda de cliente
  const [q, setQ] = useState('')
  const clientSearch = useQuery<{ clients: ClientRef[] }>({
    queryKey: ['clinic', clinicId, 'search', q.trim()],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/search`, { params: { q: q.trim() } })).data,
    enabled: !client && q.trim().length >= 2,
  })
  const clientDetail = useQuery<{ patients: { id: string; name: string; deceasedAt: string | null }[] }>({
    queryKey: ['clinic', clinicId, 'client', client?.id],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/clients/${client!.id}`)).data,
    enabled: !!client,
  })

  const subtotal = useMemo(() => lines.reduce((s, l) => s + lineTotal(l), 0), [lines])
  const discount = parseMoney(discountText || '0') || 0
  const total = Math.max(0, Math.round((subtotal - discount) * 100) / 100)
  const paid = payments.reduce((s, p) => s + (parseMoney(p.amountText || '0') || 0), 0)
  const balance = Math.round((total - paid) * 100) / 100

  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const addFromCatalog = (value: string) => {
    const [type, id] = value.split(':')
    if (type === 's') {
      const s = catalog.data?.services.find((x) => x.id === id)
      if (s) setLines((ls) => [...ls, toLine({ kind: 'SERVICE', serviceId: s.id, description: s.name, quantity: 1, unitPrice: s.price })])
    } else if (type === 'p') {
      const p = catalog.data?.products.find((x) => x.id === id)
      if (p) setLines((ls) => [...ls, toLine({ kind: 'PRODUCT', productId: p.id, description: `${p.name}${p.presentation ? ` ${p.presentation}` : ''}`, quantity: 1, unitPrice: p.salePrice ?? 0 })])
    } else if (type === 'free') {
      setLines((ls) => [...ls, toLine({ kind: 'OTHER', description: '', quantity: 1, unitPrice: 0 })])
    }
  }

  if (hasContext && suggest.isLoading) return <p className="text-sm text-gray-500 dark:text-gray-400">Preparando el cobro...</p>

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!client) return toast.error('Elegí el cliente')
    if (lines.length === 0) return toast.error('Agregá al menos un ítem')
    if (lines.some((l) => !l.description.trim())) return toast.error('Completá la descripción de cada ítem')
    if (balance < -0.009) return toast.error('Lo pagado supera el total')
    const pays = payments.map((p) => ({ method: p.method, amount: parseMoney(p.amountText || '0') })).filter((p) => p.amount > 0)
    if (balance > 0.009 && !window.confirm(`Quedan ${ars(balance)} sin pagar. Se suman a la cuenta corriente de ${fullName(client)}. ¿Seguir?`)) return
    setSaving(true)
    try {
      const { data } = await api.post(`/clinics/${clinicId}/sales`, {
        clientId: client.id, patientId: patientId || null, vetId: vetId || null,
        recordId: context.recordId, appointmentId: context.appointmentId, hospitalizationId: context.hospitalizationId,
        items: lines.map((l) => ({ kind: l.kind, serviceId: l.serviceId, productId: l.productId, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount })),
        discount, notes, payments: pays,
      })
      if (data.cashClosed) toast.warning('La caja está cerrada: el efectivo no se sumó al arqueo. Abrila desde "Caja del día".')
      toast.success(`Cobro N° ${data.number} registrado`)
      await queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })
      navigate(`/clinica/caja/cobros/${data.id}`, { replace: true })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo registrar el cobro'))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-4xl space-y-6">
      <h2 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">Nuevo cobro</h2>

      {suggest.data?.existingSaleId && (
        <p role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-100">
          Esto ya tiene un cobro registrado. <Link to={`/clinica/caja/cobros/${suggest.data.existingSaleId}`} className="font-semibold underline">Ver el cobro</Link> antes de cobrar de nuevo.
        </p>
      )}

      {/* Cliente y paciente */}
      <section className={`${card} grid gap-4 sm:grid-cols-3`} aria-label="Cliente">
        <div className="sm:col-span-3">
          {client ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 px-4 py-3 dark:bg-black/20">
              <span><span className="block font-semibold text-gray-900 dark:text-white">{fullName(client)}</span>{client.phone && <span className="text-sm text-gray-600 dark:text-gray-400">{client.phone}</span>}</span>
              {!hasContext && <button type="button" onClick={() => { setClient(null); setPatientId('') }} className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Cambiar</button>}
            </div>
          ) : (
            <Field label="Cliente" hint="Buscá por apellido, nombre, teléfono o DNI.">
              {(id) => (
                <div className="relative">
                  <input id={id} autoFocus value={q} onChange={(e) => setQ(e.target.value)} className={inputClass} autoComplete="off" />
                  {!!clientSearch.data?.clients.length && (
                    <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
                      {clientSearch.data.clients.map((c) => (
                        <li key={c.id}><button type="button" onClick={() => setClient(c)} className="w-full px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-zinc-800"><span className="font-semibold text-gray-900 dark:text-white">{fullName(c)}</span> {c.phone && <span className="text-gray-600 dark:text-gray-400">· {c.phone}</span>}</button></li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Field>
          )}
        </div>
        {client && (
          <>
            <Field label="Paciente (opcional)">
              {(id) => (
                <select id={id} value={patientId} onChange={(e) => setPatientId(e.target.value)} className={inputClass}>
                  <option value="">Sin paciente</option>
                  {clientDetail.data?.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
            </Field>
            <Field label="Atendió">
              {(id) => (
                <select id={id} value={vetId} onChange={(e) => setVetId(e.target.value)} className={inputClass}>
                  <option value="">Sin asignar</option>
                  {vets.data?.map((v) => <option key={v.id} value={v.id}>{v.user.name} {v.user.lastname}</option>)}
                </select>
              )}
            </Field>
          </>
        )}
      </section>

      {/* Ítems */}
      <section className={`${card} space-y-4`} aria-labelledby="items-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="items-title" className="font-semibold text-gray-900 dark:text-white">Detalle</h3>
          <label htmlFor="add-item" className="sr-only">Agregar ítem</label>
          <select id="add-item" value="" onChange={(e) => addFromCatalog(e.target.value)} className={`${inputClass} w-auto py-2`}>
            <option value="">+ Agregar ítem…</option>
            {!!catalog.data?.services.length && (
              <optgroup label="Servicios">
                {catalog.data.services.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name} · {ars(s.price)}</option>)}
              </optgroup>
            )}
            {!!catalog.data?.products.length && (
              <optgroup label="Productos">
                {catalog.data.products.map((p) => (
                  <option key={p.id} value={`p:${p.id}`}>{p.name}{p.presentation ? ` ${p.presentation}` : ''}{p.salePrice != null ? ` · ${ars(p.salePrice)}` : ' · sin precio'}{p.stock != null ? ` · stock ${qty(p.stock, p.unit)}` : ''}</option>
                ))}
              </optgroup>
            )}
            <option value="free">Otro (escribir a mano)</option>
          </select>
        </div>

        {lines.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">Agregá servicios o productos desde la lista de precios, o un ítem escrito a mano.</p>
        ) : (
          <ul className="space-y-3">
            {lines.map((l) => (
              <li key={l.key} className="grid gap-2 rounded-2xl border border-gray-200 p-3 dark:border-zinc-800 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_6rem_7rem_auto] sm:items-end">
                <Field label="Descripción">{(id) => <input id={id} required value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} className={inputClass} />}</Field>
                <Field label="Cant.">{(id) => <input id={id} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: Math.max(0, Number(e.target.value.replace(',', '.')) || 0) })} className={inputClass} />}</Field>
                <Field label="Precio">{(id) => <input id={id} inputMode="decimal" value={l.priceText} onChange={(e) => setLine(l.key, { priceText: e.target.value, unitPrice: parseMoney(e.target.value || '0') || 0 })} className={inputClass} placeholder="$ 0" />}</Field>
                <Field label="Desc. $">{(id) => <input id={id} inputMode="decimal" value={l.discountText} onChange={(e) => setLine(l.key, { discountText: e.target.value, discount: parseMoney(e.target.value || '0') || 0 })} className={inputClass} placeholder="0" />}</Field>
                <p className="pb-2.5 text-right font-semibold tabular-nums text-gray-900 dark:text-white">{ars(lineTotal(l))}</p>
                <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Quitar ${l.description || 'ítem'}`} className="mb-1 rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:bg-red-900/20"><Trash2 size={16} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}

        <div className="ml-auto max-w-xs space-y-2 text-sm">
          <div className="flex justify-between"><span className="text-gray-600 dark:text-gray-400">Subtotal</span><span className="tabular-nums">{ars(subtotal)}</span></div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="sale-discount" className="text-gray-600 dark:text-gray-400">Descuento general $</label>
            <input id="sale-discount" inputMode="decimal" value={discountText} onChange={(e) => setDiscountText(e.target.value)} className={`${inputClass} w-28 py-1.5 text-right`} placeholder="0" />
          </div>
          <div className="flex justify-between border-t border-gray-200 pt-2 text-lg font-bold dark:border-zinc-800"><span>Total</span><span className="tabular-nums">{ars(total)}</span></div>
        </div>
      </section>

      {/* Pagos */}
      <section className={`${card} space-y-3`} aria-labelledby="pay-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="pay-title" className="font-semibold text-gray-900 dark:text-white">Pago</h3>
          <button type="button" onClick={() => setPayments((ps) => ps.length === 1 ? [{ ...ps[0], amountText: String(total).replace('.', ',') }] : ps)} className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Paga el total</button>
        </div>
        {payments.map((p) => (
          <div key={p.key} className="flex flex-wrap items-end gap-2">
            <Field label="Medio" className="min-w-[10rem] flex-1">
              {(id) => (
                <select id={id} value={p.method} onChange={(e) => setPayments((ps) => ps.map((x) => (x.key === p.key ? { ...x, method: e.target.value as PaymentMethod } : x)))} className={inputClass}>
                  {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
                </select>
              )}
            </Field>
            <Field label="Importe" className="w-40">
              {(id) => <input id={id} inputMode="decimal" value={p.amountText} onChange={(e) => setPayments((ps) => ps.map((x) => (x.key === p.key ? { ...x, amountText: e.target.value } : x)))} className={inputClass} placeholder="$ 0" />}
            </Field>
            {payments.length > 1 && (
              <button type="button" onClick={() => setPayments((ps) => ps.filter((x) => x.key !== p.key))} aria-label="Quitar pago" className="mb-1 rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:bg-red-900/20"><Trash2 size={16} aria-hidden="true" /></button>
            )}
          </div>
        ))}
        {payments.length < 4 && (
          <button type="button" onClick={() => setPayments((ps) => [...ps, { key: ++seq, method: 'DEBIT', amountText: balance > 0 ? String(balance).replace('.', ',') : '' }])} className="inline-flex items-center gap-1 text-sm font-semibold text-gray-700 hover:underline dark:text-gray-300">
            <Plus size={15} aria-hidden="true" /> Otro medio de pago
          </button>
        )}
        <p className={`text-sm font-semibold ${balance > 0.009 ? 'text-amber-800 dark:text-amber-300' : balance < -0.009 ? 'text-red-700 dark:text-red-400' : 'text-emerald-800 dark:text-emerald-300'}`}>
          {balance > 0.009 ? `Quedan ${ars(balance)} en cuenta corriente` : balance < -0.009 ? `Lo pagado supera el total por ${ars(-balance)}` : 'Pagado completo'}
        </p>
        <Field label="Notas (opcional)">{(id) => <input id={id} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />}</Field>
      </section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={() => navigate(-1)} className={secondaryButton}>Cancelar</button>
        <button type="submit" disabled={saving} className={`${primaryButton} px-8`}>{saving ? 'Guardando...' : `Cobrar ${ars(total)}`}</button>
      </div>
    </form>
  )
}
