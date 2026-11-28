import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { Download } from 'lucide-react'
import { api } from '../../lib/axios'
import { METHOD_LABEL, ars } from '../../lib/billing'
import type { PaymentMethod } from '../../lib/billing'
import { Loader } from '../../components/Loader'
import { Placo } from '../../components/brand/Placo'

// ==========================================================
// RECIBO (/recibo/:code) — público, para mandar por WhatsApp o imprimir
// Comprobante interno de la veterinaria: NO es una factura.
// ==========================================================

type Receipt = {
  number: number
  date: string
  subtotal: number
  discount: number
  total: number
  paid: number
  status: 'PENDING' | 'PAID' | 'VOID'
  voidedAt: string | null
  notes: string | null
  clinic: { name: string; address: string; city: string; province: string; phone: string; email: string | null; logoUrl: string | null }
  client: { name: string; lastname: string; dni: string | null }
  patient: { name: string } | null
  items: { description: string; quantity: number; unitPrice: number; discount: number; total: number }[]
  payments: { amount: number; method: PaymentMethod; at: string }[]
}

export function ReceiptPage() {
  const { code } = useParams()
  const [r, setR] = useState<Receipt | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.get(`/receipts/${code}`)
      .then((res) => setR(res.data))
      .catch((e) => setError((isAxiosError(e) && e.response?.data?.message) || 'No pudimos abrir el recibo.'))
  }, [code])

  useEffect(() => {
    if (!r) return
    const previous = document.title
    document.title = `Recibo N° ${r.number} - ${r.clinic.name}`
    return () => { document.title = previous }
  }, [r])

  if (error) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 px-6 text-center dark:bg-gray-950">
        <Placo size={110} mood="sad" title="Placo triste" />
        <h1 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">Recibo no encontrado</h1>
        <p className="max-w-md text-gray-600 dark:text-gray-400">{error}</p>
      </main>
    )
  }
  if (!r) return <Loader text="Abriendo el recibo..." />
  const balance = Math.round((r.total - r.paid) * 100) / 100

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-950 print:bg-white">
      <header className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 print:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <p className="text-sm text-gray-700 dark:text-gray-300">Recibo de <strong>{r.clinic.name}</strong></p>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
            <Download size={18} aria-hidden="true" /> Descargar PDF
          </button>
        </div>
      </header>
      <main className="px-2 py-6 sm:px-4 print:p-0">
        <article className="record-sheet relative mx-auto max-w-[160mm] bg-white px-6 py-8 text-[13px] leading-relaxed text-gray-900 shadow-xl ring-1 ring-gray-200 sm:px-10 print:max-w-none print:p-0 print:shadow-none print:ring-0">
          {r.status === 'VOID' && (
            <p aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center font-brand text-7xl font-bold text-red-600/15 [transform:rotate(-20deg)]">ANULADO</p>
          )}
          <header className="flex items-start justify-between gap-4 border-b-2 border-emerald-600 pb-4">
            <div className="flex items-center gap-3">
              {r.clinic.logoUrl && <img src={r.clinic.logoUrl} alt="" className="h-12 w-12 rounded-xl object-cover" />}
              <div>
                <p className="font-brand text-lg font-bold">{r.clinic.name}</p>
                <p className="text-xs text-gray-600">{r.clinic.address}, {r.clinic.city} · Tel. {r.clinic.phone}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-brand font-bold">Recibo N° {String(r.number).padStart(6, '0')}</p>
              <p className="text-xs text-gray-600">{new Date(r.date).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
            </div>
          </header>

          <p className="mt-4">
            <span className="text-gray-600">Cliente:</span> <strong>{r.client.name} {r.client.lastname}</strong>{r.client.dni ? ` · DNI ${r.client.dni}` : ''}
            {r.patient && <><br /><span className="text-gray-600">Paciente:</span> {r.patient.name}</>}
          </p>

          <table className="record-table mt-4 w-full border-collapse text-left">
            <thead><tr><th>Detalle</th><th className="text-right">Cant.</th><th className="text-right">Precio</th><th className="text-right">Total</th></tr></thead>
            <tbody>
              {r.items.map((i, idx) => (
                <tr key={idx}>
                  <td>{i.description}{i.discount > 0 && <span className="block text-xs text-gray-600">Descuento {ars(i.discount)}</span>}</td>
                  <td className="text-right tabular-nums">{i.quantity.toLocaleString('es-AR')}</td>
                  <td className="text-right tabular-nums">{ars(i.unitPrice)}</td>
                  <td className="text-right tabular-nums">{ars(i.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="ml-auto mt-4 max-w-[16rem] space-y-1">
            {r.discount > 0 && <div className="flex justify-between"><dt>Descuento</dt><dd className="tabular-nums">− {ars(r.discount)}</dd></div>}
            <div className="flex justify-between text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{ars(r.total)}</dd></div>
            {r.payments.map((p, i) => (
              <div key={i} className="flex justify-between text-gray-700"><dt>{METHOD_LABEL[p.method]} · {new Date(p.at).toLocaleDateString('es-AR')}</dt><dd className="tabular-nums">{ars(p.amount)}</dd></div>
            ))}
            {balance > 0 && r.status !== 'VOID' && <div className="flex justify-between font-semibold"><dt>Saldo pendiente</dt><dd className="tabular-nums">{ars(balance)}</dd></div>}
          </dl>
          {r.notes && <p className="mt-4 text-gray-700">{r.notes}</p>}
          <p className="mt-8 border-t border-gray-200 pt-3 text-center text-[11px] text-gray-600">Comprobante no válido como factura. Emitido con PetHealth.</p>
        </article>
      </main>
    </div>
  )
}
