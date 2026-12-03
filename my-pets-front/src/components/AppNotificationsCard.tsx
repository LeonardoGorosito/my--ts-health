import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BellRing, Download, Smartphone } from 'lucide-react'
import { api } from '../lib/axios'
import { disablePush, enablePush, isIos, isPushOnHere, isStandalone, pushSupported, useInstallPrompt } from '../lib/pwa'

// Configuración: instalar la app y notificaciones al celular (en este dispositivo y qué tipos)
type Prefs = { pushScans: boolean; pushReminders: boolean; pushDoses: boolean; pushAppointments: boolean; devices: number; enabled: boolean }

const TYPES: { key: keyof Omit<Prefs, 'devices' | 'enabled'>; label: string; detail: string }[] = [
  { key: 'pushScans', label: 'Escaneos de la placa QR', detail: 'Al instante, con la ubicación o el mensaje si te los dejan.' },
  { key: 'pushDoses', label: 'Tomas de tratamientos', detail: 'A la hora de cada dosis (si cargaste la hora de la primera toma).' },
  { key: 'pushReminders', label: 'Vacunas y desparasitaciones', detail: 'Cuando vencen en los próximos 7 días.' },
  { key: 'pushAppointments', label: 'Turnos en la veterinaria', detail: 'El día anterior, si tu mascota está vinculada a una clínica.' },
]

export function AppNotificationsCard() {
  const queryClient = useQueryClient()
  const { canInstall, install } = useInstallPrompt()
  const installed = isStandalone()
  const ios = isIos()
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: prefs } = useQuery<Prefs>({ queryKey: ['push', 'prefs'], queryFn: async () => (await api.get('/push/prefs')).data })

  useEffect(() => { isPushOnHere().then(setOn).catch(() => setOn(false)) }, [])

  // En iPhone las notificaciones web solo andan con la app agregada a la pantalla de inicio
  const needsInstallFirst = ios && !installed
  const supported = pushSupported()

  const toggleDevice = async () => {
    setBusy(true)
    try {
      if (on) { await disablePush(); setOn(false); toast.success('Notificaciones desactivadas en este dispositivo') }
      else { await enablePush(); setOn(true); toast.success('Notificaciones activadas en este dispositivo') }
      queryClient.invalidateQueries({ queryKey: ['push', 'prefs'] })
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : 'No se pudieron activar las notificaciones')
    } finally {
      setBusy(false)
    }
  }

  const setType = async (key: (typeof TYPES)[number]['key'], value: boolean) => {
    if (!prefs) return
    const next = { pushScans: prefs.pushScans, pushReminders: prefs.pushReminders, pushDoses: prefs.pushDoses, pushAppointments: prefs.pushAppointments, [key]: value }
    queryClient.setQueryData(['push', 'prefs'], { ...prefs, [key]: value })
    try { await api.put('/push/prefs', next) } catch { toast.error('No se pudo guardar'); queryClient.invalidateQueries({ queryKey: ['push', 'prefs'] }) }
  }

  const test = async () => {
    try {
      const { data } = await api.post<{ delivered: number }>('/push/test')
      if (data.delivered) toast.success('Te mandamos una notificación de prueba')
      else toast.error('No llegó a ningún dispositivo. Volvé a activar las notificaciones.')
    } catch { toast.error('No se pudo mandar la prueba') }
  }

  const switchClass = (checked: boolean) => `relative inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${checked ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-zinc-700'}`
  const knob = (checked: boolean) => `inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`

  return (
    <section aria-labelledby="app-title" className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 space-y-6">
      {/* Instalar */}
      <div className="flex gap-3">
        <Smartphone className="mt-0.5 flex-shrink-0 text-emerald-600" size={22} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="app-title" className="text-lg font-semibold text-gray-800 dark:text-white">App en tu celular</h2>
          {installed ? (
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Estás usando PetHealth instalada. 🎉</p>
          ) : canInstall ? (
            <>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Instalala para abrirla desde tu pantalla de inicio como cualquier app.</p>
              <button type="button" onClick={() => install().then((ok) => ok && toast.success('¡PetHealth instalada!'))} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
                <Download size={16} aria-hidden="true" /> Instalar PetHealth
              </button>
            </>
          ) : ios ? (
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">En iPhone: abrí esta página en <strong>Safari</strong>, tocá <strong>Compartir</strong> (el cuadrado con la flecha) y elegí <strong>“Agregar a inicio”</strong>.</p>
          ) : (
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Desde el menú del navegador elegí <strong>“Instalar app”</strong> o <strong>“Agregar a la pantalla de inicio”</strong>.</p>
          )}
        </div>
      </div>

      {/* Notificaciones en este dispositivo */}
      <div className="flex gap-3 border-t border-gray-100 pt-6 dark:border-zinc-800">
        <BellRing className="mt-0.5 flex-shrink-0 text-emerald-600" size={22} aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 id="push-device-label" className="text-lg font-semibold text-gray-800 dark:text-white">Notificaciones en este dispositivo</h3>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                {prefs && !prefs.enabled
                  ? 'Las notificaciones todavía no están disponibles.'
                  : needsInstallFirst
                    ? 'En iPhone primero tenés que agregar PetHealth a la pantalla de inicio (ver arriba) y abrirla desde ahí.'
                    : !supported
                      ? 'Este navegador no permite notificaciones. Probá con Chrome, Edge, Firefox o Safari actualizado.'
                      : 'Te avisamos en el celular o la compu aunque no tengas PetHealth abierta. Activalo en cada dispositivo donde quieras recibirlas.'}
              </p>
            </div>
            {supported && !needsInstallFirst && prefs?.enabled !== false && (
              <button type="button" role="switch" aria-checked={!!on} aria-labelledby="push-device-label" disabled={busy || on === null} onClick={toggleDevice} className={switchClass(!!on)}>
                <span className={knob(!!on)} />
              </button>
            )}
          </div>

          {prefs && prefs.devices > 0 && (
            <fieldset className="min-w-0 space-y-3">
              <legend className="mb-1 text-sm font-semibold text-gray-800 dark:text-gray-200">Qué te avisamos <span className="font-normal text-gray-600 dark:text-gray-400">(en todos tus dispositivos)</span></legend>
              {TYPES.map((t) => (
                <div key={t.key} className="flex items-start justify-between gap-4">
                  <div className="text-sm">
                    <p id={`push-${t.key}`} className="font-semibold text-gray-900 dark:text-white">{t.label}</p>
                    <p className="text-gray-600 dark:text-gray-400">{t.detail}</p>
                  </div>
                  <button type="button" role="switch" aria-checked={prefs[t.key]} aria-labelledby={`push-${t.key}`} onClick={() => setType(t.key, !prefs[t.key])} className={switchClass(prefs[t.key])}>
                    <span className={knob(prefs[t.key])} />
                  </button>
                </div>
              ))}
              {on && <button type="button" onClick={test} className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Mandarme una notificación de prueba</button>}
            </fieldset>
          )}
        </div>
      </div>
    </section>
  )
}
