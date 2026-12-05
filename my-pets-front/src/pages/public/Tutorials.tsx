import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PlayCircle } from 'lucide-react'
import { AUDIENCE_LABEL, TUTORIALS } from '../../lib/tutorials'
import type { Audience, Tutorial } from '../../lib/tutorials'
import { AuthTopBar } from '../../components/AuthTopBar'
import { Placo } from '../../components/brand/Placo'

// ==========================================================
// TUTORIALES (/tutoriales?para=duenos|veterinarias|refugios) — pública, sirve de "link en la bio"
// Contenido en src/lib/tutorials.ts (videos de YouTube no listados + pasos escritos).
// ==========================================================

const PARAM: Record<Audience, string> = { owner: 'duenos', vet: 'veterinarias', shelter: 'refugios' }
const fromParam = (v: string | null): Audience => (Object.entries(PARAM).find(([, p]) => p === v)?.[0] as Audience) ?? 'owner'

function Video({ t }: { t: Tutorial }) {
  if (!t.youtubeId) {
    return (
      <div className="flex aspect-[9/16] w-full flex-col items-center justify-center gap-3 rounded-2xl bg-emerald-50 p-6 text-center dark:bg-emerald-950/40">
        <Placo size={80} mood="happy" title="Placo" />
        <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">Video en preparación</p>
        <p className="text-xs text-emerald-800 dark:text-emerald-300">Mientras tanto, seguí los pasos.</p>
      </div>
    )
  }
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${t.youtubeId}?rel=0&modestbranding=1`}
      title={t.title}
      loading="lazy"
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
      allowFullScreen
      className="aspect-[9/16] w-full rounded-2xl bg-black"
    />
  )
}

export function Tutorials() {
  const [params, setParams] = useSearchParams()
  const audience = fromParam(params.get('para'))
  const list = TUTORIALS.filter((t) => t.audience === audience)
  const full = list.find((t) => t.full)
  const reels = list.filter((t) => !t.full)

  useEffect(() => { document.title = `Tutoriales para ${AUDIENCE_LABEL[audience].toLowerCase()} - PetHealth` }, [audience])

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black">
      <AuthTopBar />
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-24">
        <header className="max-w-2xl">
          <h1 className="font-brand text-4xl font-bold tracking-tight text-gray-900 dark:text-white">Tutoriales</h1>
          <p className="mt-2 text-gray-600 dark:text-gray-400">Videos cortos para aprender a usar PetHealth, con los pasos escritos por si preferís leer.</p>
        </header>

        <div role="tablist" aria-label="Para quién" className="mt-6 inline-flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
          {(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => (
            <button key={a} role="tab" type="button" aria-selected={audience === a} aria-controls="tutorials-panel" onClick={() => setParams({ para: PARAM[a] }, { replace: true })}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${audience === a ? 'bg-white text-emerald-800 shadow-sm dark:bg-zinc-900 dark:text-emerald-300' : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'}`}>
              {AUDIENCE_LABEL[a]}
            </button>
          ))}
        </div>

        <div id="tutorials-panel" role="tabpanel" className="mt-8 space-y-10">
          {full && (
            <section aria-labelledby={`t-${full.id}`} className="grid gap-6 rounded-3xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] dark:border-zinc-800 dark:bg-zinc-900">
              <Video t={full} />
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400"><PlayCircle size={16} aria-hidden="true" /> Tutorial completo</p>
                <h2 id={`t-${full.id}`} className="mt-1 font-brand text-2xl font-bold text-gray-900 dark:text-white">{full.title}</h2>
                <p className="mt-2 text-gray-700 dark:text-gray-300">{full.summary}</p>
                <ol className="mt-4 list-decimal space-y-2 pl-5 text-gray-800 dark:text-gray-200">{full.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                {full.link && <Link to={full.link.to} className="mt-5 inline-flex rounded-xl bg-emerald-600 px-5 py-2.5 font-semibold text-white hover:bg-emerald-700">{full.link.label}</Link>}
              </div>
            </section>
          )}

          <section aria-labelledby="reels-title">
            <h2 id="reels-title" className="font-brand text-2xl font-bold text-gray-900 dark:text-white">Paso a paso</h2>
            <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {reels.map((t) => (
                <li key={t.id} className="flex flex-col gap-4 rounded-3xl border border-gray-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                  <Video t={t} />
                  <div>
                    <h3 className="font-semibold text-gray-900 dark:text-white">{t.title}</h3>
                    <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">{t.summary}</p>
                  </div>
                  <details className="text-sm text-gray-800 dark:text-gray-200">
                    <summary className="cursor-pointer font-semibold text-emerald-700 dark:text-emerald-400">Ver los pasos</summary>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-5">{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                  </details>
                  {t.link && <Link to={t.link.to} className="mt-auto text-sm font-semibold text-emerald-700 underline underline-offset-2 dark:text-emerald-400">{t.link.label}</Link>}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  )
}
