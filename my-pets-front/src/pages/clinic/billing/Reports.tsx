import { useMemo, useState } from 'react'
import { Link, Navigate, useOutletContext } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../../lib/axios'
import { canManage, fullName, localDay } from '../../../lib/clinic'
import { METHOD_LABEL, ars } from '../../../lib/billing'
import type { PaymentMethod } from '../../../lib/billing'
import { formatDay } from '../../../lib/dates'
import { card, inputClass } from '../../../components/clinic/ui'
import type { ClinicOutlet } from '../ClinicShell'

// ==========================================================
// REPORTES (/clinica/caja/reportes) — solo quien administra la clínica
// Facturado (lo cobrado o a cobrar por los cobros del período) y cobrado
// (los pagos que entraron en el período, sean de cobros nuevos o viejos).
// ==========================================================

type Report = {
  totals: { sales: number; billed: number; collected: number; pendingInRange: number; averageTicket: number }
  byMethod: Record<string, number>
  byDay: { day: string; billed: number; collected: number }[]
  byItem: { description: string; kind: string; quantity: number; total: number }[]
  byVet: { name: string; total: number }[]
}
type Receivable = { client: { id: string; name: string; lastname: string; phone: string | null }; balance: number; oldest: string }

const PRESETS = [
  { id: 'month', label: 'Este mes' },
  { id: 'last', label: 'Mes pasado' },
  { id: '30', label: 'Últimos 30 días' },
] as const

function presetRange(id: (typeof PRESETS)[number]['id']) {
  const now = new Date()
  if (id === 'month') return { from: localDay(new Date(now.getFullYear(), now.getMonth(), 1)), to: localDay(now) }
  if (id === 'last') return { from: localDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: localDay(new Date(now.getFullYear(), now.getMonth(), 0)) }
  return { from: localDay(new Date(now.getTime() - 29 * 86_400_000)), to: localDay(now) }
}

