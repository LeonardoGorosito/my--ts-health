import { useState } from 'react'
import type React from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Receipt } from 'lucide-react'
import { api } from '../../../lib/axios'
import { apiMessage, canManage, dayRange, fullName, localDay, waLink } from '../../../lib/clinic'
import { METHOD_LABEL, STATUS_CLASS, STATUS_LABEL, ars, parseMoney, receiptUrl } from '../../../lib/billing'
import type { PaymentMethod, Sale } from '../../../lib/billing'
import { Field, Modal, card, inputClass, primaryButton, secondaryButton } from '../../../components/clinic/ui'
import type { ClinicOutlet } from '../ClinicShell'

// ==========================================================
// COBROS: lista (/clinica/caja/cobros) y detalle (/clinica/caja/cobros/:id)
// ==========================================================

type SaleRow = Pick<Sale, 'id' | 'number' | 'date' | 'total' | 'paid' | 'status' | 'client'> & { items: { description: string }[] }

export function SalesList() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const [view, setView] = useState<'day' | 'pending'>('day')
  const [day, setDay] = useState(localDay(new Date()))
  const range = dayRange(new Date(`${day}T12:00:00`))
  const { data, isLoading } = useQuery<SaleRow[]>({
    queryKey: ['clinic', clinicId, 'sales', view, day],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/sales`, { params: view === 'pending' ? { status: 'PENDING' } : range })).data,
  })
  const sum = (data ?? []).filter((s) => s.status !== 'VOID').reduce((acc, s) => acc + (view === 'pending' ? s.total - s.paid : s.total), 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Ver" className="inline-flex rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
          {([['day', 'Por día'], ['pending', 'Con saldo']] as const).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${view === v ? 'bg-white text-emerald-800 shadow-sm dark:bg-zinc-900 dark:text-emerald-300' : 'text-gray-600 dark:text-gray-400'}`}>{label}</button>
          ))}
        </div>
        {view === 'day' && (
          <>
            <label htmlFor="sales-day" className="sr-only">Día</label>
            <input id="sales-day" type="date" value={day} onChange={(e) => setDay(e.target.value || localDay(new Date()))} className={`${inputClass} w-auto py-2`} />
          </>
        )}
        <p className="text-sm text-gray-700 dark:text-gray-300">{view === 'pending' ? 'Saldo total a cobrar:' : 'Total del día:'} <strong className="tabular-nums">{ars(sum)}</strong></p>
        <Link to="/clinica/caja/cobros/nuevo" className={`${primaryButton} ml-auto`}><Receipt size={18} aria-hidden="true" /> Nuevo cobro</Link>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
      ) : !data?.length ? (
        <p className={`${card} text-center text-gray-600 dark:text-gray-400`}>{view === 'pending' ? 'No hay cobros con saldo pendiente.' : 'No hay cobros este día.'}</p>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-3xl border border-gray-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {data.map((s) => (
            <li key={s.id}>
              <Link to={`/clinica/caja/cobros/${s.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50 dark:hover:bg-zinc-800/60">
                <span className="w-16 flex-shrink-0 text-sm tabular-nums text-gray-600 dark:text-gray-400">N° {s.number}</span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-semibold text-gray-900 dark:text-white">{fullName(s.client)}</span>
                  <span className="block truncate text-gray-600 dark:text-gray-400">{new Date(s.date).toLocaleDateString('es-AR')} · {s.items.map((i) => i.description).join(', ')}</span>
                </span>
                <span className={`hidden rounded-full px-2 py-0.5 text-xs font-semibold sm:inline ${STATUS_CLASS[s.status]}`}>{STATUS_LABEL[s.status]}</span>
                <span className="w-28 flex-shrink-0 text-right text-sm">
                  <span className="block font-semibold tabular-nums text-gray-900 dark:text-white">{ars(s.total)}</span>
                  {s.status === 'PENDING' && <span className="block tabular-nums text-amber-800 dark:text-amber-300">debe {ars(s.total - s.paid)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function SaleDetail() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const { id } = useParams()
  const queryClient = useQueryClient()
  const [paying, setPaying] = useState(false)
  const { data: s, isLoading } = useQuery<Sale>({
    queryKey: ['clinic', clinicId, 'sale', id],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/sales/${id}`)).data,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })

  if (isLoading) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
  if (!s) return <p className="text-gray-600 dark:text-gray-400">No encontramos el cobro. <Link to="/clinica/caja/cobros" className="font-semibold underline">Volver</Link></p>

  const balance = Math.round((s.total - s.paid) * 100) / 100
  const wa = waLink(s.client.phone, `Hola ${s.client.name}, te mandamos el recibo de ${membership.clinic.name}: ${receiptUrl(s.receiptCode)}`)

  const voidSale = async () => {
    const reason = window.prompt('Motivo de la anulación (vuelve el stock y se anulan los pagos):')
    if (!reason?.trim()) return
    try { await api.post(`/clinics/${clinicId}/sales/${s.id}/void`, { reason }); toast.success('Cobro anulado'); refresh() } catch (err) { toast.error(apiMessage(err, 'No se pudo anular')) }
  }

  return (
    <div className="space-y-6">
      <Link to="/clinica/caja/cobros" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:underline dark:text-gray-300"><ArrowLeft size={16} aria-hidden="true" /> Cobros</Link>

      <section className={`${card} flex flex-col gap-4 sm:flex-row sm:items-start`}>
        <div className="min-w-0 flex-1">
          <h2 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">
            Cobro N° {s.number}
            <span className={`ml-3 align-middle rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLASS[s.status]}`}>{STATUS_LABEL[s.status]}</span>
          </h2>
          <p className="text-gray-700 dark:text-gray-300">
            <Link to={`/clinica/clientes/${s.client.id}`} className="font-semibold hover:underline">{fullName(s.client)}</Link>
            {s.patient && <> · <Link to={`/clinica/pacientes/${s.patient.id}`} className="hover:underline">{s.patient.name}</Link></>}
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-400">{new Date(s.date).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })} · {s.createdBy}</p>
          {s.voidedAt && <p className="mt-2 text-sm font-semibold text-red-700 dark:text-red-400">Anulado el {new Date(s.voidedAt).toLocaleDateString('es-AR')}: {s.voidReason}</p>}
        </div>
        <div className="flex flex-shrink-0 flex-wrap gap-2 sm:flex-col sm:items-end">
          {s.status === 'PENDING' && <button type="button" onClick={() => setPaying(true)} className={primaryButton}>Registrar pago</button>}
          <a href={`/recibo/${s.receiptCode}`} target="_blank" rel="noopener" className={secondaryButton}>Recibo</a>
          {wa && s.status !== 'VOID' && <a href={wa} target="_blank" rel="noopener noreferrer" className={secondaryButton}>Mandar por WhatsApp</a>}
        </div>
      </section>

      <section className={card} aria-labelledby="sale-items">
        <h3 id="sale-items" className="mb-3 font-semibold text-gray-900 dark:text-white">Detalle</h3>
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-gray-600 dark:text-gray-400"><tr><th scope="col" className="pb-2 font-semibold">Descripción</th><th scope="col" className="pb-2 text-right font-semibold">Cant.</th><th scope="col" className="pb-2 text-right font-semibold">Precio</th><th scope="col" className="pb-2 text-right font-semibold">Total</th></tr></thead>
          <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
            {s.items.map((i) => (
              <tr key={i.id}>
                <td className="py-2 text-gray-900 dark:text-white">{i.description}{i.discount > 0 && <span className="block text-xs text-gray-600 dark:text-gray-400">Descuento {ars(i.discount)}</span>}</td>
                <td className="py-2 text-right tabular-nums">{i.quantity.toLocaleString('es-AR')}</td>
                <td className="py-2 text-right tabular-nums">{ars(i.unitPrice)}</td>
                <td className="py-2 text-right font-semibold tabular-nums">{ars(i.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
          {s.discount > 0 && <div className="flex justify-between"><dt className="text-gray-600 dark:text-gray-400">Descuento</dt><dd className="tabular-nums">− {ars(s.discount)}</dd></div>}
          <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd className="tabular-nums">{ars(s.total)}</dd></div>
          <div className="flex justify-between"><dt className="text-gray-600 dark:text-gray-400">Pagado</dt><dd className="tabular-nums">{ars(s.paid)}</dd></div>
          {balance > 0 && s.status !== 'VOID' && <div className="flex justify-between font-semibold text-amber-800 dark:text-amber-300"><dt>Saldo</dt><dd className="tabular-nums">{ars(balance)}</dd></div>}
        </dl>
        {s.notes && <p className="mt-3 text-sm text-gray-700 dark:text-gray-300">Notas: {s.notes}</p>}
      </section>

      <section className={card} aria-labelledby="sale-pays">
        <h3 id="sale-pays" className="mb-3 font-semibold text-gray-900 dark:text-white">Pagos</h3>
        {!s.payments?.length ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">Sin pagos todavía.</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm dark:divide-zinc-800">
            {s.payments.map((p) => (
              <li key={p.id} className={`flex justify-between gap-3 py-2 ${p.voidedAt ? 'line-through opacity-60' : ''}`}>
                <span>{new Date(p.at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })} · {METHOD_LABEL[p.method]} · {p.byName}{p.note ? ` · ${p.note}` : ''}</span>
                <span className="font-semibold tabular-nums">{ars(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage(membership.role) && s.status !== 'VOID' && (
        <div className="border-t border-gray-200 pt-4 dark:border-zinc-800">
          <button type="button" onClick={voidSale} className="text-sm font-semibold text-red-700 hover:underline dark:text-red-400">Anular cobro</button>
        </div>
      )}

      {paying && (
        <PaymentModal
          title={`Pago del cobro N° ${s.number}`}
          max={balance}
          onClose={() => setPaying(false)}
          onSubmit={async (body) => {
            const { data } = await api.post(`/clinics/${clinicId}/sales/${s.id}/payments`, body)
            if (data.cashClosed) toast.warning('La caja está cerrada: el efectivo no se sumó al arqueo.')
            setPaying(false)
            refresh()
          }}
        />
      )}
    </div>
  )
}

// Modal de pago (de un cobro o a cuenta del cliente)
export function PaymentModal({ title, max, onClose, onSubmit }: { title: string; max: number; onClose: () => void; onSubmit: (body: { method: PaymentMethod; amount: number; note: string }) => Promise<void> }) {
  const [method, setMethod] = useState<PaymentMethod>('CASH')
  const [amount, setAmount] = useState(String(max).replace('.', ','))
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = parseMoney(amount)
    if (!n || n <= 0) return toast.error('Importe inválido')
    if (n > max + 0.009) return toast.error(`El saldo es de ${ars(max)}`)
    setSaving(true)
    try { await onSubmit({ method, amount: n, note }); toast.success('Pago registrado') } catch (err) { toast.error(apiMessage(err, 'No se pudo registrar el pago')); setSaving(false) }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-700 dark:text-gray-300">Saldo: <strong className="tabular-nums">{ars(max)}</strong></p>
        <Field label="Medio">
          {(id) => (
            <select id={id} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={inputClass}>
              {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Importe">{(id) => <input id={id} required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} autoFocus />}</Field>
        <Field label="Nota (opcional)">{(id) => <input id={id} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />}</Field>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button><button type="submit" disabled={saving} className={primaryButton}>Registrar pago</button></div>
      </form>
    </Modal>
  )
}
