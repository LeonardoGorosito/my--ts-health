import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import { useParams } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { AlertCircle, Gift, Hospital, Info, Loader2, Mail, MapPin, MessageCircle, Phone, Send, Siren, User } from 'lucide-react'
import { api } from '../../lib/axios'
import { waLink } from '../../lib/clinic'
import { breedOrDefault } from '../../lib/species'
import { SpeciesIcon } from '../../components/SpeciesIcon'
import { Logo } from '../../components/brand/Logo'
import { Placo } from '../../components/brand/Placo'

// ==========================================================
// PÁGINA DE LA PLACA QR (/public/pet/:id) — sin login
// Muestra solo lo que el dueño habilitó. Al abrirla se le avisa a la familia (sin datos de
// quien escanea). La ubicación y el mensaje solo se mandan si la persona toca el botón.
// Backend: my-pet-api/src/routes/tag.ts
// ==========================================================

interface PublicPet {
  id: string
  name: string
  species: string
  breed: string | null
  gender: string | null
  specialNeeds: string | null
  profileImageUrl: string | null
  bannerImageUrl: string | null
  isLost: boolean
  lostSince: string | null
  lostMessage: string | null
  lostReward: string | null
  publicMessage: string | null
  owner: { name: string; email: string | null; phone: string | null; address: string | null }
  emergency: { name: string | null; phone: string } | null
  clinic: { name: string; phone: string; address: string; city: string } | null
}

type Status = { kind: 'idle' | 'busy' | 'ok' | 'error'; text: string }
const SCAN_KEY = (id: string) => `tag-scan-${id}`
const errorText = (e: unknown, fallback: string) => (isAxiosError(e) && e.response?.data?.message) || fallback

