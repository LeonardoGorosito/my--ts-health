import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { HeartHandshake } from 'lucide-react'
import { api } from '../lib/axios'
import { ageFrom, apiMessage } from '../lib/clinic'
import { speciesName } from '../lib/species'
import { useAuth } from '../context/AuthContext'
import { SpeciesIcon } from '../components/SpeciesIcon'
import { AuthTopBar } from '../components/AuthTopBar'
import { Loader } from '../components/Loader'
import { Placo } from '../components/brand/Placo'

// ==========================================================
// RECIBIR UNA MASCOTA (/transferir/:token): adopción desde un refugio o alguien que la da
// Sin sesión: muestra a quién vas a recibir y lleva a ingresar o registrarse con vuelta acá.
// ==========================================================

type Preview = {
  pet: { name: string; species: string; breed: string | null; gender: string | null; birthDate: string | null; isCastrated: boolean; profileImageUrl: string | null }
  from: { kind: 'shelter' | 'person'; name: string; logoUrl?: string | null }
}

export function AcceptTransfer() {
  const { token } = useParams()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [data, setData] = useState<Preview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get(`/transfers/${token}`).then((r) => setData(r.data)).catch((e) => setError(apiMessage(e, 'Este link ya se usó o venció.')))
  }, [token])

  if (loading || (!data && !error)) return <Loader text="Cargando..." />
  const here = `/transferir/${token}`

  const accept = async () => {
    setBusy(true)
    try {
      const { data: r } = await api.post(`/transfers/${token}/accept`)
      await queryClient.invalidateQueries({ queryKey: ['pets'] })
      toast.success(`¡${data!.pet.name} ya está en tu cuenta!`)
      navigate(`/app/pets/${r.petId}`, { replace: true })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo completar'))
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black">
      <AuthTopBar />
      <main className="mx-auto flex max-w-md flex-col items-center px-6 pb-10 pt-24 text-center">
        {error || !data ? (
          <>
            <Placo size={110} mood="sad" title="Placo triste" />
            <h1 className="mt-4 font-brand text-2xl font-bold text-gray-900 dark:text-white">Este link no está disponible</h1>
            <p className="mt-2 text-gray-600 dark:text-gray-400">{error}</p>
          </>
        ) : (
          <>
            <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-emerald-50 text-emerald-600 shadow-xl dark:border-zinc-900 dark:bg-emerald-950/40">
              {data.pet.profileImageUrl ? <img src={data.pet.profileImageUrl} alt={`Foto de ${data.pet.name}`} className="h-full w-full object-cover" /> : <SpeciesIcon species={data.pet.species} size={52} />}
            </div>
            <p className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300"><HeartHandshake size={16} aria-hidden="true" /> {data.from.kind === 'shelter' ? `Adopción desde ${data.from.name}` : `${data.from.name} te pasa a su mascota`}</p>
            <h1 className="mt-1 font-brand text-3xl font-bold text-gray-900 dark:text-white">{data.pet.name}</h1>
            <p className="text-gray-600 dark:text-gray-400">{[speciesName(data.pet.species, data.pet.gender), data.pet.breed, data.pet.gender, ageFrom(data.pet.birthDate)].filter(Boolean).join(' · ')}</p>
            <p className="mt-5 text-gray-700 dark:text-gray-300">Vas a recibir su ficha completa: vacunas, castración, historial, peso y tratamientos. Su placa QR sigue funcionando con tus datos de contacto.</p>

            {user ? (
              <button type="button" onClick={accept} disabled={busy} className="mt-6 w-full rounded-xl bg-emerald-600 px-5 py-3 font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
                {busy ? 'Recibiendo...' : `Recibir a ${data.pet.name} en mi cuenta`}
              </button>
            ) : (
              <div className="mt-6 w-full space-y-2">
                <Link to={`/register?next=${encodeURIComponent(here)}`} className="block w-full rounded-xl bg-emerald-600 px-5 py-3 font-bold text-white hover:bg-emerald-700">Crear cuenta gratis</Link>
                <Link to={`/login?next=${encodeURIComponent(here)}`} className="block w-full rounded-xl px-5 py-3 font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-50 dark:text-emerald-300 dark:ring-emerald-900 dark:hover:bg-emerald-900/20">Ya tengo cuenta</Link>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
