import { useState } from 'react'
import type React from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BadgeCheck, Clock, Copy, ExternalLink, FileHeart, HeartHandshake, Link2, Plus, XCircle } from 'lucide-react'
import { api } from '../../lib/axios'
import { PROVINCES, ageFrom, apiMessage } from '../../lib/clinic'
import { ADOPTION_CLASS, ADOPTION_LABEL, KIND_LABEL, SHELTER_STATUS_LABEL, adoptUrl, useMyShelters } from '../../lib/shelter'
import type { AdoptionStatus, ShelterAnimal, ShelterKind, ShelterMembership } from '../../lib/shelter'
import { speciesName } from '../../lib/species'
import { SpeciesIcon } from '../../components/SpeciesIcon'
import { AddPetModal } from '../../components/AddPetModal'
import { TransferModal } from '../../components/TransferModal'
import { TutorialsHint } from '../../components/TutorialsHint'
import { Loader } from '../../components/Loader'
import { Field, Modal, card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'
import { FilePick } from '../clinic/ClinicSignup'

// ==========================================================
// MI REFUGIO (/refugio?tab=animales|adoptados|equipo|datos)
// Los animales son mascotas con shelterId: su ficha completa se abre en /app/pets/:id.
// ==========================================================

type Tab = 'animales' | 'adoptados' | 'equipo' | 'datos'
const TABS: { id: Tab; label: string }[] = [
  { id: 'animales', label: 'Animales' },
  { id: 'adoptados', label: 'Adoptados' },
  { id: 'equipo', label: 'Equipo' },
  { id: 'datos', label: 'Datos' },
]

export function ShelterHome() {
  const { data: mine, isLoading } = useMyShelters()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'animales') as Tab

  if (isLoading) return <Loader text="Cargando el refugio..." />
  const m = mine?.[0]
  if (!m) return <Navigate to="/refugios/registro" replace />
  const { shelter } = m

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6">
      <header className="flex flex-wrap items-center gap-4">
        {shelter.logoUrl
          ? <img src={shelter.logoUrl} alt="" className="h-14 w-14 rounded-2xl object-cover ring-1 ring-gray-200 dark:ring-zinc-800" />
          : <div aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white"><HeartHandshake size={28} /></div>}
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-brand text-2xl font-bold text-gray-900 dark:text-white">{shelter.name}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">{KIND_LABEL[shelter.kind]} · {shelter.city}, {shelter.province}</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${shelter.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200' : shelter.status === 'PENDING' ? 'bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200' : 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200'}`}>
          {shelter.status === 'APPROVED' ? <BadgeCheck size={14} aria-hidden="true" /> : shelter.status === 'PENDING' ? <Clock size={14} aria-hidden="true" /> : <XCircle size={14} aria-hidden="true" />}
          {SHELTER_STATUS_LABEL[shelter.status]}
        </span>
      </header>

      {shelter.status === 'APPROVED' && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
          <p className="flex-1"><strong>Plan Refugio activo, gratis.</strong> Su página de adopciones ya está publicada.</p>
          <a href={adoptUrl(shelter.slug)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline">Ver página <ExternalLink size={14} aria-hidden="true" /></a>
        </div>
      )}
      {shelter.status === 'PENDING' && (
        <p role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-100">
          Estamos revisando sus datos. Mientras tanto ya pueden cargar a sus animales; la página pública de adopciones y el plan gratis se activan cuando quede verificado.
        </p>
      )}
      {shelter.status === 'REJECTED' && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-100">
          <strong>No pudimos verificarlo.</strong> {shelter.reviewNote} {m.role === 'OWNER' && <>Subí otra foto de respaldo en <button type="button" onClick={() => setParams({ tab: 'datos' })} className="font-semibold underline">Datos</button>.</>}
        </p>
      )}

      <TutorialsHint para="refugios" />

      <div role="tablist" aria-label="Secciones del refugio" className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-zinc-800">
        {TABS.map((t) => (
          <button key={t.id} id={`tab-${t.id}`} role="tab" type="button" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} onClick={() => setParams({ tab: t.id })}
            className={`whitespace-nowrap border-b-2 px-3 pb-3 pt-1 text-sm font-semibold ${tab === t.id ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400' : 'border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'animales' && <AnimalsTab m={m} />}
        {tab === 'adoptados' && <AdoptedTab shelterId={shelter.id} />}
        {tab === 'equipo' && <TeamTab m={m} />}
        {tab === 'datos' && <DataTab m={m} />}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------
function AnimalsTab({ m }: { m: ShelterMembership }) {
  const id = m.shelter.id
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<AdoptionStatus | 'ALL'>('ALL')
  const [adding, setAdding] = useState(false)
  const [notes, setNotes] = useState<ShelterAnimal | null>(null)
  const [adopting, setAdopting] = useState<ShelterAnimal | null>(null)
  const key = ['shelters', id, 'animals']
  const { data, isLoading } = useQuery<ShelterAnimal[]>({ queryKey: key, queryFn: async () => (await api.get(`/shelters/${id}/animals`)).data })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['shelters', id] })

  const setStatus = async (a: ShelterAnimal, adoptionStatus: AdoptionStatus) => {
    queryClient.setQueryData<ShelterAnimal[]>(key, (list) => list?.map((x) => (x.id === a.id ? { ...x, adoptionStatus } : x)))
    try { await api.patch(`/shelters/${id}/animals/${a.id}`, { adoptionStatus }) } catch (err) { toast.error(apiMessage(err, 'No se pudo guardar')); refresh() }
  }

  const list = (data ?? []).filter((a) => filter === 'ALL' || a.adoptionStatus === filter)
  const count = (s: AdoptionStatus) => data?.filter((a) => a.adoptionStatus === s).length ?? 0

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Filtrar" className="flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
          {(['ALL', 'IN_CARE', 'AVAILABLE', 'RESERVED'] as const).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={filter === s} onClick={() => setFilter(s)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${filter === s ? 'bg-white text-emerald-800 shadow-sm dark:bg-zinc-900 dark:text-emerald-300' : 'text-gray-600 dark:text-gray-400'}`}>
              {s === 'ALL' ? `Todos (${data?.length ?? 0})` : `${ADOPTION_LABEL[s]} (${count(s)})`}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setAdding(true)} className={`${primaryButton} ml-auto`}><Plus size={18} aria-hidden="true" /> Agregar animal</button>
      </div>

      {isLoading ? <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p> : list.length === 0 ? (
        <div className={`${card} text-center`}>
          <FileHeart size={28} aria-hidden="true" className="mx-auto text-emerald-600" />
          <p className="mt-2 font-semibold text-gray-900 dark:text-white">{data?.length ? 'No hay animales con ese estado' : 'Todavía no cargaron animales'}</p>
          {!data?.length && <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Cada animal tiene su ficha completa: vacunas, castración, tratamientos, peso y su placa QR.</p>}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((a) => (
            <li key={a.id} className={`${card} flex flex-col gap-3 p-4`}>
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  {a.profileImageUrl ? <img src={a.profileImageUrl} alt="" className="h-full w-full object-cover" /> : <SpeciesIcon species={a.species} size={26} />}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-gray-900 dark:text-white">{a.name}{a.isLost && <span className="ml-2 rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">Perdido</span>}</p>
                  <p className="truncate text-sm text-gray-600 dark:text-gray-400">{[speciesName(a.species, a.gender), a.gender, ageFrom(a.birthDate)].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              <label className="text-sm">
                <span className="sr-only">Estado de {a.name}</span>
                <select value={a.adoptionStatus ?? 'IN_CARE'} onChange={(e) => setStatus(a, e.target.value as AdoptionStatus)} className={`w-full rounded-lg border-0 px-3 py-2 font-semibold ${ADOPTION_CLASS[a.adoptionStatus ?? 'IN_CARE']}`}>
                  {(Object.keys(ADOPTION_LABEL) as AdoptionStatus[]).map((s) => <option key={s} value={s}>{ADOPTION_LABEL[s]}</option>)}
                </select>
              </label>
              <div className="mt-auto flex flex-wrap gap-2 text-sm">
                <Link to={`/app/pets/${a.id}`} className="rounded-lg px-2.5 py-1.5 font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50 dark:text-emerald-300 dark:ring-emerald-900 dark:hover:bg-emerald-900/20">Ficha</Link>
                <button type="button" onClick={() => setNotes(a)} className="rounded-lg px-2.5 py-1.5 font-semibold text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 dark:text-gray-300 dark:ring-zinc-700 dark:hover:bg-zinc-800">Texto de adopción</button>
                {m.role === 'OWNER' && <button type="button" onClick={() => setAdopting(a)} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-700">Adopción</button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <AddPetModal isOpen={adding} onClose={() => setAdding(false)} onPetAdded={refresh} shelterId={id} />
      {notes && <NotesModal shelterId={id} animal={notes} onClose={() => setNotes(null)} onSaved={() => { setNotes(null); refresh() }} />}
      {adopting && <TransferModal petId={adopting.id} petName={adopting.name} adoption onClose={() => { setAdopting(null); refresh() }} />}
    </div>
  )
}

function NotesModal({ shelterId, animal, onClose, onSaved }: { shelterId: string; animal: ShelterAnimal; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(animal.adoptionNotes ?? '')
  const [saving, setSaving] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try { await api.patch(`/shelters/${shelterId}/animals/${animal.id}`, { adoptionNotes: text }); toast.success('Guardado'); onSaved() } catch (err) { toast.error(apiMessage(err, 'No se pudo guardar')); setSaving(false) }
  }
  return (
    <Modal title={`Texto de adopción de ${animal.name}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Cómo es" hint="Se ve en la página de adopciones: carácter, con quién convive, qué necesita.">
          {(id) => <textarea id={id} rows={5} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className={inputClass} placeholder="Ej: Juguetona y tranquila en casa. Convive con gatos. Ideal para departamento." />}
        </Field>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button><button type="submit" disabled={saving} className={primaryButton}>Guardar</button></div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------
function AdoptedTab({ shelterId }: { shelterId: string }) {
  const { data, isLoading } = useQuery<{ id: string; name: string; species: string; adoptedAt: string }[]>({ queryKey: ['shelters', shelterId, 'adopted'], queryFn: async () => (await api.get(`/shelters/${shelterId}/adopted`)).data })
  if (isLoading) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
  if (!data?.length) return <p className={`${card} text-center text-gray-600 dark:text-gray-400`}>Cuando una familia acepte la adopción, el animal aparece acá.</p>
  return (
    <div className={card}>
      <p className="mb-3 font-semibold text-gray-900 dark:text-white">{data.length} {data.length === 1 ? 'animal adoptado' : 'animales adoptados'} 🎉</p>
      <ul className="divide-y divide-gray-100 text-sm dark:divide-zinc-800">
        {data.map((a) => (
          <li key={a.id} className="flex items-center gap-3 py-2.5">
            <SpeciesIcon species={a.species} size={18} className="text-emerald-600" />
            <span className="flex-1 font-semibold text-gray-900 dark:text-white">{a.name}</span>
            <span className="text-gray-600 dark:text-gray-400">{new Date(a.adoptedAt).toLocaleDateString('es-AR')}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------
type Team = { members: { id: string; role: 'OWNER' | 'VOLUNTEER'; user: { name: string; lastname: string; email: string } }[]; invites: { id: string; token: string; expiresAt: string }[] }

function TeamTab({ m }: { m: ShelterMembership }) {
  const id = m.shelter.id
  const owner = m.role === 'OWNER'
  const queryClient = useQueryClient()
  const { data } = useQuery<Team>({ queryKey: ['shelters', id, 'team'], queryFn: async () => (await api.get(`/shelters/${id}/team`)).data })
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['shelters', id, 'team'] }), queryClient.invalidateQueries({ queryKey: ['shelters', 'mine'] })])
  const inviteUrl = (token: string) => `${window.location.origin}/refugio/invitacion/${token}`

  const invite = async () => {
    try {
      const { data: r } = await api.post(`/shelters/${id}/invites`)
      await refresh()
      try { await navigator.clipboard.writeText(inviteUrl(r.token)); toast.success('Invitación creada y copiada') } catch { toast.success('Invitación creada') }
    } catch (err) { toast.error(apiMessage(err, 'No se pudo crear la invitación')) }
  }
  const remove = async (memberId: string, self: boolean) => {
    if (!window.confirm(self ? '¿Dejar de colaborar con este refugio?' : '¿Quitar a esta persona del equipo?')) return
    try { await api.delete(`/shelters/${id}/members/${memberId}`); if (self) window.location.assign('/app'); else refresh() } catch (err) { toast.error(apiMessage(err, 'No se pudo quitar')) }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
      <section className={card} aria-labelledby="team-title">
        <h2 id="team-title" className="mb-3 font-semibold text-gray-900 dark:text-white">Equipo</h2>
        <ul className="divide-y divide-gray-100 text-sm dark:divide-zinc-800">
          {data?.members.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="block font-semibold text-gray-900 dark:text-white">{x.user.name} {x.user.lastname}</span><span className="block truncate text-gray-600 dark:text-gray-400">{x.role === 'OWNER' ? 'Administra' : 'Voluntario/a'} · {x.user.email}</span></span>
              {x.role !== 'OWNER' && (owner || x.id === m.memberId) && (
                <button type="button" onClick={() => remove(x.id, x.id === m.memberId)} className="text-sm font-semibold text-red-700 hover:underline dark:text-red-400">{x.id === m.memberId ? 'Salir' : 'Quitar'}</button>
              )}
            </li>
          ))}
        </ul>
      </section>
      {owner && (
        <section className={card} aria-labelledby="invite-title">
          <h2 id="invite-title" className="font-semibold text-gray-900 dark:text-white">Sumar voluntarios</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Creá un link y mandáselo. Sirve para una sola persona y vence en 7 días. Los voluntarios ven y cargan la ficha de los animales, pero no pueden darlos en adopción.</p>
          <button type="button" onClick={invite} className={`${primaryButton} mt-4`}><Link2 size={18} aria-hidden="true" /> Crear invitación</button>
          {!!data?.invites.length && (
            <ul className="mt-4 space-y-2 text-sm">
              {data.invites.map((i) => (
                <li key={i.id} className="flex items-center gap-2 rounded-xl bg-gray-50 p-2 dark:bg-black/30">
                  <span className="min-w-0 flex-1 truncate px-2 font-mono text-xs">{inviteUrl(i.token)}</span>
                  <button type="button" aria-label="Copiar link" onClick={() => navigator.clipboard.writeText(inviteUrl(i.token)).then(() => toast.success('Copiado'))} className="rounded-lg p-2 hover:bg-gray-200 dark:hover:bg-zinc-800"><Copy size={15} aria-hidden="true" /></button>
                  <button type="button" onClick={() => api.delete(`/shelters/${id}/invites/${i.id}`).then(refresh)} className="px-2 text-xs font-semibold text-red-700 hover:underline dark:text-red-400">Anular</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

// ---------------------------------------------------------------
function DataTab({ m }: { m: ShelterMembership }) {
  const s = m.shelter
  const queryClient = useQueryClient()
  const [f, setF] = useState({ kind: s.kind as ShelterKind, name: s.name, city: s.city, province: s.province, phone: s.phone, email: s.email ?? '', instagram: s.instagram ?? '', taxId: s.taxId ?? '', description: s.description ?? '' })
  const [doc, setDoc] = useState<File | null>(null)
  const [logo, setLogo] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  if (m.role !== 'OWNER') return <p className={`${card} text-gray-700 dark:text-gray-300`}>Los datos del refugio los edita quien lo administra.</p>
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const data = new FormData()
    Object.entries(f).forEach(([k, v]) => data.append(k, v))
    if (doc) data.append('docPhoto', doc)
    if (logo) data.append('logo', logo)
    setSaving(true)
    try { await api.put(`/shelters/${s.id}`, data); await queryClient.invalidateQueries({ queryKey: ['shelters', 'mine'] }); toast.success('Datos guardados'); setDoc(null); setLogo(null) } catch (err) { toast.error(apiMessage(err, 'No se pudo guardar')) } finally { setSaving(false) }
  }

  return (
    <form onSubmit={save} className={`${card} grid gap-4 sm:grid-cols-2`}>
      <Field label="Tipo">
        {(id) => <select id={id} value={f.kind} onChange={set('kind')} className={inputClass}>{(Object.keys(KIND_LABEL) as ShelterKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>}
      </Field>
      <Field label="Nombre">{(id) => <input id={id} required value={f.name} onChange={set('name')} className={inputClass} />}</Field>
      <Field label="Ciudad">{(id) => <input id={id} required value={f.city} onChange={set('city')} className={inputClass} />}</Field>
      <Field label="Provincia">{(id) => <select id={id} required value={f.province} onChange={set('province')} className={inputClass}>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select>}</Field>
      <Field label="Teléfono o WhatsApp">{(id) => <input id={id} type="tel" required value={f.phone} onChange={set('phone')} className={inputClass} />}</Field>
      <Field label="Email (opcional)">{(id) => <input id={id} type="email" value={f.email} onChange={set('email')} className={inputClass} />}</Field>
      <Field label="Instagram (opcional)">{(id) => <input id={id} value={f.instagram} onChange={set('instagram')} className={inputClass} />}</Field>
      <Field label="CUIT o personería (opcional)">{(id) => <input id={id} value={f.taxId} onChange={set('taxId')} className={inputClass} />}</Field>
      <Field label="Quiénes son" className="sm:col-span-2">{(id) => <textarea id={id} rows={3} maxLength={1000} value={f.description} onChange={set('description')} className={inputClass} />}</Field>
      <Field label="Logo nuevo (opcional)">{(id) => <FilePick id={id} file={logo} onChange={setLogo} accept="image/*" placeholder="Elegí una imagen" />}</Field>
      {s.status !== 'APPROVED' && (
        <Field label="Otra foto de respaldo" hint={s.status === 'REJECTED' ? 'Al subirla vuelve a revisión.' : 'Opcional: suma información a la revisión.'}>
          {(id) => <FilePick id={id} file={doc} onChange={setDoc} accept="image/*" placeholder="Elegí una foto o captura" />}
        </Field>
      )}
      <div className="flex justify-end sm:col-span-2"><button type="submit" disabled={saving} className={`${primaryButton} px-8`}>{saving ? 'Guardando...' : 'Guardar'}</button></div>
    </form>
  )
}
