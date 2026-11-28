import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Receipt } from 'lucide-react'
import { api } from '../../lib/axios'
import { STATUS_CLASS, STATUS_LABEL, ars } from '../../lib/billing'
import type { SaleStatus } from '../../lib/billing'
import { PaymentModal } from '../../pages/clinic/billing/Sales'
import { card, primaryButton, secondaryButton } from './ui'

// Cuenta corriente del cliente: saldo, últimos cobros y pago a cuenta
type Account = { balance: number; sales: { id: string; number: number; date: string; total: number; paid: number; status: SaleStatus; items: { description: string }[] }[] }

export function ClientAccount({ clinicId, clientId }: { clinicId: string; clientId: string }) {
  const queryClient = useQueryClient()
  const [paying, setPaying] = useState(false)
  const { data } = useQuery<Account>({
    queryKey: ['clinic', clinicId, 'account', clientId],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/clients/${clientId}/account`)).data,
  })
  if (!data) return null

  return (
    <section className={`${card} lg:col-span-2`} aria-labelledby="account-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="account-title" className="font-semibold text-gray-900 dark:text-white">Cuenta corriente</h2>
          <p className={`font-brand text-2xl font-bold tabular-nums ${data.balance > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-gray-900 dark:text-white'}`}>
            {data.balance > 0 ? `Debe ${ars(data.balance)}` : 'Al día'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.balance > 0 && <button type="button" onClick={() => setPaying(true)} className={primaryButton}>Registrar pago</button>}
          <Link to={`/clinica/caja/cobros/nuevo?cliente=${clientId}`} className={secondaryButton}><Receipt size={16} aria-hidden="true" /> Nuevo cobro</Link>
        </div>
      </div>
      {data.sales.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">Todavía no hay cobros a este cliente.</p>
      ) : (
        <ul className="mt-4 divide-y divide-gray-100 text-sm dark:divide-zinc-800">
          {data.sales.slice(0, 10).map((s) => (
            <li key={s.id}>
              <Link to={`/clinica/caja/cobros/${s.id}`} className="flex items-center gap-3 py-2.5 hover:underline">
                <span className="w-24 flex-shrink-0 tabular-nums text-gray-600 dark:text-gray-400">{new Date(s.date).toLocaleDateString('es-AR')}</span>
                <span className="min-w-0 flex-1 truncate text-gray-900 dark:text-white">N° {s.number} · {s.items.map((i) => i.description).join(', ')}</span>
                <span className={`hidden rounded-full px-2 py-0.5 text-xs font-semibold sm:inline ${STATUS_CLASS[s.status]}`}>{STATUS_LABEL[s.status]}</span>
                <span className="w-24 flex-shrink-0 text-right font-semibold tabular-nums">{ars(s.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {paying && (
        <PaymentModal
          title="Pago a cuenta"
          max={data.balance}
          onClose={() => setPaying(false)}
          onSubmit={async (body) => {
            const { data: res } = await api.post(`/clinics/${clinicId}/clients/${clientId}/payments`, body)
            if (res.cashClosed) toast.warning('La caja está cerrada: el efectivo no se sumó al arqueo.')
            setPaying(false)
            queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })
          }}
        />
      )}
    </section>
  )
}
