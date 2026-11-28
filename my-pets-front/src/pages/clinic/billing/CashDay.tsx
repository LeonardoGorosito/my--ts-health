import { useState } from 'react'
import type React from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Lock, Receipt, Unlock } from 'lucide-react'
import { api } from '../../../lib/axios'
import { apiMessage, dayRange, fullName } from '../../../lib/clinic'
import { CASH_MOVEMENT_LABEL, METHOD_LABEL, ars, parseMoney } from '../../../lib/billing'
import type { PaymentMethod } from '../../../lib/billing'
import { Field, Modal, card, inputClass, primaryButton, secondaryButton } from '../../../components/clinic/ui'
import type { ClinicOutlet } from '../ClinicShell'

// ==========================================================
// CAJA DEL DÍA (/clinica/caja)
// Apertura con el efectivo inicial, cobros del día por medio de pago,
// egresos y cierre con arqueo (lo contado contra lo esperado).
// ==========================================================

type CashState = {
  open: null | {
    session: { id: string; openedAt: string; openedBy: string; openingCash: number }
    movements: { id: string; type: string; amount: number; description: string; at: string; byName: string }[]
    cashIn: number
    deposits: number
    outs: number
    expected: number
  }
  payments: { id: string; amount: number; method: PaymentMethod; at: string; byName: string; sale: { id: string; number: number; client: { name: string; lastname: string } } }[]
  lastClosed: null | { closedAt: string; closedBy: string; expectedCash: number; countedCash: number; difference: number }
}

