// ==========================================================
// GRABA la app real (producción, cuentas demo) para los reels de dueños y de refugios (reels-shelter.mjs).
// Uso: node scripts/record-owner.mjs <dir-con-demo.json-y-demo-token.txt> [reel...]
// Deja public/tutorials/rec/<reel>.webm y public/tutorials/rec/marks.json
// (segundo en que empieza cada línea del guion; la línea 1 es la placa de título, sin grabación).
// Revierte lo que toca (modo perdida, diseño de la placa); los formularios se cancelan sin guardar.
// Necesita playwright-core, Chrome y el ffmpeg de Playwright (npx playwright-core install ffmpeg).
// No usa recordVideo de Playwright: graba a la mitad de resolución y rellena con gris.
// Toma los cuadros de Chrome (screencast por CDP) a 780x1688 y los codifica a 30 fps.
// ==========================================================
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { shelterReels } from './reels-shelter.mjs'

const [, , secretsDir, ...only] = process.argv
if (!secretsDir) throw new Error('Falta el directorio con demo.json y demo-token.txt')
const SITE = 'https://oet-health-front.vercel.app'
const OUT = path.resolve(import.meta.dirname, '../public/tutorials/rec')
fs.mkdirSync(OUT, { recursive: true })
const demo = JSON.parse(fs.readFileSync(path.join(secretsDir, 'demo.json'), 'utf8'))
const token = fs.readFileSync(path.join(secretsDir, 'demo-token.txt'), 'utf8').trim()
// Refugio demo (opcional): shelter.json, shelter-token.txt y shelter-animals.txt (nombre=id)
const shelterFile = path.join(secretsDir, 'shelter.json')
const shelter = fs.existsSync(shelterFile) ? {
  ...JSON.parse(fs.readFileSync(shelterFile, 'utf8')),
  ...Object.fromEntries(fs.readFileSync(path.join(secretsDir, 'shelter-animals.txt'), 'utf8').trim().split('\n').map((l) => l.split('='))),
  token: fs.readFileSync(path.join(secretsDir, 'shelter-token.txt'), 'utf8').trim(),
} : null
const marksFile = path.join(OUT, 'marks.json')
const allMarks = fs.existsSync(marksFile) ? JSON.parse(fs.readFileSync(marksFile, 'utf8')) : {}

