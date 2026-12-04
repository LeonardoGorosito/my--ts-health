import { useSyncExternalStore } from 'react'
import { api } from './axios'

// ==========================================================
// APP INSTALABLE Y NOTIFICACIONES AL CELULAR
// - public/manifest.webmanifest + public/sw.js (el service worker solo muestra notificaciones)
// - API: /push/* (my-pet-api/src/routes/push.ts)
// Se importa en main.tsx: el aviso de instalación (beforeinstallprompt) llega una sola vez y temprano.
// ==========================================================

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let installPrompt: InstallPrompt | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // lo mostramos nosotros con el botón "Instalar"
    installPrompt = e as InstallPrompt
    emit()
  })
  window.addEventListener('appinstalled', () => { installPrompt = null; emit() })
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
  }
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

// Navegador interno de otra app (Instagram, Facebook, TikTok, WebView de Android): ahí no se puede
// instalar ni recibir avisos. shortcut: lista por user agent, sumar apps si aparecen otras
export const isInAppBrowser = () => /Instagram|FBAN|FBAV|FB_IAB|TikTok|Line\/|; wv\)/i.test(navigator.userAgent)
export const isMobile = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || isIos()

// Marca en este dispositivo: "acá los avisos estuvieron activados". Si sigue la marca pero ya no hay
// suscripción, el navegador la dio de baja y hay que avisar que este celular dejó de recibir.
const WAS_ON = 'push-was-on'
const store = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } },
  del: (k: string) => { try { localStorage.removeItem(k) } catch { /* sin almacenamiento */ } },
}
export const pushWasOn = () => store.get(WAS_ON) === '1'

// "Ahora no": no volver a ofrecer en ese lugar por 14 días
const DISMISS_DAYS = 14
export const isDismissed = (where: string) => Number(store.get(`push-ahora-no-${where}`) ?? 0) > Date.now()
export const dismiss = (where: string) => store.set(`push-ahora-no-${where}`, String(Date.now() + DISMISS_DAYS * 86_400_000))

// Hook: ¿se puede mostrar el diálogo de instalación del navegador?
export function useInstallPrompt() {
  const canInstall = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => !!installPrompt)
  const install = async () => {
    if (!installPrompt) return false
    await installPrompt.prompt()
    const { outcome } = await installPrompt.userChoice
    installPrompt = null
    emit()
    return outcome === 'accepted'
  }
  return { canInstall, install }
}

// ---------- Notificaciones ----------
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function currentSubscription() {
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

export async function isPushOnHere() {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  return !!(await currentSubscription())
}

const toUint8 = (base64: string) => {
  const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

// Pide permiso, suscribe este dispositivo y lo registra en el API. Tira un Error con un texto para mostrar.
export async function enablePush() {
  if (!pushSupported()) throw new Error('Este navegador no permite notificaciones.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('No diste permiso para las notificaciones. Podés habilitarlo desde la configuración del navegador (el candado junto a la dirección).')
  const { data } = await api.get<{ key: string }>('/push/key')
  // Algunos navegadores se quedan colgados acá (sin servicio de avisos): cortamos a los 20 s con un mensaje claro
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No pudimos conectar con el servicio de avisos de este navegador. Probá de nuevo en un rato o con otro navegador.')), 20_000))
  const sub = await Promise.race([(async () => {
    const reg = await navigator.serviceWorker.ready
    return (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8(data.key) }))
  })(), timeout])
  await api.post('/push/subscribe', sub.toJSON())
  store.set(WAS_ON, '1')
}

// Primero da de baja en el navegador: aunque el aviso al API falle (por ejemplo al cerrar sesión),
// el próximo envío recibe 410 y el API borra la suscripción.
export async function disablePush() {
  store.del(WAS_ON) // la apagó la persona: no es "dejó de recibir"
  if (!pushSupported()) return
  const sub = await currentSubscription()
  if (!sub) return
  await sub.unsubscribe()
  await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {})
}