export function Reports() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const [range, setRange] = useState(presetRange('month'))
  const params = useMemo(() => {
    const [fy, fm, fd] = range.from.split('-').map(Number)
    const [ty, tm, td] = range.to.split('-').map(Number)
    return { from: new Date(fy, fm - 1, fd).toISOString(), to: new Date(ty, tm - 1, td + 1).toISOString(), tz: new Date().getTimezoneOffset() }
  }, [range])
  const report = useQuery<Report>({
    queryKey: ['clinic', clinicId, 'reports', params],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/reports`, { params })).data,
    enabled: canManage(membership.role),
  })
  const receivables = useQuery<Receivable[]>({
    queryKey: ['clinic', clinicId, 'receivables'],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/receivables`)).data,
    enabled: canManage(membership.role),
  })

  if (!canManage(membership.role)) return <Navigate to="/clinica/caja" replace />
  const r = report.data
  const maxDay = Math.max(1, ...(r?.byDay ?? []).map((d) => Math.max(d.billed, d.collected)))
  const totalDebt = (receivables.data ?? []).reduce((s, x) => s + x.balance, 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Período" className="inline-flex rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" onClick={() => setRange(presetRange(p.id))} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-white dark:text-gray-300 dark:hover:bg-zinc-900">{p.label}</button>
          ))}
        </div>
        <label className="text-sm text-gray-700 dark:text-gray-300">Desde <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((s) => ({ ...s, from: e.target.value }))} className={`${inputClass} ml-1 w-auto py-2`} /></label>
        <label className="text-sm text-gray-700 dark:text-gray-300">Hasta <input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((s) => ({ ...s, to: e.target.value }))} className={`${inputClass} ml-1 w-auto py-2`} /></label>
      </div>

      {!r ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              ['Facturado', ars(r.totals.billed), `${r.totals.sales} cobros`],
              ['Cobrado', ars(r.totals.collected), 'pagos que entraron'],
              ['Quedó a cobrar', ars(r.totals.pendingInRange), 'de los cobros del período'],
              ['Ticket promedio', ars(r.totals.averageTicket), 'por cobro'],
            ].map(([label, value, hint]) => (
              <div key={label} className={card}>
                <dt className="text-sm text-gray-600 dark:text-gray-400">{label}</dt>
                <dd className="mt-1 font-brand text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{value}</dd>
                <dd className="text-xs text-gray-500 dark:text-gray-400">{hint}</dd>
              </div>
            ))}
          </dl>

          {r.byDay.length > 0 && (
            <section className={card} aria-labelledby="by-day">
              <h2 id="by-day" className="mb-3 font-semibold text-gray-900 dark:text-white">Por día</h2>
              <div className="flex h-40 items-end gap-1 overflow-x-auto" role="img" aria-label="Facturado y cobrado por día">
                {r.byDay.map((d) => (
                  <div key={d.day} className="flex min-w-[18px] flex-1 flex-col items-center justify-end gap-0.5" title={`${formatDay(d.day)}: facturado ${ars(d.billed)}, cobrado ${ars(d.collected)}`}>
                    <div className="flex w-full items-end justify-center gap-0.5" style={{ height: '100%' }}>
                      <span className="w-1/2 rounded-t bg-emerald-600" style={{ height: `${(d.billed / maxDay) * 100}%` }} />
                      <span className="w-1/2 rounded-t bg-sky-400" style={{ height: `${(d.collected / maxDay) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2 flex gap-4 text-xs text-gray-600 dark:text-gray-400">
                <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded bg-emerald-600 align-middle" /> Facturado</span>
                <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded bg-sky-400 align-middle" /> Cobrado</span>
                <span className="ml-auto tabular-nums">{formatDay(r.byDay[0].day)} – {formatDay(r.byDay[r.byDay.length - 1].day)}</span>
              </p>
            </section>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <section className={card} aria-labelledby="by-method">
              <h2 id="by-method" className="mb-3 font-semibold text-gray-900 dark:text-white">Cobrado por medio de pago</h2>
              {Object.keys(r.byMethod).length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-400">Sin pagos en el período.</p> : (
                <ul className="space-y-2 text-sm">
                  {Object.entries(r.byMethod).sort(([, a], [, b]) => b - a).map(([m, v]) => (
                    <li key={m}>
                      <div className="flex justify-between"><span>{METHOD_LABEL[m as PaymentMethod]}</span><span className="font-semibold tabular-nums">{ars(v)}</span></div>
                      <div className="mt-1 h-2 rounded-full bg-gray-100 dark:bg-zinc-800"><div className="h-2 rounded-full bg-emerald-600" style={{ width: `${(v / Math.max(1, r.totals.collected)) * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className={card} aria-labelledby="by-vet">
              <h2 id="by-vet" className="mb-3 font-semibold text-gray-900 dark:text-white">Facturado por veterinario</h2>
              {r.byVet.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-400">Sin cobros en el período.</p> : (
                <ul className="divide-y divide-gray-100 text-sm dark:divide-zinc-800">
                  {r.byVet.map((v) => <li key={v.name} className="flex justify-between py-2"><span>{v.name}</span><span className="font-semibold tabular-nums">{ars(v.total)}</span></li>)}
                </ul>
              )}
            </section>
          </div>

          <section className={card} aria-labelledby="by-item">
            <h2 id="by-item" className="mb-3 font-semibold text-gray-900 dark:text-white">Lo que más se vendió</h2>
            {r.byItem.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-400">Sin cobros en el período.</p> : (
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-gray-600 dark:text-gray-400"><tr><th scope="col" className="pb-2 font-semibold">Servicio o producto</th><th scope="col" className="pb-2 text-right font-semibold">Cantidad</th><th scope="col" className="pb-2 text-right font-semibold">Total</th></tr></thead>
                <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
                  {r.byItem.map((i) => <tr key={i.description + i.kind}><td className="py-2">{i.description}</td><td className="py-2 text-right tabular-nums">{i.quantity.toLocaleString('es-AR')}</td><td className="py-2 text-right font-semibold tabular-nums">{ars(i.total)}</td></tr>)}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      <section className={card} aria-labelledby="receivables">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="receivables" className="font-semibold text-gray-900 dark:text-white">Cuentas a cobrar</h2>
          <span className="font-semibold tabular-nums text-amber-800 dark:text-amber-300">{ars(totalDebt)}</span>
        </div>
        {!receivables.data?.length ? <p className="text-sm text-gray-600 dark:text-gray-400">Nadie debe nada.</p> : (
          <ul className="divide-y divide-gray-100 text-sm dark:divide-zinc-800">
            {receivables.data.map((x) => (
              <li key={x.client.id} className="flex items-center justify-between gap-3 py-2">
                <Link to={`/clinica/clientes/${x.client.id}`} className="min-w-0 hover:underline"><span className="font-semibold text-gray-900 dark:text-white">{fullName(x.client)}</span><span className="block text-gray-600 dark:text-gray-400">desde el {new Date(x.oldest).toLocaleDateString('es-AR')}</span></Link>
                <span className="font-semibold tabular-nums">{ars(x.balance)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
