import { useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, Download, ExternalLink, MapPin, MessageSquareText, Printer, ScanLine } from 'lucide-react'
import { api } from '../../lib/axios'
import { useAuth } from '../../context/AuthContext'
import { apiMessage, waLink } from '../../lib/clinic'
import { DEFAULT_TAG_STYLE, PRESETS, SHAPE_LABEL, SIZE_LABEL, downloadPng, downloadSvg, publicPetUrl, qrReadability, readTagStyle, tagMm } from '../../lib/tag'
import type { TagShape, TagSize, TagStyle } from '../../lib/tag'
import { TagSvg } from '../../components/tag/TagSvg'
import { Loader } from '../../components/Loader'
import { EnablePushPrompt } from '../../components/EnablePushPrompt'
import { Field, card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'

// ==========================================================
// PLACA QR (/app/qr?pet=&tab=diseno|pagina|escaneos)
// - Diseño: forma, tamaño real, colores con control de contraste, reverso con teléfonos,
//   impresión (frente y reverso para recortar) y descarga en SVG (grabado) o PNG (imprenta).
// - Qué muestra: datos de contacto visibles, mensaje, segundo contacto, recompensa, veterinaria, avisos.
// - Escaneos: cuándo la abrieron, ubicaciones y mensajes que dejaron.
// ==========================================================

type TagPet = {
  id: string
  name: string
  access: 'OWNER' | 'CAREGIVER'
  isLost: boolean
  showPhonePublicly: boolean
  showEmailPublicly: boolean
  showAddressPublicly: boolean
  showClinicPublicly: boolean
  scanAlerts: boolean
  publicMessage: string | null
  emergencyName: string | null
  emergencyPhone: string | null
  lostReward: string | null
  tagStyle: unknown
  linkedClinics?: string[]
}
type Scan = { id: string; createdAt: string; wasLost: boolean; lat: number | null; lng: number | null; accuracy: number | null; locatedAt: string | null; finderName: string | null; finderPhone: string | null; message: string | null; readAt: string | null }
type Tab = 'diseno' | 'pagina' | 'escaneos'
// short: nombre en el celular, para que las tres pestañas entren sin deslizar
const TABS: { id: Tab; label: string; short: string }[] = [
  { id: 'diseno', label: 'Diseño de la placa', short: 'Diseño' },
  { id: 'pagina', label: 'Qué ve quien la escanea', short: 'Qué muestra' },
  { id: 'escaneos', label: 'Escaneos', short: 'Escaneos' },
]

export function PetQrPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const { data: pets, isLoading } = useQuery<TagPet[]>({ queryKey: ['pets'], queryFn: async () => (await api.get('/pets')).data })
  const unread = useQuery<{ id: string; pet: { id: string } }[]>({ queryKey: ['scans', 'unread'], queryFn: async () => (await api.get('/pets/scans/unread')).data })

  const petId = params.get('pet') ?? pets?.[0]?.id
  const pet = pets?.find((p) => p.id === petId) ?? pets?.[0]
  const tab = (TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'diseno') as Tab
  const select = (next: { pet?: string; tab?: Tab }) => setParams((p) => { const n = new URLSearchParams(p); if (next.pet) n.set('pet', next.pet); if (next.tab) n.set('tab', next.tab); return n }, { replace: true })

  if (isLoading) return <Loader text="Cargando tus mascotas..." />
  if (!pets?.length || !pet) {
    return (
      <div className={`${card} mx-auto mt-8 max-w-md text-center`}>
        <p className="font-semibold text-gray-900 dark:text-white">Todavía no tenés mascotas</p>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Agregá una para armar su placa con QR.</p>
        <Link to="/app" className={`${primaryButton} mt-4`}>Ir a mis mascotas</Link>
      </div>
    )
  }
  const unreadFor = (id: string) => unread.data?.filter((s) => s.pet.id === id).length ?? 0

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6 print:p-0">
      <header className="print:hidden">
        <h1 className="font-brand text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Placa QR</h1>
        <p className="mt-1 max-w-2xl text-gray-600 dark:text-gray-400">
          Quien encuentre a tu mascota escanea el código con la cámara del celular y ve sus datos y cómo contactarte. Te avisamos cada vez que la escanean.
        </p>
      </header>

      {pets.length > 1 && (
        <div role="radiogroup" aria-label="Mascota" className="flex flex-wrap gap-2 print:hidden">
          {pets.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={p.id === pet.id}
              onClick={() => select({ pet: p.id })}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ring-1 transition-colors ${p.id === pet.id ? 'bg-emerald-600 text-white ring-emerald-600' : 'bg-white text-gray-800 ring-gray-200 hover:bg-gray-50 dark:bg-zinc-900 dark:text-gray-200 dark:ring-zinc-700 dark:hover:bg-zinc-800'}`}
            >
              {p.name}
              {p.isLost && <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">Perdida</span>}
              {unreadFor(p.id) > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-amber-950" aria-label={`${unreadFor(p.id)} escaneos sin ver`}>{unreadFor(p.id)}</span>}
            </button>
          ))}
        </div>
      )}

      <div className="print:hidden"><EnablePushPrompt where="qr" petName={pet.name} /></div>

      <div role="tablist" aria-label="Secciones de la placa" className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-zinc-800 print:hidden">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => select({ tab: t.id })}
            className={`whitespace-nowrap border-b-2 px-3 pb-3 pt-1 text-sm font-semibold ${tab === t.id ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400' : 'border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'}`}
          >
            <span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span>
            {t.id === 'escaneos' && unreadFor(pet.id) > 0 && <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-amber-950">{unreadFor(pet.id)}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'diseno' && <DesignTab key={pet.id} pet={pet} pets={pets} ownerPhone={user?.phone ?? null} />}
        {tab === 'pagina' && <PageSettingsTab key={pet.id} pet={pet} profile={{ phone: user?.phone ?? null, address: user?.address ?? null, email: user?.email ?? '' }} />}
        {tab === 'escaneos' && <ScansTab key={pet.id} pet={pet} />}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------
// DISEÑO
// ---------------------------------------------------------------
function backPhones(pet: TagPet, ownerPhone: string | null) {
  const list: { label: string; phone: string }[] = []
  if (pet.access === 'OWNER' && ownerPhone) list.push({ label: 'Familia', phone: ownerPhone })
  if (pet.emergencyPhone) list.push({ label: pet.emergencyName || 'Otro contacto', phone: pet.emergencyPhone })
  return list
}

function DesignTab({ pet, pets, ownerPhone }: { pet: TagPet; pets: TagPet[]; ownerPhone: string | null }) {
  const queryClient = useQueryClient()
  const owner = pet.access === 'OWNER'
  const [style, setStyle] = useState<TagStyle>(() => readTagStyle(pet.tagStyle))
  const [printAll, setPrintAll] = useState(false)
  const frontRef = useRef<SVGSVGElement>(null)
  const backRef = useRef<SVGSVGElement>(null)
  const url = publicPetUrl(pet.id)
  const mm = tagMm(style.shape, style.size)
  const readability = qrReadability(style.fg, style.bg)
  const phones = backPhones(pet, ownerPhone)

  // El diseño se guarda solo al cambiarlo, con una pausa para no guardar en cada movimiento del
  // selector de color. Si se sale de la pestaña antes, se guarda lo pendiente al salir.
  const pending = useRef<TagStyle | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const flush = useRef(() => {})
  flush.current = () => {
    clearTimeout(timer.current)
    const next = pending.current
    if (!next) return
    pending.current = null
    api.put(`/pets/${pet.id}/tag-style`, next)
      .then(() => queryClient.invalidateQueries({ queryKey: ['pets'] }))
      .catch(() => toast.error('No se pudo guardar el diseño'))
  }
  useEffect(() => () => flush.current(), [])

  // Al imprimir solo sale la plancha (ver .print-only-sheet en index.css)
  useEffect(() => {
    document.body.classList.add('print-only-sheet')
    return () => document.body.classList.remove('print-only-sheet')
  }, [])

  const save = (next: TagStyle) => {
    setStyle(next)
    if (!owner) return
    pending.current = next
    clearTimeout(timer.current)
    timer.current = setTimeout(() => flush.current(), 600)
  }
  const set = (patch: Partial<TagStyle>) => save({ ...style, ...patch })
  const print = (all: boolean) => { setPrintAll(all); setTimeout(() => window.print(), 150) }
  const file = (side: string, ext: string) => `placa-${pet.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-')}-${side}.${ext}`

  const radio = (active: boolean) =>
    `rounded-xl px-3 py-2 text-sm font-semibold ring-1 transition-colors ${active ? 'bg-emerald-50 text-emerald-800 ring-emerald-500 dark:bg-emerald-900/30 dark:text-emerald-200' : 'bg-white text-gray-700 ring-gray-200 hover:bg-gray-50 dark:bg-zinc-900 dark:text-gray-300 dark:ring-zinc-700 dark:hover:bg-zinc-800'}`

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] print:block">
      {/* Vista previa */}
      <section className={`${card} flex min-w-0 flex-col items-center gap-5 print:hidden`} aria-labelledby="preview-title">
        <h2 id="preview-title" className="self-start font-semibold text-gray-900 dark:text-white">Vista previa</h2>
        <div className="flex flex-wrap items-center justify-center gap-6 rounded-2xl bg-gray-100 p-6 dark:bg-zinc-800">
          <figure className="flex flex-col items-center gap-2">
            <TagSvg ref={frontRef} side="front" style={style} petName={pet.name} url={url} className="h-auto w-44 drop-shadow-md sm:w-52" />
            <figcaption className="text-xs font-semibold text-gray-600 dark:text-gray-400">Frente</figcaption>
          </figure>
          {style.backPhone && (
            <figure className="flex flex-col items-center gap-2">
              <TagSvg ref={backRef} side="back" style={style} petName={pet.name} url={url} phones={phones} className="h-auto w-44 drop-shadow-md sm:w-52" />
              <figcaption className="text-xs font-semibold text-gray-600 dark:text-gray-400">Reverso</figcaption>
            </figure>
          )}
        </div>
        <p className="text-sm text-gray-700 dark:text-gray-300">Tamaño real: <strong className="tabular-nums">{mm.w} × {mm.h} mm</strong></p>
        <div className="flex w-full items-center gap-2 rounded-xl bg-gray-50 p-2 dark:bg-black/30">
          <span className="min-w-0 flex-1 truncate px-2 font-mono text-xs text-gray-600 dark:text-gray-400">{url}</span>
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/20">
            Abrir <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>

        <div className="grid w-full gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => print(false)} className={primaryButton}><Printer size={18} aria-hidden="true" /> Imprimir esta placa</button>
          <button type="button" onClick={() => print(true)} className={secondaryButton} disabled={pets.length < 2} title={pets.length < 2 ? 'Tenés una sola mascota' : undefined}>
            <Printer size={16} aria-hidden="true" /> Imprimir todas ({pets.length})
          </button>
        </div>
        <fieldset className="w-full min-w-0">
          <legend className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-200">Descargar para grabar o mandar a imprenta</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => frontRef.current && downloadSvg(frontRef.current, file('frente', 'svg'))} className={secondaryButton}><Download size={16} aria-hidden="true" /> Frente SVG</button>
            <button type="button" onClick={() => frontRef.current && downloadPng(frontRef.current, mm, file('frente', 'png')).catch(() => toast.error('No se pudo generar el PNG'))} className={secondaryButton}><Download size={16} aria-hidden="true" /> Frente PNG</button>
            {style.backPhone && (
              <>
                <button type="button" onClick={() => backRef.current && downloadSvg(backRef.current, file('reverso', 'svg'))} className={secondaryButton}><Download size={16} aria-hidden="true" /> Reverso SVG</button>
                <button type="button" onClick={() => backRef.current && downloadPng(backRef.current, mm, file('reverso', 'png')).catch(() => toast.error('No se pudo generar el PNG'))} className={secondaryButton}><Download size={16} aria-hidden="true" /> Reverso PNG</button>
              </>
            )}
          </div>
          <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">SVG: para grabado láser (mantiene la calidad a cualquier tamaño). PNG: 600 ppp con la medida real, para imprenta.</p>
        </fieldset>
      </section>

      {/* Controles */}
      <section className={`${card} min-w-0 space-y-6 print:hidden`} aria-labelledby="design-title">
        <h2 id="design-title" className="font-semibold text-gray-900 dark:text-white">Diseño{!owner && <span className="ml-2 text-sm font-normal text-gray-600 dark:text-gray-400">(lo cambia el dueño)</span>}</h2>
        <fieldset disabled={!owner} className="min-w-0 space-y-6 disabled:opacity-60">
          <div>
            <p id="shape-label" className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-200">Forma</p>
            <div role="radiogroup" aria-labelledby="shape-label" className="grid grid-cols-3 gap-2">
              {(Object.keys(SHAPE_LABEL) as TagShape[]).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={style.shape === s} onClick={() => set({ shape: s })} className={radio(style.shape === s)}>{SHAPE_LABEL[s]}</button>
              ))}
            </div>
          </div>
          <div>
            <p id="size-label" className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-200">Tamaño</p>
            <div role="radiogroup" aria-labelledby="size-label" className="grid grid-cols-3 gap-2">
              {(Object.keys(SIZE_LABEL) as TagSize[]).map((s) => {
                const d = tagMm(style.shape, s)
                return (
                  <button key={s} type="button" role="radio" aria-checked={style.size === s} onClick={() => set({ size: s })} className={radio(style.size === s)}>
                    {SIZE_LABEL[s]}<span className="block text-xs font-normal tabular-nums opacity-80">{d.w}×{d.h} mm</span>
                  </button>
                )
              })}
            </div>
            <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">Para perros y gatos chicos alcanza la chica. Si se va a gastar (collar de uso diario), mejor mediana o grande: el QR se lee mejor.</p>
          </div>
          <div>
            <p id="colors-label" className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-200">Colores</p>
            <div role="radiogroup" aria-labelledby="colors-label" className="flex flex-wrap gap-2">
              {PRESETS.map((p) => {
                const active = p.fg === style.fg && p.bg === style.bg && p.accent === style.accent
                return (
                  <button key={p.name} type="button" role="radio" aria-checked={active} onClick={() => set({ fg: p.fg, bg: p.bg, accent: p.accent })} className={`inline-flex items-center gap-2 ${radio(active)}`}>
                    <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full ring-2" style={{ background: p.bg, ['--tw-ring-color' as string]: p.accent }}>
                      <span className="h-2 w-2 rounded-sm" style={{ background: p.fg }} />
                    </span>
                    {p.name}
                  </button>
                )
              })}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 min-[480px]:grid-cols-3 min-[480px]:gap-3">
              {([['fg', 'QR y texto'], ['bg', 'Fondo'], ['accent', 'Borde']] as const).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-800 ring-1 ring-gray-200 dark:bg-black/20 dark:text-gray-200 dark:ring-zinc-700">
                  <input type="color" value={style[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<TagStyle>)} className="h-7 w-7 flex-shrink-0 cursor-pointer rounded border-0 bg-transparent p-0" />
                  <span className="min-w-0 truncate">{label}</span>
                </label>
              ))}
            </div>
            <p
              role="status"
              className={`mt-3 flex items-start gap-2 rounded-xl p-3 text-sm ${readability.level === 'ok' ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100' : readability.level === 'warn' ? 'bg-amber-50 text-amber-950 dark:bg-amber-900/20 dark:text-amber-100' : 'bg-red-50 text-red-900 dark:bg-red-900/20 dark:text-red-100'}`}
            >
              {readability.level === 'ok' ? <CheckCircle2 size={18} aria-hidden="true" className="mt-0.5 flex-shrink-0" /> : <AlertTriangle size={18} aria-hidden="true" className="mt-0.5 flex-shrink-0" />}
              {readability.message}
            </p>
          </div>
          <div className="space-y-3">
            <label className="flex items-start gap-3 text-sm text-gray-800 dark:text-gray-200">
              <input type="checkbox" checked={style.backPhone} onChange={(e) => set({ backPhone: e.target.checked })} className="mt-0.5 h-4 w-4 accent-emerald-600" />
              <span><span className="font-semibold">Reverso con teléfonos</span><span className="block text-gray-600 dark:text-gray-400">Por si quien la encuentra no tiene datos o la cámara no la lee. Se imprime al lado del frente para recortar y pegar espalda con espalda.</span></span>
            </label>
            {style.backPhone && (
              <>
                <Field label="Frase del reverso" hint="Hasta 40 letras. Si la dejás vacía dice “Si me encontrás, llamá”.">
                  {(id) => <input id={id} maxLength={40} value={style.backText} onChange={(e) => set({ backText: e.target.value })} className={inputClass} placeholder="Si me encontrás, llamá" />}
                </Field>
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  {phones.length
                    ? <>Teléfonos del reverso: {phones.map((p) => p.phone).join(' y ')}.</>
                    : <>No hay teléfonos para el reverso: cargá el tuyo en <Link to="/perfil" className="font-semibold underline">tu perfil</Link> o un segundo contacto en “Qué ve quien la escanea”.</>}
                </p>
              </>
            )}
          </div>
          {owner && <button type="button" onClick={() => save(DEFAULT_TAG_STYLE)} className="text-sm font-semibold text-gray-600 hover:underline dark:text-gray-400">Volver al diseño original</button>}
        </fieldset>
      </section>

      {/* Plancha para imprimir: frente y reverso juntos, con línea de corte */}
      <div className="print-area hidden print:block">
        <div className="flex flex-wrap gap-6">
          {(printAll ? pets : [pet]).map((p) => {
            const st = p.id === pet.id ? style : readTagStyle(p.tagStyle)
            return (
              <div key={p.id} className="flex break-inside-avoid gap-1">
                <div className="border border-dashed border-gray-400 p-1"><TagSvg side="front" style={st} petName={p.name} url={publicPetUrl(p.id)} /></div>
                {st.backPhone && <div className="border border-dashed border-gray-400 p-1"><TagSvg side="back" style={st} petName={p.name} url={publicPetUrl(p.id)} phones={backPhones(p, ownerPhone)} /></div>}
              </div>
            )
          })}
        </div>
        <p className="mt-6 text-[10px] text-gray-500">Recortá por la línea punteada. Si tiene reverso, pegá las dos caras espalda con espalda. Medidas reales: imprimí al 100% (sin “ajustar a la página”).</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------
// QUÉ VE QUIEN LA ESCANEA
// ---------------------------------------------------------------
function PageSettingsTab({ pet, profile }: { pet: TagPet; profile: { phone: string | null; address: string | null; email: string } }) {
  const queryClient = useQueryClient()
  const owner = pet.access === 'OWNER'
  const linkedClinic = (pet.linkedClinics?.length ?? 0) > 0
  const [f, setF] = useState({
    showPhonePublicly: pet.showPhonePublicly,
    showEmailPublicly: pet.showEmailPublicly,
    showAddressPublicly: pet.showAddressPublicly,
    showClinicPublicly: pet.showClinicPublicly,
    scanAlerts: pet.scanAlerts,
    publicMessage: pet.publicMessage ?? '',
    emergencyName: pet.emergencyName ?? '',
    emergencyPhone: pet.emergencyPhone ?? '',
    lostReward: pet.lostReward ?? '',
  })
  const [saving, setSaving] = useState(false)
  const nothingVisible = !f.showPhonePublicly && !f.showEmailPublicly && !f.emergencyPhone.trim()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api.put(`/pets/${pet.id}/tag-settings`, f)
      await queryClient.invalidateQueries({ queryKey: ['pets'] })
      toast.success('Listo: la placa ya muestra los cambios')
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo guardar'))
    } finally {
      setSaving(false)
    }
  }

  const toggle = (key: keyof typeof f, label: string, detail: React.ReactNode, disabled = false) => (
    <label className={`flex items-start gap-3 rounded-2xl p-3 ring-1 ring-gray-200 dark:ring-zinc-800 ${disabled ? 'opacity-60' : 'cursor-pointer hover:bg-gray-50 dark:hover:bg-zinc-800/50'}`}>
      <input type="checkbox" disabled={disabled} checked={f[key] as boolean} onChange={(e) => setF((s) => ({ ...s, [key]: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-emerald-600" />
      <span className="text-sm"><span className="font-semibold text-gray-900 dark:text-white">{label}</span><span className="block text-gray-600 dark:text-gray-400">{detail}</span></span>
    </label>
  )

  if (!owner) {
    return <p className={`${card} text-gray-700 dark:text-gray-300`}>Lo que muestra la placa lo elige el dueño de {pet.name}. <a href={publicPetUrl(pet.id)} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 underline dark:text-emerald-400">Ver la página</a></p>
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className={`${card} space-y-3`} aria-labelledby="contact-title">
        <h2 id="contact-title" className="font-semibold text-gray-900 dark:text-white">Tus datos de contacto</h2>
        {toggle('showPhonePublicly', 'Mostrar mi teléfono', profile.phone ? <>{profile.phone}. En modo perdida se muestra siempre.</> : <>No cargaste tu teléfono: agregalo en <Link to="/perfil" className="underline">tu perfil</Link>.</>, !profile.phone)}
        {toggle('showEmailPublicly', 'Mostrar mi email', profile.email)}
        {toggle('showAddressPublicly', 'Mostrar mi dirección', profile.address ?? <>No cargaste tu dirección en <Link to="/perfil" className="underline">tu perfil</Link>.</>, !profile.address)}
        {toggle('showClinicPublicly', 'Mostrar su veterinaria', linkedClinic ? `${pet.linkedClinics![0]}: nombre, dirección y teléfono.` : 'Vinculá a tu mascota con una veterinaria de PetHealth (con el código de la clínica) para mostrarla.', !linkedClinic)}
        <p className={`rounded-xl p-3 text-sm ${nothingVisible ? 'bg-amber-50 text-amber-950 dark:bg-amber-900/20 dark:text-amber-100' : 'bg-gray-50 text-gray-700 dark:bg-black/20 dark:text-gray-300'}`}>
          {nothingVisible
            ? 'No se ve ningún dato de contacto: quien la encuentre solo va a poder mandarte un mensaje desde la página (te llega a la campanita y por mail) y compartirte su ubicación.'
            : 'Siempre, aunque ocultes tus datos, quien la encuentre puede mandarte un mensaje desde la página y compartirte su ubicación.'}
        </p>
      </section>

      <section className={`${card} space-y-4`} aria-labelledby="extra-title">
        <h2 id="extra-title" className="font-semibold text-gray-900 dark:text-white">Más información</h2>
        <Field label="Mensaje para quien la encuentre" hint="Se ve siempre. Ej: “Es sorda, no la persigas: se asusta”.">
          {(id) => <textarea id={id} maxLength={300} rows={3} value={f.publicMessage} onChange={(e) => setF((s) => ({ ...s, publicMessage: e.target.value }))} className={inputClass} />}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Segundo contacto">{(id) => <input id={id} maxLength={60} value={f.emergencyName} onChange={(e) => setF((s) => ({ ...s, emergencyName: e.target.value }))} className={inputClass} placeholder="Ej: Marta (vecina)" />}</Field>
          <Field label="Su teléfono">{(id) => <input id={id} type="tel" maxLength={30} value={f.emergencyPhone} onChange={(e) => setF((s) => ({ ...s, emergencyPhone: e.target.value }))} className={inputClass} placeholder="Ej: 342 155 123456" />}</Field>
        </div>
        <Field label="Recompensa (solo en modo perdida)" hint="Ej: “Recompensa: $50.000” o “Se recompensa”.">
          {(id) => <input id={id} maxLength={120} value={f.lostReward} onChange={(e) => setF((s) => ({ ...s, lostReward: e.target.value }))} className={inputClass} />}
        </Field>
        {toggle('scanAlerts', 'Avisarme cada vez que la escaneen', 'Te llega a la campanita y por mail (como mucho uno por hora). En modo perdida te avisamos siempre.')}
      </section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end lg:col-span-2">
        <a href={publicPetUrl(pet.id)} target="_blank" rel="noreferrer" className={secondaryButton}><ExternalLink size={16} aria-hidden="true" /> Ver cómo queda</a>
        <button type="submit" disabled={saving} className={`${primaryButton} px-8`}>{saving ? 'Guardando...' : 'Guardar'}</button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------
// ESCANEOS
// ---------------------------------------------------------------
function ScansTab({ pet }: { pet: TagPet }) {
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery<Scan[]>({ queryKey: ['scans', pet.id], queryFn: async () => (await api.get(`/pets/${pet.id}/scans`)).data })
  const hasUnread = useMemo(() => data?.some((s) => !s.readAt) ?? false, [data])

  // Al mirar la lista, quedan vistos (se marca después de mostrarlos, así se ve cuáles eran nuevos)
  useEffect(() => {
    if (!hasUnread) return
    const t = setTimeout(() => {
      api.post(`/pets/${pet.id}/scans/read`).then(() => queryClient.invalidateQueries({ queryKey: ['scans', 'unread'] })).catch(() => {})
    }, 1500)
    return () => clearTimeout(t)
  }, [hasUnread, pet.id, queryClient])

  if (isLoading) return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando...</p>
  if (!data?.length) {
    return (
      <div className={`${card} text-center`}>
        <ScanLine size={28} aria-hidden="true" className="mx-auto text-emerald-600 dark:text-emerald-400" />
        <p className="mt-2 font-semibold text-gray-900 dark:text-white">Nadie escaneó la placa de {pet.name} todavía</p>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Cuando alguien la escanee vas a ver acá cuándo fue, y la ubicación o el mensaje si te los dejó. Los escaneos tuyos y de tu familia no cuentan.</p>
      </div>
    )
  }
  const fmt = (iso: string) => new Date(iso).toLocaleString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

  return (
    <ul className="space-y-3">
      {data.map((s) => {
        const wa = s.finderPhone ? waLink(s.finderPhone, `Hola${s.finderName ? ` ${s.finderName}` : ''}, soy de la familia de ${pet.name}. Vi tu mensaje en PetHealth.`) : null
        return (
          <li key={s.id} className={`${card} p-5 ${!s.readAt ? 'ring-2 ring-amber-300 dark:ring-amber-700' : ''}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <ScanLine size={16} aria-hidden="true" className="text-emerald-600 dark:text-emerald-400" />
              <span className="font-semibold text-gray-900 dark:text-white">{fmt(s.createdAt)}</span>
              {s.wasLost && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-900/30 dark:text-red-200">En modo perdida</span>}
              {!s.readAt && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">Nuevo</span>}
            </div>
            {s.lat != null && s.lng != null && (
              <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-800 dark:text-gray-200">
                <MapPin size={16} aria-hidden="true" className="text-red-600" />
                Compartió su ubicación{s.accuracy ? ` (precisión aproximada ${Math.round(s.accuracy)} m)` : ''}
                <a href={`https://www.google.com/maps?q=${s.lat},${s.lng}`} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 underline dark:text-emerald-400">Ver en el mapa</a>
              </p>
            )}
            {s.message && (
              <div className="mt-3 rounded-xl bg-gray-50 p-3 text-sm dark:bg-black/20">
                <p className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white"><MessageSquareText size={16} aria-hidden="true" /> Mensaje{s.finderName ? ` de ${s.finderName}` : ''}</p>
                <p className="mt-1 whitespace-pre-line text-gray-800 dark:text-gray-200">{s.message}</p>
                {s.finderPhone && (
                  <p className="mt-2 flex flex-wrap gap-3">
                    <a href={`tel:${s.finderPhone}`} className="font-semibold text-emerald-700 underline dark:text-emerald-400">Llamar al {s.finderPhone}</a>
                    {wa && <a href={wa} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 underline dark:text-emerald-400">WhatsApp</a>}
                  </p>
                )}
              </div>
            )}
            {s.lat == null && !s.message && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Abrió la página, sin dejar ubicación ni mensaje.</p>}
          </li>
        )
      })}
    </ul>
  )
}
