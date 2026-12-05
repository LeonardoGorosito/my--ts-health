import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Instagram, Mail, MapPin, MessageCircle, Phone } from 'lucide-react'
import { api } from '../../lib/axios'
import { ageFrom, waLink } from '../../lib/clinic'
import { KIND_LABEL } from '../../lib/shelter'
import type { ShelterKind } from '../../lib/shelter'
import { speciesName } from '../../lib/species'
import { SpeciesIcon } from '../../components/SpeciesIcon'
import { Logo } from '../../components/brand/Logo'
import { Placo } from '../../components/brand/Placo'
import { Loader } from '../../components/Loader'

// ==========================================================
// PÁGINA DE ADOPCIONES DE UN REFUGIO (/adopta/:slug) — pública, solo refugios verificados
// Muestra los animales "En adopción" y "Reservado" y se contacta por WhatsApp al refugio.
// ==========================================================

type Data = {
  shelter: { name: string; kind: ShelterKind; city: string; province: string; phone: string; email: string | null; instagram: string | null; description: string | null; logoUrl: string | null }
  animals: { id: string; name: string; species: string; breed: string | null; gender: string | null; birthDate: string | null; isCastrated: boolean; weight: string | null; profileImageUrl: string | null; adoptionStatus: 'AVAILABLE' | 'RESERVED'; adoptionNotes: string | null }[]
}

export function AdoptPage() {
  const { slug } = useParams()
  const [data, setData] = useState<Data | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    api.get(`/shelters/public/${slug}`).then((r) => setData(r.data)).catch(() => setMissing(true))
  }, [slug])
  useEffect(() => { if (data) document.title = `Adopciones de ${data.shelter.name} - PetHealth` }, [data])

  if (missing) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-gray-50 p-6 text-center dark:bg-black">
        <Placo size={110} mood="sad" title="Placo triste" />
        <h1 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">No encontramos este refugio</h1>
        <p className="text-gray-600 dark:text-gray-400">Puede que el link esté mal o que todavía no esté publicado.</p>
      </main>
    )
  }
  if (!data) return <Loader text="Cargando adopciones..." />
  const { shelter, animals } = data
  const ig = shelter.instagram?.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '')

  return (
    <div className="min-h-screen bg-gray-50 pb-12 dark:bg-black">
      <header className="bg-emerald-700 px-5 py-10 text-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-5 sm:flex-row sm:items-center">
          {shelter.logoUrl && <img src={shelter.logoUrl} alt="" className="h-20 w-20 rounded-2xl bg-white object-cover" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-emerald-100">{KIND_LABEL[shelter.kind]} · verificado por PetHealth</p>
            <h1 className="font-brand text-3xl font-bold sm:text-4xl">Adoptá en {shelter.name}</h1>
            <p className="mt-1 flex items-center gap-1.5 text-emerald-50"><MapPin size={16} aria-hidden="true" /> {shelter.city}, {shelter.province}</p>
          </div>
        </div>
        {shelter.description && <p className="mx-auto mt-5 max-w-5xl whitespace-pre-line text-emerald-50">{shelter.description}</p>}
        <div className="mx-auto mt-5 flex max-w-5xl flex-wrap gap-2 text-sm font-semibold">
          <a href={`tel:${shelter.phone}`} className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 hover:bg-white/25"><Phone size={16} aria-hidden="true" /> {shelter.phone}</a>
          {shelter.email && <a href={`mailto:${shelter.email}`} className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 hover:bg-white/25"><Mail size={16} aria-hidden="true" /> Email</a>}
          {ig && <a href={`https://instagram.com/${ig}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 hover:bg-white/25"><Instagram size={16} aria-hidden="true" /> @{ig}</a>}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pt-8">
        <h2 className="mb-4 font-brand text-2xl font-bold text-gray-900 dark:text-white">{animals.length ? `Buscan familia (${animals.length})` : 'Por ahora no hay animales en adopción'}</h2>
        {animals.length === 0 && <p className="text-gray-600 dark:text-gray-400">Volvé a mirar pronto o escribile al refugio.</p>}
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {animals.map((a) => {
            const wa = waLink(shelter.phone, `¡Hola! Vi a ${a.name} en su página de adopciones de PetHealth y me interesa adoptar.`)
            return (
              <li key={a.id} className="flex flex-col overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="relative aspect-[4/3] bg-emerald-50 dark:bg-emerald-950/40">
                  {a.profileImageUrl
                    ? <img src={a.profileImageUrl} alt={`Foto de ${a.name}`} loading="lazy" className="h-full w-full object-cover" />
                    : <div className="flex h-full items-center justify-center text-emerald-600"><SpeciesIcon species={a.species} size={56} /></div>}
                  {a.adoptionStatus === 'RESERVED' && <span className="absolute left-3 top-3 rounded-full bg-amber-400 px-2.5 py-1 text-xs font-bold text-amber-950">Reservado</span>}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="font-brand text-xl font-bold text-gray-900 dark:text-white">{a.name}</h3>
                  <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                    {[speciesName(a.species, a.gender), a.breed, a.gender, ageFrom(a.birthDate), a.isCastrated ? (a.gender?.toLowerCase().startsWith('h') ? 'castrada' : 'castrado') : null].filter(Boolean).join(' · ')}
                  </p>
                  {a.adoptionNotes && <p className="mt-2 whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">{a.adoptionNotes}</p>}
                  {wa && a.adoptionStatus === 'AVAILABLE' && (
                    <div className="mt-auto pt-4">
                      <a href={wa} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 font-bold text-[#073b1c] hover:bg-[#1fc05a]">
                        <MessageCircle size={18} aria-hidden="true" /> Quiero adoptar a {a.name}
                      </a>
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
        <a href="/" className="mt-12 flex flex-col items-center gap-2 opacity-90 hover:opacity-100">
          <Logo size="sm" />
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">La ficha de salud de cada animal viaja con él a su nueva familia</span>
        </a>
      </main>
    </div>
  )
}
