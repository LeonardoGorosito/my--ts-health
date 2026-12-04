import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import QRCode from 'react-qr-code'
import { BellRing, Share, SquarePlus, X } from 'lucide-react'
import { api } from '../lib/axios'
import { dismiss, enablePush, isDismissed, isInAppBrowser, isIos, isMobile, isPushOnHere, isStandalone, pushSupported, pushWasOn } from '../lib/pwa'

// ==========================================================
// INVITACIÓN A ACTIVAR LOS AVISOS, en el momento en que sirven (decisión del consejo, 2026-12-04):
// Placa QR, tratamiento con hora de toma y al aceptar una invitación familiar. Nunca en "Mis mascotas".
// - Primero nuestra pregunta; el cartel del navegador recién después de "Sí, avisame".
// - "Ahora no" la oculta 14 días en ese lugar.
// - iPhone sin instalar: los pasos para agregarla al inicio. Navegador de Instagram/Facebook: abrir en Chrome/Safari.
// ==========================================================

type Where = 'qr' | 'treatment' | 'invite'
type Prefs = { enabled: boolean }

const COPY: Record<Where, (pet: string) => { title: string; body: string }> = {
  qr: (pet) => ({ title: `Si alguien escanea la placa de ${pet}, ¿cómo te enterás?`, body: 'Activá los avisos y te llega al instante al celular, con la ubicación si quien la encuentra la comparte.' }),
  treatment: () => ({ title: '¿Querés que el celular te avise en cada toma?', body: 'Te llega un aviso a la hora de cada dosis, aunque no tengas PetHealth abierta.' }),
  invite: (pet) => ({ title: `¿Querés enterarte si alguien escanea la placa de ${pet}?`, body: 'Cada persona de la familia activa los avisos en su propio celular.' }),
}

export function EnablePushPrompt({ where, petName = 'tu mascota' }: { where: Where; petName?: string }) {
  const queryClient = useQueryClient()
  const { data: prefs } = useQuery<Prefs>({ queryKey: ['push', 'prefs'], queryFn: async () => (await api.get('/push/prefs')).data, staleTime: 60_000 })
  const [on, setOn] = useState<boolean | null>(null)
  const [hidden, setHidden] = useState(() => isDismissed(where))
  const [busy, setBusy] = useState(false)
  const [permission, setPermission] = useState(() => (typeof Notification === 'undefined' ? 'default' : Notification.permission))

  useEffect(() => { isPushOnHere().then(setOn).catch(() => setOn(false)) }, [])

  if (!prefs?.enabled || on !== false || hidden) return null

  const iosNotInstalled = isIos() && !isStandalone()
  const inApp = isInAppBrowser()
  if (!inApp && !iosNotInstalled && !pushSupported()) return null // navegador sin notificaciones: nada que ofrecer

  const lost = pushWasOn() // estaban activados acá y el navegador dio de baja la suscripción
  const { title, body } = lost
    ? { title: 'Este celular dejó de recibir avisos', body: 'Pasa a veces cuando se borran los datos del navegador o por ahorro de batería. Volvé a activarlos para no perderte un escaneo de la placa.' }
    : COPY[where](petName)

  const activate = async () => {
    setBusy(true)
    try {
      await enablePush()
      setOn(true)
      queryClient.invalidateQueries({ queryKey: ['push', 'prefs'] })
      // Escaneo de ejemplo (o aviso genérico en tratamientos): confirma de punta a punta que llega
      await api.post('/push/test', where === 'treatment' ? {} : { petName }).catch(() => {})
      toast.success('¡Listo! Te mandamos un aviso de prueba')
    } catch (err) {
      setPermission(typeof Notification === 'undefined' ? 'default' : Notification.permission)
      toast.error(err instanceof Error && err.message ? err.message : 'No se pudieron activar los avisos')
    } finally {
      setBusy(false)
    }
  }
  const later = () => { dismiss(where); setHidden(true) }

  return (
    <section aria-label="Avisos al celular" className={`relative rounded-2xl border p-4 pr-11 sm:p-5 sm:pr-12 ${lost ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30' : 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30'}`}>
      <button type="button" onClick={later} aria-label="Ahora no" className="absolute right-2 top-2 rounded-lg p-2 text-gray-600 hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/10">
        <X size={18} aria-hidden="true" />
      </button>
      <div className="flex gap-3">
        <BellRing size={22} aria-hidden="true" className={`mt-0.5 flex-shrink-0 ${lost ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}`} />
        <div className="min-w-0 flex-1 text-sm text-gray-800 dark:text-gray-200">
          <p className="text-base font-semibold text-gray-900 dark:text-white">{title}</p>
          <p className="mt-1">{body}</p>

          {inApp ? (
            <p className="mt-3 font-semibold">Estás dentro de otra app (Instagram, Facebook…), donde los avisos no funcionan. Abrí PetHealth en Chrome o Safari: tocá los tres puntos y elegí “Abrir en el navegador”.</p>
          ) : iosNotInstalled ? (
            <div className="mt-3">
              <p>En iPhone los avisos solo llegan si agregás PetHealth a tu pantalla de inicio:</p>
              <ol className="mt-2 space-y-2">
                <li className="flex items-center gap-2"><span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-white font-bold text-emerald-800 dark:bg-zinc-800 dark:text-emerald-300">1</span><span>En Safari, tocá <Share size={18} aria-label="el botón Compartir" className="inline align-[-3px] text-sky-600" /> <strong>Compartir</strong>.</span></li>
                <li className="flex items-center gap-2"><span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-white font-bold text-emerald-800 dark:bg-zinc-800 dark:text-emerald-300">2</span><span>Elegí <SquarePlus size={18} aria-hidden="true" className="inline align-[-3px]" /> <strong>Agregar a inicio</strong>.</span></li>
                <li className="flex items-center gap-2"><span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-white font-bold text-emerald-800 dark:bg-zinc-800 dark:text-emerald-300">3</span><span>Abrí PetHealth desde el ícono, iniciá sesión (solo esa vez) y activá los avisos acá.</span></li>
              </ol>
            </div>
          ) : permission === 'denied' ? (
            <p className="mt-3">
              Los avisos están bloqueados para PetHealth en este navegador. Para destrabarlos: {isIos()
                ? <>abrí <strong>Ajustes → Notificaciones → PetHealth</strong> y activalas.</>
                : <>tocá el candado (o los tres puntos) junto a la dirección → <strong>Configuración del sitio → Notificaciones → Permitir</strong>, y recargá la página.</>}
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={activate} disabled={busy} className="rounded-xl bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                {busy ? 'Activando...' : lost ? 'Volver a activar' : 'Sí, avisame'}
              </button>
              <button type="button" onClick={later} className="rounded-xl px-4 py-2.5 font-semibold text-gray-700 hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/10">Ahora no</button>
            </div>
          )}

          {/* En la compu: los avisos se activan en este navegador; ofrecer el celular con un QR */}
          {where === 'qr' && !isMobile() && !inApp && (
            <div className="mt-4 flex items-center gap-3 border-t border-black/5 pt-4 dark:border-white/10">
              <div className="rounded-lg bg-white p-1.5"><QRCode value={`${window.location.origin}/app/qr`} size={72} aria-label="Código para abrir la placa QR en el celular" /></div>
              <p className="text-gray-700 dark:text-gray-300">¿Lo querés en el celular? Escaneá este código con la cámara y activalo ahí. Los avisos llegan a cada dispositivo donde los actives.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