export function CashDay() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const queryClient = useQueryClient()
  const [modal, setModal] = useState<'open' | 'move' | 'close' | null>(null)
  const today = dayRange(new Date())
  const key = ['clinic', clinicId, 'cash']
  const { data, isLoading } = useQuery<CashState>({
    queryKey: key,
    queryFn: async () => (await api.get(`/clinics/${clinicId}/cash`, { params: today })).data,
    refetchInterval: 60_000,
  })
  const refresh = () => { setModal(null); queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] }) }

  if (isLoading || !data) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>

  const byMethod = data.payments.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.method]: (acc[p.method] ?? 0) + p.amount }), {})
  const totalToday = data.payments.reduce((s, p) => s + p.amount, 0)
  const open = data.open

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/clinica/caja/cobros/nuevo" className={primaryButton}><Receipt size={18} aria-hidden="true" /> Nuevo cobro</Link>
        {open ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setModal('move')} className={secondaryButton}>Egreso o ingreso de efectivo</button>
            <button type="button" onClick={() => setModal('close')} className={secondaryButton}><Lock size={16} aria-hidden="true" /> Cerrar caja</button>
          </div>
        ) : (
          <button type="button" onClick={() => setModal('open')} className={secondaryButton}><Unlock size={16} aria-hidden="true" /> Abrir caja</button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* Efectivo */}
        <section className={card} aria-labelledby="cash-title">
          <h2 id="cash-title" className="font-semibold text-gray-900 dark:text-white">Efectivo en caja</h2>
          {open ? (
            <>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Abierta por {open.session.openedBy} a las {new Date(open.session.openedAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</p>
              <p className="mt-4 font-brand text-4xl font-bold tabular-nums text-gray-900 dark:text-white">{ars(open.expected)}</p>
              <dl className="mt-3 space-y-1 text-sm">
                <Row label="Apertura" value={ars(open.session.openingCash)} />
                <Row label="Cobros en efectivo" value={`+ ${ars(open.cashIn)}`} />
                {open.deposits > 0 && <Row label="Ingresos de efectivo" value={`+ ${ars(open.deposits)}`} />}
                {open.outs > 0 && <Row label="Egresos y retiros" value={`− ${ars(open.outs)}`} />}
              </dl>
              {open.movements.length > 0 && (
                <ul className="mt-4 divide-y divide-gray-100 border-t border-gray-100 text-sm dark:divide-zinc-800 dark:border-zinc-800">
                  {open.movements.map((m) => (
                    <li key={m.id} className="flex justify-between gap-3 py-2">
                      <span className="min-w-0"><span className="font-medium text-gray-900 dark:text-white">{CASH_MOVEMENT_LABEL[m.type]}</span><span className="block truncate text-gray-600 dark:text-gray-400">{m.description} · {m.byName}</span></span>
                      <span className="flex-shrink-0 tabular-nums">{m.type === 'DEPOSIT' ? '+' : '−'} {ars(m.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="mt-2 text-sm text-gray-600 dark:text-gray-400">
              <p>La caja está cerrada. Abrila con el efectivo inicial para que los cobros en efectivo se sumen al arqueo.</p>
              {data.lastClosed && (
                <p className="mt-3">
                  Último cierre: {new Date(data.lastClosed.closedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })} por {data.lastClosed.closedBy} ·{' '}
                  <span className={data.lastClosed.difference === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'font-semibold text-red-700 dark:text-red-400'}>
                    {data.lastClosed.difference === 0 ? 'sin diferencia' : `diferencia ${ars(data.lastClosed.difference)}`}
                  </span>
                </p>
              )}
            </div>
          )}
        </section>

        {/* Cobros del día */}
        <section className={card} aria-labelledby="today-pay-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="today-pay-title" className="font-semibold text-gray-900 dark:text-white">Cobrado hoy</h2>
            <p className="font-brand text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{ars(totalToday)}</p>
          </div>
          {Object.keys(byMethod).length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {Object.entries(byMethod).map(([m, v]) => (
                <li key={m} className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-800 dark:bg-zinc-800 dark:text-gray-200">{METHOD_LABEL[m as PaymentMethod]}: {ars(v)}</li>
              ))}
            </ul>
          )}
          {data.payments.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">Todavía no hubo cobros hoy.</p>
          ) : (
            <ul className="mt-4 divide-y divide-gray-100 text-sm dark:divide-zinc-800">
              {data.payments.map((p) => (
                <li key={p.id}>
                  <Link to={`/clinica/caja/cobros/${p.sale.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:underline">
                    <span className="min-w-0">
                      <span className="font-medium text-gray-900 dark:text-white">N° {p.sale.number} · {fullName(p.sale.client)}</span>
                      <span className="block text-gray-600 dark:text-gray-400">{new Date(p.at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} · {METHOD_LABEL[p.method]} · {p.byName}</span>
                    </span>
                    <span className="flex-shrink-0 font-semibold tabular-nums text-gray-900 dark:text-white">{ars(p.amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {modal === 'open' && <OpenCashModal clinicId={clinicId} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal === 'move' && <CashMovementModal clinicId={clinicId} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal === 'close' && open && <CloseCashModal clinicId={clinicId} expected={open.expected} onClose={() => setModal(null)} onSaved={refresh} />}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="tabular-nums text-gray-900 dark:text-white">{value}</dd>
    </div>
  )
}

function MoneyField({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return <Field label={label}>{(id) => <input id={id} required inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} placeholder="$ 0" autoFocus={autoFocus} />}</Field>
}

function OpenCashModal({ clinicId, onClose, onSaved }: { clinicId: string; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = parseMoney(amount || '0')
    if (Number.isNaN(n)) return toast.error('Importe inválido')
    setSaving(true)
    try { await api.post(`/clinics/${clinicId}/cash/open`, { openingCash: n }); toast.success('Caja abierta'); onSaved() } catch (err) { toast.error(apiMessage(err, 'No se pudo abrir')); setSaving(false) }
  }
  return (
    <Modal title="Abrir caja" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <MoneyField label="Efectivo inicial" value={amount} onChange={setAmount} autoFocus />
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button><button type="submit" disabled={saving} className={primaryButton}>Abrir caja</button></div>
      </form>
    </Modal>
  )
}

function CashMovementModal({ clinicId, onClose, onSaved }: { clinicId: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ type: 'EXPENSE', amount: '', description: '' })
  const [saving, setSaving] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = parseMoney(f.amount)
    if (!n || n <= 0) return toast.error('Importe inválido')
    setSaving(true)
    try { await api.post(`/clinics/${clinicId}/cash/movements`, { ...f, amount: n }); toast.success('Movimiento registrado'); onSaved() } catch (err) { toast.error(apiMessage(err, 'No se pudo registrar')); setSaving(false) }
  }
  return (
    <Modal title="Movimiento de efectivo" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Tipo">
          {(id) => (
            <select id={id} value={f.type} onChange={(e) => setF((s) => ({ ...s, type: e.target.value }))} className={inputClass}>
              {Object.entries(CASH_MOVEMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
        </Field>
        <MoneyField label="Importe" value={f.amount} onChange={(v) => setF((s) => ({ ...s, amount: v }))} autoFocus />
        <Field label="Detalle">{(id) => <input id={id} required value={f.description} onChange={(e) => setF((s) => ({ ...s, description: e.target.value }))} className={inputClass} placeholder="Ej: pago a distribuidora, compra de gasas" />}</Field>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button><button type="submit" disabled={saving} className={primaryButton}>Registrar</button></div>
      </form>
    </Modal>
  )
}

function CloseCashModal({ clinicId, expected, onClose, onSaved }: { clinicId: string; expected: number; onClose: () => void; onSaved: () => void }) {
  const [counted, setCounted] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const n = parseMoney(counted || 'x')
  const diff = Number.isNaN(n) ? null : Math.round((n - expected) * 100) / 100
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (Number.isNaN(n)) return toast.error('Ingresá lo que contaste')
    if (diff !== 0 && !notes.trim() && !window.confirm(`Hay una diferencia de ${ars(diff!)}. ¿Cerrar igual sin comentario?`)) return
    setSaving(true)
    try { await api.post(`/clinics/${clinicId}/cash/close`, { countedCash: n, notes }); toast.success('Caja cerrada'); onSaved() } catch (err) { toast.error(apiMessage(err, 'No se pudo cerrar')); setSaving(false) }
  }
  return (
    <Modal title="Cerrar caja" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-700 dark:text-gray-300">Según los movimientos, en la caja debería haber <strong className="tabular-nums">{ars(expected)}</strong>. Contá el efectivo y anotá cuánto hay.</p>
        <MoneyField label="Efectivo contado" value={counted} onChange={setCounted} autoFocus />
        {diff !== null && (
          <p className={`rounded-xl p-3 text-sm font-semibold ${diff === 0 ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100' : 'bg-red-50 text-red-900 dark:bg-red-900/20 dark:text-red-100'}`}>
            {diff === 0 ? 'Coincide: sin diferencia.' : diff > 0 ? `Sobran ${ars(diff)}` : `Faltan ${ars(-diff)}`}
          </p>
        )}
        <Field label="Comentario (opcional)">{(id) => <input id={id} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} placeholder="Ej: se dio vuelto de más" />}</Field>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button><button type="submit" disabled={saving} className={primaryButton}>Cerrar caja</button></div>
      </form>
    </Modal>
  )
}