export function PublicPetProfile() {
  const { id } = useParams()
  const [pet, setPet] = useState<PublicPet | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading')
  const scanToken = useRef<string | null>(null)
  const scanPromise = useRef<Promise<string | null> | null>(null)
  const [own, setOwn] = useState(false)

  useEffect(() => {
    api.get(`/pets/public/${id}`)
      .then((res) => { setPet(res.data); setState('ok') })
      .catch(() => setState('missing'))
  }, [id])

  // Registra el escaneo (una vez cada 30 minutos por navegador, para no avisar de más al recargar)
  useEffect(() => {
    if (!id) return
    try {
      const saved = JSON.parse(sessionStorage.getItem(SCAN_KEY(id)) ?? 'null') as { token: string; at: number } | null
      if (saved && Date.now() - saved.at < 30 * 60_000) { scanToken.current = saved.token; return }
    } catch { /* sin almacenamiento: registramos igual */ }
    scanPromise.current = api.post(`/pets/public/${id}/scan`)
      .then((res) => {
        if (res.data.own) { setOwn(true); return null }
        scanToken.current = res.data.token
        try { sessionStorage.setItem(SCAN_KEY(id), JSON.stringify({ token: res.data.token, at: Date.now() })) } catch { /* nada */ }
        return res.data.token as string
      })
      .catch(() => null)
  }, [id])

  const getToken = async () => scanToken.current ?? (await scanPromise.current) ?? null

  useEffect(() => {
    if (pet) document.title = pet.isLost ? `¡${pet.name} está perdido/a! - PetHealth` : `${pet.name} - PetHealth`
  }, [pet])

  if (state === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-black" aria-busy="true">
        <p className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400"><Loader2 size={20} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Cargando datos...</p>
      </main>
    )
  }
  if (!pet) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-gray-50 p-6 text-center dark:bg-black">
        <Placo size={120} mood="sad" className="mb-4" title="Placo triste: no encontramos la mascota" />
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">Mascota no encontrada</h1>
        <p className="mt-2 text-gray-600 dark:text-gray-400">Este código QR ya no es válido o la mascota fue eliminada.</p>
      </main>
    )
  }

  const female = pet.gender?.toLowerCase().startsWith('h')
  const lostWord = female ? 'perdida' : 'perdido'
  const ownerWa = pet.owner.phone ? waLink(pet.owner.phone, `¡Hola ${pet.owner.name}! Encontré a ${pet.name}.`) : null
  const anyContact = pet.owner.phone || pet.owner.email || pet.emergency

  return (
    <div className="min-h-screen bg-gray-50 pb-12 dark:bg-black">
      {own && (
        <p className="bg-emerald-700 px-4 py-2 text-center text-sm font-semibold text-white">
          Estás viendo la placa de tu mascota: tus visitas no cuentan como escaneos ni generan avisos.
        </p>
      )}

      {/* PERDIDA: es lo primero que tiene que ver quien escanea */}
      {pet.isLost && (
        <section role="alert" aria-labelledby="lost-title" className="bg-red-700 px-5 py-7 text-white">
          <div className="mx-auto max-w-md text-center">
            <h2 id="lost-title" className="flex items-center justify-center gap-2 text-2xl font-black uppercase tracking-wide">
              <Siren size={28} aria-hidden="true" /> ¡Estoy {lostWord}!
            </h2>
            <p className="mt-2 font-medium text-red-50">
              Si me encontraste, avisale a mi familia.
              {pet.lostSince && <> Me perdí el <strong>{new Date(pet.lostSince).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })}</strong>.</>}
            </p>
            {pet.lostReward && (
              <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 font-bold text-red-800"><Gift size={18} aria-hidden="true" /> {pet.lostReward}</p>
            )}
            {pet.lostMessage && <p className="mt-4 whitespace-pre-line rounded-xl bg-white/10 p-4 text-left">{pet.lostMessage}</p>}
            <div className="mt-5 grid gap-3">
              {pet.owner.phone && (
                <div className="grid grid-cols-2 gap-3">
                  <a href={`tel:${pet.owner.phone}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white font-black uppercase tracking-wide text-red-800">
                    <Phone size={18} aria-hidden="true" /> Llamar
                  </a>
                  {ownerWa && (
                    <a href={ownerWa} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] font-black uppercase tracking-wide text-[#073b1c]">
                      <MessageCircle size={18} aria-hidden="true" /> WhatsApp
                    </a>
                  )}
                </div>
              )}
              <ShareLocation getToken={getToken} disabled={own} variant="lost" petName={pet.name} />
            </div>
          </div>
        </section>
      )}

      {/* Portada y foto */}
      <div className="relative h-52 bg-cover bg-center sm:h-64" style={{ backgroundImage: pet.bannerImageUrl ? `url(${pet.bannerImageUrl})` : undefined }}>
        {!pet.bannerImageUrl && <div className="absolute inset-0 bg-gradient-to-b from-emerald-500 to-emerald-800" />}
        <div className="absolute -bottom-16 left-0 right-0 flex justify-center">
          <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-white shadow-xl dark:border-zinc-900 dark:bg-zinc-900">
            {pet.profileImageUrl
              ? <img src={pet.profileImageUrl} alt={`Foto de ${pet.name}`} className="h-full w-full object-cover" />
              : <SpeciesIcon species={pet.species} size={48} className="text-emerald-600" />}
          </div>
        </div>
      </div>

      <main className="mx-auto mt-20 max-w-md space-y-5 px-5">
        <header className="text-center">
          <h1 className="font-brand text-4xl font-bold text-gray-900 dark:text-white">{pet.name}</h1>
          <p className="mt-1 font-semibold text-emerald-800 dark:text-emerald-300">
            {[breedOrDefault(pet.breed, pet.species, pet.gender), pet.gender].filter(Boolean).join(' · ')}
          </p>
        </header>

        {pet.publicMessage && (
          <section aria-label="Mensaje de la familia" className="flex gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
            <Info size={20} aria-hidden="true" className="mt-0.5 flex-shrink-0" />
            <p className="whitespace-pre-line">{pet.publicMessage}</p>
          </section>
        )}

        {pet.specialNeeds && (
          <section aria-labelledby="medical-title" className="rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-red-950 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100">
            <h2 id="medical-title" className="flex items-center gap-2 font-bold"><AlertCircle size={20} aria-hidden="true" /> Atención médica</h2>
            <p className="mt-1 leading-relaxed">{pet.specialNeeds}</p>
          </section>
        )}

        <section aria-labelledby="contact-title" className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h2 id="contact-title" className="mb-4 font-bold text-gray-900 dark:text-white">Contacto de la familia</h2>
          <ul className="space-y-4">
            <ContactRow icon={<User size={20} />} label="Familia" value={pet.owner.name} />
            {pet.owner.phone && (
              <ContactRow icon={<Phone size={20} />} label="Teléfono" value={<a href={`tel:${pet.owner.phone}`} className="underline decoration-emerald-600 underline-offset-4">{pet.owner.phone}</a>} />
            )}
            {pet.owner.email && (
              <ContactRow icon={<Mail size={20} />} label="Email" value={<a href={`mailto:${pet.owner.email}?subject=${encodeURIComponent(`Encontré a ${pet.name}`)}`} className="break-all underline decoration-emerald-600 underline-offset-4">{pet.owner.email}</a>} />
            )}
            {pet.owner.address && <ContactRow icon={<MapPin size={20} />} label="Dirección" value={pet.owner.address} />}
            {pet.emergency && (
              <ContactRow
                icon={<Phone size={20} />}
                label={pet.emergency.name ? `Otro contacto: ${pet.emergency.name}` : 'Otro contacto'}
                value={<a href={`tel:${pet.emergency.phone}`} className="underline decoration-emerald-600 underline-offset-4">{pet.emergency.phone}</a>}
              />
            )}
          </ul>
          {!pet.isLost && ownerWa && (
            <a href={ownerWa} target="_blank" rel="noreferrer" className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] font-bold text-[#073b1c] hover:bg-[#1fc05a]">
              <MessageCircle size={18} aria-hidden="true" /> Enviar WhatsApp
            </a>
          )}
          {!anyContact && <p className="mt-4 text-sm text-gray-700 dark:text-gray-300">La familia prefiere no mostrar sus datos. Podés escribirle desde acá abajo y le llega al instante.</p>}
        </section>

        {pet.clinic && (
          <section aria-labelledby="clinic-title" className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 id="clinic-title" className="flex items-center gap-2 font-bold text-gray-900 dark:text-white"><Hospital size={20} aria-hidden="true" className="text-emerald-700 dark:text-emerald-400" /> Su veterinaria</h2>
            <p className="mt-2 font-semibold text-gray-900 dark:text-white">{pet.clinic.name}</p>
            <p className="text-gray-700 dark:text-gray-300">{pet.clinic.address}, {pet.clinic.city}</p>
            <a href={`tel:${pet.clinic.phone}`} className="mt-1 inline-block font-semibold text-emerald-800 underline underline-offset-4 dark:text-emerald-300">{pet.clinic.phone}</a>
          </section>
        )}

        <section aria-labelledby="found-title" className="space-y-4 rounded-3xl border border-gray-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h2 id="found-title" className="font-bold text-gray-900 dark:text-white">¿Encontraste a {pet.name}?</h2>
          {!pet.isLost && <ShareLocation getToken={getToken} disabled={own} variant="normal" petName={pet.name} />}
          <MessageForm getToken={getToken} disabled={own} petName={pet.name} />
        </section>

        <p className="text-center text-xs leading-relaxed text-gray-600 dark:text-gray-400">
          Al abrir esta página le avisamos a la familia que alguien escaneó la placa, sin ningún dato tuyo. Tu ubicación y tu mensaje solo se mandan si tocás el botón.
        </p>

        <a href="/" className="flex flex-col items-center gap-2 pt-4 opacity-90 hover:opacity-100">
          <Logo size="sm" />
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Historia clínica y placa QR para tu mascota</span>
        </a>
      </main>
    </div>
  )
}

function ContactRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <li className="flex items-center gap-4">
      <span aria-hidden="true" className="flex-shrink-0 rounded-full bg-emerald-50 p-3 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm text-gray-600 dark:text-gray-400">{label}</span>
        <span className="block font-semibold text-gray-900 dark:text-white">{value}</span>
      </span>
    </li>
  )
}

// Compartir la ubicación: solo al tocar el botón, con el permiso del navegador
function ShareLocation({ getToken, disabled, variant, petName }: { getToken: () => Promise<string | null>; disabled: boolean; variant: 'lost' | 'normal'; petName: string }) {
  const { id } = useParams()
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: '' })

  const share = () => {
    if (!('geolocation' in navigator)) return setStatus({ kind: 'error', text: 'Tu navegador no permite compartir la ubicación. Podés escribir dónde estás en el mensaje de abajo.' })
    setStatus({ kind: 'busy', text: 'Buscando tu ubicación...' })
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const token = await getToken()
        if (!token) return setStatus({ kind: 'error', text: 'No pudimos registrar la visita. Recargá la página e intentá de nuevo.' })
        try {
          await api.post(`/pets/public/${id}/scan/${token}/location`, { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy })
          setStatus({ kind: 'ok', text: `¡Gracias! La familia de ${petName} ya recibió tu ubicación.` })
        } catch (e) {
          setStatus({ kind: 'error', text: errorText(e, 'No se pudo enviar la ubicación. Probá de nuevo.') })
        }
      },
      (err) => setStatus({
        kind: 'error',
        text: err.code === err.PERMISSION_DENIED
          ? 'No diste permiso para usar la ubicación. Podés habilitarlo en la configuración del navegador o escribir dónde estás en el mensaje.'
          : 'No pudimos obtener tu ubicación. Probá de nuevo o escribí dónde estás en el mensaje.',
      }),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    )
  }

  const lost = variant === 'lost'
  return (
    <div>
      <button
        type="button"
        onClick={share}
        disabled={disabled || status.kind === 'busy' || status.kind === 'ok'}
        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 font-bold disabled:opacity-60 ${lost ? 'bg-white text-red-800 ring-2 ring-white/60 hover:bg-red-50' : 'bg-emerald-700 text-white hover:bg-emerald-800'}`}
      >
        {status.kind === 'busy' ? <Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <MapPin size={18} aria-hidden="true" />}
        {status.kind === 'ok' ? 'Ubicación enviada' : 'Compartir dónde estoy'}
      </button>
      <p aria-live="polite" className={`mt-2 text-sm ${lost ? 'text-red-50' : status.kind === 'error' ? 'text-red-800 dark:text-red-300' : 'text-gray-700 dark:text-gray-300'}`}>
        {status.text || (lost ? 'Le llega a la familia con un link al mapa.' : '')}
      </p>
    </div>
  )
}

function MessageForm({ getToken, disabled, petName }: { getToken: () => Promise<string | null>; disabled: boolean; petName: string }) {
  const { id } = useParams()
  const [f, setF] = useState({ message: '', finderName: '', finderPhone: '' })
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: '' })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (f.message.trim().length < 3) return setStatus({ kind: 'error', text: 'Escribí un mensaje.' })
    setStatus({ kind: 'busy', text: 'Enviando...' })
    const token = await getToken()
    if (!token) return setStatus({ kind: 'error', text: 'No pudimos registrar la visita. Recargá la página e intentá de nuevo.' })
    try {
      await api.post(`/pets/public/${id}/scan/${token}/message`, f)
      setStatus({ kind: 'ok', text: `¡Mensaje enviado! La familia de ${petName} ya lo recibió.` })
      setF({ message: '', finderName: '', finderPhone: '' })
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err, 'No se pudo enviar. Probá de nuevo.') })
    }
  }

  const input = 'w-full rounded-xl border border-gray-300 bg-white px-3.5 py-3 text-base text-gray-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white'
  return (
    <form onSubmit={submit} className="space-y-3" aria-describedby="msg-help">
      <p id="msg-help" className="text-sm text-gray-700 dark:text-gray-300">Dejale un mensaje a la familia: dónde está, cómo está, cómo contactarte.</p>
      <div>
        <label htmlFor="msg-text" className="mb-1 block text-sm font-semibold text-gray-800 dark:text-gray-200">Mensaje</label>
        <textarea id="msg-text" required rows={3} maxLength={800} value={f.message} onChange={(e) => setF((s) => ({ ...s, message: e.target.value }))} className={input} placeholder={`Ej: Encontré a ${petName} en la plaza, está bien.`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="msg-name" className="mb-1 block text-sm font-semibold text-gray-800 dark:text-gray-200">Tu nombre <span className="font-normal text-gray-600 dark:text-gray-400">(opcional)</span></label>
          <input id="msg-name" autoComplete="name" maxLength={60} value={f.finderName} onChange={(e) => setF((s) => ({ ...s, finderName: e.target.value }))} className={input} />
        </div>
        <div>
          <label htmlFor="msg-phone" className="mb-1 block text-sm font-semibold text-gray-800 dark:text-gray-200">Tu teléfono <span className="font-normal text-gray-600 dark:text-gray-400">(opcional)</span></label>
          <input id="msg-phone" type="tel" autoComplete="tel" maxLength={30} value={f.finderPhone} onChange={(e) => setF((s) => ({ ...s, finderPhone: e.target.value }))} className={input} />
        </div>
      </div>
      <button type="submit" disabled={disabled || status.kind === 'busy'} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gray-900 px-4 font-bold text-white hover:bg-gray-800 disabled:opacity-60 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100">
        <Send size={18} aria-hidden="true" /> Enviar mensaje
      </button>
      <p aria-live="polite" className={`text-sm ${status.kind === 'error' ? 'text-red-800 dark:text-red-300' : status.kind === 'ok' ? 'font-semibold text-emerald-800 dark:text-emerald-300' : 'text-gray-700 dark:text-gray-300'}`}>{status.text}</p>
    </form>
  )
}