// Círculo que marca cada toque, para que se vea dónde se tocó
const tapScript = () => {
  addEventListener('pointerdown', (e) => {
    const d = document.createElement('div')
    d.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(16,185,129,.35);border:3px solid rgba(4,120,87,.8);z-index:2147483647;pointer-events:none;transition:transform .45s ease-out,opacity .45s ease-out`
    document.documentElement.appendChild(d)
    requestAnimationFrame(() => { d.style.transform = 'scale(1.6)'; d.style.opacity = '0' })
    setTimeout(() => d.remove(), 500)
  }, true)
}

const REELS = {
  'owner-ficha': async (p, mark, done) => {
    await go(p, '/app'); await p.getByRole('button', { name: 'Agregar mascota' }).first().waitFor()
    mark(2)
    await pause(p, 900)
    await tap(p, p.getByRole('button', { name: 'Agregar mascota' }).first())
    await p.locator('#add-pet-name').waitFor()
    await p.locator('#add-pet-name').pressSequentially('Mora', { delay: 140 })
    await p.locator('#add-pet-breed').pressSequentially('Caniche', { delay: 110 })
    await pause(p, 700)
    done(2)
    await p.keyboard.press('Escape'); await closeModalIfOpen(p, 'Nueva Mascota')
    await go(p, `/app/pets/${demo.toby}`); await p.getByRole('heading', { name: 'Vacunas' }).waitFor()
    mark(3)
    await scrollTo(p, p.getByRole('heading', { name: 'Desparasitación' }))
    await pause(p, 900)
    await scrollTo(p, p.getByRole('heading', { name: 'Vacunas' }))
    await pause(p, 1400)
    mark(4)
    await scrollTo(p, p.getByRole('heading', { name: 'Evolución del peso' }))
    await pause(p, 1300)
    await scrollTop(p)
    await tap(p, p.getByRole('button', { name: /^Historial/ }))
    await pause(p, 1200)
    await tap(p, p.getByRole('button', { name: 'Estudios', exact: true }))
    await pause(p, 1000)
    mark(5)
    await tap(p, p.getByRole('button', { name: /Notificaciones/ }))
    await pause(p, 2600)
  },

  'owner-placa': async (p, mark, done) => {
    await go(p, '/app/qr'); await p.getByRole('radio', { name: /^Toby/ }).waitFor()
    mark(2)
    await tap(p, p.getByRole('radio', { name: /^Toby/ }))
    await pause(p, 1800)
    mark(3)
    await scrollTo(p, p.getByRole('heading', { name: 'Diseño', exact: true }).last())
    await tap(p, p.getByRole('radio', { name: 'Redonda' }))
    await pause(p, 500)
    await tap(p, p.getByRole('radio', { name: /Frutilla/ }))
    await pause(p, 500)
    await tap(p, p.getByRole('radio', { name: /Cielo/ }))
    await pause(p, 700)
    await scrollTop(p)
    await tap(p, p.getByRole('tab', { name: /Qué muestra/ }))
    await pause(p, 1500)
    await goPublic(p)
    mark(4)
    await pause(p, 1500)
    await p.mouse.wheel(0, 500); await pause(p, 1500)
    done(4)
    await go(p, '/app/qr'); await p.getByRole('radio', { name: /^Toby/ }).click(); await pause(p, 600)
    mark(5)
    await tap(p, p.getByRole('tab', { name: /Escaneos/ }))
    await pause(p, 3500)
    done(5)
    // volver al diseño que tenía la placa
    await tap(p, p.getByRole('tab', { name: /Diseño/ }))
    await tap(p, p.getByRole('radio', { name: 'Hueso' }))
    await tap(p, p.getByRole('radio', { name: /Clásica/ }))
    await pause(p, 1500)
  },

  'owner-perdida': async (p, mark, done) => {
    await go(p, `/app/pets/${demo.toby}`); await p.getByRole('heading', { name: 'Vacunas' }).waitFor()
    mark(2)
    await pause(p, 600)
    await tap(p, p.getByRole('button', { name: 'Reportar como perdida' }))
    await p.locator('#lost-message').pressSequentially('Se perdió cerca del Parque del Sur. ¡Recompensa!', { delay: 45 })
    await tap(p, p.getByRole('button', { name: 'Activar modo perdida' }))
    await pause(p, 1500)
    await goPublic(p)
    mark(3)
    await pause(p, 2200)
    await p.mouse.wheel(0, 400); await pause(p, 1200)
    done(3)
    await go(p, `/app/pets/${demo.toby}/afiche`); await pause(p, 1200)
    mark(4)
    await pause(p, 3500)
    done(4)
    // apagar el modo perdida
    await go(p, `/app/pets/${demo.toby}`); await p.getByRole('heading', { name: 'Vacunas' }).waitFor()
    await p.getByRole('button', { name: /perdid/i }).first().click()
    await p.getByRole('button', { name: /Ya apareció/ }).click()
    await pause(p, 1500)
  },

  'owner-tratamientos': async (p, mark, done) => {
    await go(p, `/app/pets/${demo.toby}`); await p.getByRole('heading', { name: 'Vacunas' }).waitFor()
    mark(2)
    await scrollTo(p, p.getByRole('heading', { name: /Medicación/ }))
    await tap(p, p.getByRole('button', { name: 'Agregar tratamiento' }))
    await p.locator('#t-name').pressSequentially('Meloxicam', { delay: 120 })
    await p.locator('#t-dose').pressSequentially('5 gotas', { delay: 100 })
    await scrollTo(p, p.locator('#t-time'))
    await p.locator('#t-time').fill('08:00')
    await pause(p, 1000)
    mark(3)
    await p.keyboard.press('Escape'); await closeModalIfOpen(p, 'Agregar tratamiento')
    await scrollTo(p, p.getByText('Amoxicilina').first())
    await pause(p, 2600)
    done(3)
    await go(p, '/configuracion'); await p.getByRole('heading', { name: 'Notificaciones en este dispositivo' }).waitFor()
    mark(4)
    await scrollTo(p, p.getByRole('heading', { name: 'Notificaciones en este dispositivo' }))
    await pause(p, 3000)
  },

  'owner-compartir': async (p, mark, done) => {
    await go(p, `/app/pets/${demo.toby}`); await p.getByRole('heading', { name: 'Vacunas' }).waitFor()
    mark(2)
    await tap(p, p.getByRole('button', { name: 'Compartir con familia o veterinario' }))
    await p.getByRole('heading', { name: /Compartir a/ }).waitFor()
    await pause(p, 2200)
    mark(3)
    await scrollTo(p, p.locator('#share-vet'))
    await pause(p, 2600)
    mark(4)
    await p.keyboard.press('Escape'); await closeModalIfOpen(p, 'Compartir a')
    await scrollTop(p)
    await p.getByRole('link', { name: 'Ficha de salud en PDF' }).or(p.getByRole('button', { name: 'Ficha de salud en PDF' })).first().hover()
    await pause(p, 2200)
  },

  'owner-app': async (p, mark, done) => {
    await go(p, '/configuracion'); await p.getByRole('heading', { name: 'App en tu celular' }).waitFor()
    mark(2)
    await scrollTo(p, p.getByRole('heading', { name: 'App en tu celular' }))
    await pause(p, 2400)
    mark(3)
    await scrollTo(p, p.getByRole('heading', { name: 'Notificaciones en este dispositivo' }))
    await pause(p, 2400)
    done(3)
    await go(p, '/app'); await p.getByText('Toby').first().waitFor(); await pause(p, 400)
    mark(4)
    await pause(p, 3000)
  },
}

// ---------- ayudas ----------
const pause = (p, ms) => p.waitForTimeout(ms)
const go = async (p, url) => { await p.goto(SITE + url); await p.waitForLoadState('networkidle').catch(() => {}) }
const tap = async (p, loc) => { await loc.scrollIntoViewIfNeeded(); await pause(p, 250); await loc.click(); await pause(p, 450) }
const scrollTo = async (p, loc) => { await loc.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' })); await pause(p, 900) }
const scrollTop = async (p) => { await p.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })); await pause(p, 800) }
const goPublic = async (p) => {
  await go(p, `/public/pet/${demo.toby}`); await p.getByText('Toby').first().waitFor()
  await p.getByText('Estás viendo la placa de tu mascota').evaluate((el) => { el.style.display = 'none' }).catch(() => {})
  await pause(p, 300)
}
const closeModalIfOpen = async (p, title) => {
  const h = p.getByRole('heading', { name: new RegExp(title) })
  if (await h.isVisible().catch(() => false)) {
    const close = p.getByRole('button', { name: /Cerrar|Cancelar/i }).last()
    if (await close.isVisible().catch(() => false)) await close.click()
  }
  await pause(p, 400)
}

if (shelter) {
  const api = async (method, url, body) => {
    const r = await fetch(`https://my-pet-api.vercel.app/api${url}`, { method, headers: { Authorization: `Bearer ${shelter.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    return r.headers.get('content-type')?.includes('json') ? r.json() : null
  }
  Object.assign(REELS, shelterReels({ pause, go, tap, scrollTo, closeModalIfOpen, api, ids: shelter }))
}

// Cuadros irregulares (Chrome manda uno por cambio) -> video a 30 fps constantes
const FPS = 30
const FFMPEG = path.join(os.homedir(), '.cache/ms-playwright', fs.readdirSync(path.join(os.homedir(), '.cache/ms-playwright')).find((d) => d.startsWith('ffmpeg')), 'ffmpeg-linux')
const encode = (frames, end, out) => new Promise((resolve, reject) => {
  const ff = spawn(FFMPEG, ['-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0', '-y', '-an', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '5M', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', out])
  ff.on('error', reject)
  ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg salió con ${code}`))))
  ff.stderr.pipe(process.stderr)
  ;(async () => {
    let j = 0
    for (let i = 0; i < Math.ceil(end * FPS); i++) {
      while (j + 1 < frames.length && frames[j + 1].t <= i / FPS) j++
      if (!ff.stdin.write(frames[j].data)) await new Promise((r) => ff.stdin.once('drain', r))
    }
    ff.stdin.end()
  })()
})

const b = await chromium.launch({ channel: 'chrome' })
for (const [id, run] of Object.entries(REELS)) {
  if (only.length && !only.includes(id)) continue
  const c = await b.newContext({
    locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires',
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  })
  await c.addInitScript((t) => { localStorage.setItem('token', t); localStorage.setItem('theme', 'light'); for (const w of ['qr', 'treatment', 'invite']) localStorage.setItem(`push-ahora-no-${w}`, String(Date.now() + 864e5)) }, id.startsWith('shelter-') ? shelter.token : token)
  await c.addInitScript(tapScript)
  const p = await c.newPage()
  const cdp = await c.newCDPSession(p)
  const frames = [] // { t: segundos desde t0, data: jpeg }
  const t0 = Date.now()
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ t: metadata.timestamp - t0 / 1000, data: Buffer.from(data, 'base64') })
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 780, maxHeight: 1688 })
  const marks = {}
  const mark = (n) => { marks[n] = +((Date.now() - t0) / 1000).toFixed(2) }
  const done = (n) => { marks[`${n}e`] = +((Date.now() - t0) / 1000).toFixed(2) } // fin de la toma (si no, hasta la marca siguiente)
  try {
    await run(p, mark, done)
    marks.end = +((Date.now() - t0) / 1000).toFixed(2)
    console.log(id, JSON.stringify(marks), `${frames.length} cuadros`)
  } catch (e) {
    console.error(id, 'FALLÓ:', e.message.split('\n')[0])
    await p.screenshot({ path: path.join(OUT, `${id}-error.png`) })
  }
  await cdp.send('Page.stopScreencast').catch(() => {})
  await c.close()
  if (marks.end && frames.length) { await encode(frames, marks.end, path.join(OUT, `${id}.webm`)); allMarks[id] = marks }
}
await b.close()
fs.writeFileSync(marksFile, JSON.stringify(allMarks, null, 2))
