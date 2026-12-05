import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PlayCircle, X } from 'lucide-react'
import { Placo } from './brand/Placo'

// ==========================================================
// Aviso "¿Primera vez?" que lleva a /tutoriales, arriba de /app, /clinica y /refugio.
// Quien lo cierra no lo vuelve a ver en ese navegador (localStorage, una clave por sección).
// ==========================================================

const COPY = {
  duenos: 'Mirá videos cortos con todo lo que podés hacer: la ficha de salud, la placa QR, los avisos y más.',
  veterinarias: 'Mirá cómo usar la agenda, las historias clínicas, la caja y el vínculo con los dueños.',
  refugios: 'Mirá cómo cargar a tus animales, publicarlos en adopción y sumar voluntarios.',
} as const

export function TutorialsHint({ para }: { para: keyof typeof COPY }) {
  const key = `tutoriales-oculto-${para}`
  const [hidden, setHidden] = useState(() => localStorage.getItem(key) === '1')
  if (hidden) return null
  const hide = () => { localStorage.setItem(key, '1'); setHidden(true) }

  return (
    <section aria-labelledby={`tutorials-hint-${para}`} className="relative flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 pr-11 sm:p-5 sm:pr-12 dark:border-emerald-900 dark:bg-emerald-950/30">
      <button type="button" onClick={hide} aria-label="No mostrar de nuevo" className="absolute right-2 top-2 rounded-lg p-2 text-gray-600 hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/10">
        <X size={18} aria-hidden="true" />
      </button>
      <div aria-hidden="true" className="hidden flex-shrink-0 sm:block"><Placo size={56} mood="happy" /></div>
      <div className="min-w-0 flex-1 text-sm text-gray-800 dark:text-gray-200">
        <p id={`tutorials-hint-${para}`} className="text-base font-semibold text-gray-900 dark:text-white">¿Primera vez por acá?</p>
        <p className="mt-1">{COPY[para]}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link to={`/tutoriales?para=${para}`} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-700">
            <PlayCircle size={18} aria-hidden="true" /> Ver tutoriales
          </Link>
          <button type="button" onClick={hide} className="rounded-xl px-4 py-2.5 font-semibold text-gray-700 hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/10">No mostrar de nuevo</button>
        </div>
      </div>
    </section>
  )
}
