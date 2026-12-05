// ==========================================================
// TUTORIALES: cada video es una lista de "líneas". Cada línea es una frase de voz en off
// (archivo en public/tutorials/vo/) sobre un tramo de la grabación de pantalla de la app
// (public/tutorials/rec/<grabación>.webm, de `from` a `to` segundos). El tramo se acelera o
// se frena para durar lo mismo que la frase (ver TutorialVideo.tsx).
// Las grabaciones las hace scripts/record-*.mjs (Playwright contra el sitio real, cuenta demo).
// ==========================================================

export type TutorialLine = {
	text: string // subtítulo (lo mismo que dice la voz)
	voice: string // archivo de voz, relativo a public/
	voiceSec: number // duración de la voz (scripts/measure-voice.mjs la completa)
	clip?: {rec: string; from: number; to: number} // tramo de la grabación; sin clip = placa de título
}

export type TutorialProps = {
	title: string // chip de arriba ("Placa QR")
	lines: TutorialLine[]
	music?: string // relativo a public/
}

export const FPS = 30
export const GAP_SEC = 0.25 // respiro entre frases
export const OUTRO_SEC = 3

export const tutorialDurationSec = (p: TutorialProps) =>
	p.lines.reduce((s, l) => s + Math.max(l.voiceSec, 1.2) + GAP_SEC, 0) + OUTRO_SEC
