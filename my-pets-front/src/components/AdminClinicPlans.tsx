import { useState } from 'react'
import type React from 'react'
import { toast } from 'sonner'
import { isAxiosError } from 'axios'
import { Search } from 'lucide-react'
import { api } from '../lib/axios'
import { CLINIC_TIER_LABEL } from '../lib/plans'
import type { ClinicSubscription } from '../lib/clinic'

// Admin: plan de las clínicas (buscar por nombre o email de quien la administra y asignar meses y veterinarios)
type AdminClinic = {
  id: string
  name: string
  city: string
  province: string
  createdAt: string
  members: { user: { name: string; lastname: string; email: string } }[]
  _count: { patients: number }
  subscription: ClinicSubscription
}

const inputClass =
  'w-full px-4 py-2 rounded-xl border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none'
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-AR') : '—')
const errorMessage = (e: unknown, fallback: string) => (isAxiosError(e) && e.response?.data?.message) || fallback

export function AdminClinicPlans() {
  const [q, setQ] = useState('')
  const [clinics, setClinics] = useState<AdminClinic[] | null>(null)
  const [busy, setBusy] = useState(false)

  const search = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try { setClinics((await api.get('/admin/clinics', { params: { q } })).data) } catch (err) { toast.error(errorMessage(err, 'No se pudo buscar')) } finally { setBusy(false) }
  }

  return (
    <section className="space-y-4" aria-labelledby="admin-clinics">
      <h2 id="admin-clinics" className="text-xl font-bold text-gray-900 dark:text-white">Plan de veterinarias</h2>
      <form onSubmit={search} className="flex gap-2">
        <label htmlFor="admin-clinic-q" className="sr-only">Nombre de la clínica o email</label>
        <input id="admin-clinic-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre de la clínica o email de quien la administra (vacío = últimas)" className={inputClass} />
        <button type="submit" disabled={busy} className="flex items-center gap-2 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold">
          <Search size={18} aria-hidden="true" /> Buscar
        </button>
      </form>
      {clinics && clinics.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-400">No hay clínicas con ese nombre o email.</p>}
      {clinics?.map((c) => <ClinicRow key={c.id} clinic={c} onChange={(sub) => setClinics((list) => list?.map((x) => (x.id === c.id ? { ...x, subscription: sub } : x)) ?? null)} />)}
    </section>
  )
}

function ClinicRow({ clinic: c, onChange }: { clinic: AdminClinic; onChange: (s: ClinicSubscription) => void }) {
  const sub = c.subscription
  const [months, setMonths] = useState(1)
  const [seats, setSeats] = useState(sub.seats ?? Math.max(sub.vetsUsed, 1))
  const [busy, setBusy] = useState(false)
  const owner = c.members[0]?.user

  const save = async (body: { months: number; remove?: boolean }) => {
    if (body.remove && !window.confirm(`¿Quitar el plan de ${c.name}? Si no tiene prueba vigente queda en solo lectura.`)) return
    setBusy(true)
    try {
      const { data } = await api.put('/admin/clinic-plan', { clinicId: c.id, seats, ...body })
      onChange(data.subscription)
      toast.success(body.remove ? 'Plan quitado' : 'Plan actualizado')
    } catch (err) {
      toast.error(errorMessage(err, 'No se pudo actualizar'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div>
        <p className="text-lg font-semibold text-gray-900 dark:text-white">{c.name}</p>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {c.city}, {c.province} · {owner ? `${owner.name} ${owner.lastname} (${owner.email})` : 'sin dueño'} · {c._count.patients} pacientes
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-gray-600 dark:text-gray-400">Estado</dt><dd className="font-bold text-gray-900 dark:text-white">{CLINIC_TIER_LABEL[sub.tier]}</dd></div>
        <div><dt className="text-gray-600 dark:text-gray-400">Prueba hasta</dt><dd className="font-bold text-gray-900 dark:text-white">{fmtDate(sub.trialEndsAt)}</dd></div>
        <div><dt className="text-gray-600 dark:text-gray-400">Plan hasta</dt><dd className="font-bold text-gray-900 dark:text-white">{fmtDate(sub.planExpiresAt)}</dd></div>
        <div><dt className="text-gray-600 dark:text-gray-400">Veterinarios</dt><dd className="font-bold tabular-nums text-gray-900 dark:text-white">{sub.vetsUsed}{sub.seats !== null ? ` de ${sub.seats}` : ''}</dd></div>
      </dl>
      <div className="flex flex-wrap items-end gap-3 border-t border-gray-100 pt-4 dark:border-zinc-800">
        <div>
          <label htmlFor={`cm-${c.id}`} className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Sumar meses</label>
          <input id={`cm-${c.id}`} type="number" min={0} max={24} value={months} onChange={(e) => setMonths(Math.max(0, Number(e.target.value) || 0))} className={`${inputClass} w-24`} />
        </div>
        <div>
          <label htmlFor={`cs-${c.id}`} className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Veterinarios</label>
          <input id={`cs-${c.id}`} type="number" min={1} max={50} value={seats} onChange={(e) => setSeats(Math.max(1, Number(e.target.value) || 1))} className={`${inputClass} w-24`} />
        </div>
        <button type="button" disabled={busy} onClick={() => save({ months })} className="rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
          {months > 0 ? 'Asignar plan' : 'Guardar veterinarios'}
        </button>
        <button type="button" disabled={busy || !sub.planExpiresAt} onClick={() => save({ months: 0, remove: true })} className="rounded-xl border border-red-300 px-5 py-2 font-bold text-red-700 hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950">
          Quitar plan
        </button>
      </div>
      {seats < sub.vetsUsed && <p className="text-sm text-amber-800 dark:text-amber-300">Hay {sub.vetsUsed} veterinarios en el equipo: con menos lugares no se quita a nadie, pero no se pueden sumar más.</p>}
    </div>
  )
}
