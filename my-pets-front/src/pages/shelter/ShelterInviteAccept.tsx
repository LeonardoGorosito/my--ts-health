import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { HeartHandshake } from 'lucide-react'
import { api } from '../../lib/axios'
import { apiMessage } from '../../lib/clinic'
import { useAuth } from '../../context/AuthContext'
import { AuthTopBar } from '../../components/AuthTopBar'
import { Loader } from '../../components/Loader'
import { Placo } from '../../components/brand/Placo'

// Invitación para sumarse como voluntario a un refugio (/refugio/invitacion/:token)
export function ShelterInviteAccept() {
  const { token } = useParams()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [info, setInfo] = useState<{ shelter: { name: string; city: string; logoUrl: string | null } } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get(`/shelters/invites/${token}`).then((r) => setInfo(r.data)).catch((e) => setError(apiMessage(e, 'La invitación ya se usó o venció.')))
  }, [token])

  if (loading || (!info && !error)) return <Loader text="Cargando..." />
  const here = encodeURIComponent(`/refugio/invitacion/${token}`)

  const accept = async () => {
    setBusy(true)
    try {
      await api.post(`/shelters/invites/${token}/accept`)
      await queryClient.invalidateQueries({ queryKey: ['shelters', 'mine'] })
      toast.success(`¡Ya sos parte de ${info!.shelter.name}!`)
      navigate('/refugio', { replace: true })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo aceptar'))
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black">
      <AuthTopBar />
      <main className="mx-auto flex max-w-md flex-col items-center px-6 pb-12 pt-24 text-center">
        {error || !info ? (
          <>
            <Placo size={110} mood="sad" title="Placo triste" />
            <h1 className="mt-4 font-brand text-2xl font-bold text-gray-900 dark:text-white">Invitación no disponible</h1>
            <p className="mt-2 text-gray-600 dark:text-gray-400">{error}</p>
          </>
        ) : (
          <>
            {info.shelter.logoUrl
              ? <img src={info.shelter.logoUrl} alt="" className="h-20 w-20 rounded-2xl object-cover" />
              : <HeartHandshake size={56} aria-hidden="true" className="text-emerald-600" />}
            <h1 className="mt-4 font-brand text-2xl font-bold text-gray-900 dark:text-white">Te invitan a colaborar con {info.shelter.name}</h1>
            <p className="mt-2 text-gray-600 dark:text-gray-400">{info.shelter.city}. Como voluntario/a vas a poder ver y cargar la ficha de salud de sus animales.</p>
            {user ? (
              <button type="button" onClick={accept} disabled={busy} className="mt-6 w-full rounded-xl bg-emerald-600 px-5 py-3 font-bold text-white hover:bg-emerald-700 disabled:opacity-60">{busy ? 'Sumándote...' : 'Aceptar invitación'}</button>
            ) : (
              <div className="mt-6 w-full space-y-2">
                <Link to={`/register?next=${here}`} className="block w-full rounded-xl bg-emerald-600 px-5 py-3 font-bold text-white hover:bg-emerald-700">Crear cuenta gratis</Link>
                <Link to={`/login?next=${here}`} className="block w-full rounded-xl px-5 py-3 font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-50 dark:text-emerald-300 dark:ring-emerald-900 dark:hover:bg-emerald-900/20">Ya tengo cuenta</Link>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
