import durations from '../../public/tutorials/durations.json';
import marks from '../../public/tutorials/rec/marks.json';
import type {TutorialLine, TutorialProps} from './types';

// ==========================================================
// GUIONES: DUEÑOS (un reel por función + el tutorial completo, que los encadena)
// La primera línea de cada reel es el gancho (placa de título, sin grabación).
// voiceSec sale de public/tutorials/durations.json (voces de ElevenLabs) y cada clip de
// public/tutorials/rec/marks.json (scripts/record-owner.mjs marca cuándo empieza cada línea).
// ==========================================================

const LAST_CLIP_MAX = 4.5; // la última toma termina antes de que el grabador revierta los cambios

const clipFor = (id: string, n: number): TutorialLine['clip'] => {
	const m = (marks as Record<string, Record<string, number>>)[id];
	const from = m?.[n];
	if (from === undefined) return undefined;
	const to = m[`${n}e`] ?? m[n + 1] ?? Math.min(m.end, from + LAST_CLIP_MAX);
	return {rec: `tutorials/rec/${id}.webm`, from, to};
};

export const line = (id: string, n: number, text: string): TutorialLine => ({
	text,
	voice: `tutorials/vo/${id}-${n}.mp3`,
	voiceSec: (durations as Record<string, number>)[`${id}-${n}`] ?? Math.max(1.5, text.length / 15),
	clip: n === 1 ? undefined : clipFor(id, n),
});

export const reel = (id: string, title: string, texts: string[]): TutorialProps & {id: string} => ({
	id,
	title,
	music: 'audio/music-1.mp3',
	lines: texts.map((t, i) => line(id, i + 1, t)),
});

export const OWNER_REELS = [
	reel('owner-ficha', 'Su salud, en un lugar', [
		'¿Te acordás cuándo le toca la próxima vacuna?',
		'En PetHealth cargás a tu mascota en segundos.',
		'Sumás sus vacunas y desparasitaciones, con la fecha de la próxima.',
		'También su peso, su historial y sus estudios.',
		'Y antes de que algo venza, te avisamos al celular.',
	]),
	reel('owner-placa', 'Placa QR', [
		'¿Y si se pierde y alguien lo encuentra?',
		'Con PetHealth le hacés una placa QR a su medida.',
		'Elegís la forma, los colores y qué datos mostrar.',
		'Quien la escanea ve cómo contactarte, sin descargar nada.',
		'Y a vos te llega un aviso al instante, con su ubicación.',
	]),
	reel('owner-perdida', 'Si se pierde', [
		'Si se pierde, cada minuto cuenta.',
		'Tocás “Se perdió” y su placa pasa a modo alerta.',
		'Muestra tu teléfono, tu mensaje y la recompensa.',
		'Y armás el cartel “Se busca” para imprimir y compartir.',
	]),
	reel('owner-tratamientos', 'Tratamientos', [
		'¿Le diste la pastilla de las ocho?',
		'Cargás el tratamiento con la hora de la primera toma.',
		'PetHealth calcula cada dosis hasta el último día.',
		'Y te avisa en el celular, aunque no tengas la app abierta.',
	]),
	reel('owner-compartir', 'Compartir', [
		'A tu mascota no la cuidás solo.',
		'Invitás a tu familia: todos ven y cargan sus datos.',
		'Le mandás la ficha a tu veterinario con un link, sin que cree cuenta.',
		'O la descargás completa en PDF.',
	]),
	reel('owner-app', 'En tu celular', [
		'PetHealth se instala sin pasar por ninguna tienda.',
		'Desde Configuración, tocás “Instalar”.',
		'Activás los avisos y elegís cuáles querés.',
		'Y la tenés a un toque, como cualquier app.',
	]),
];

// Tutorial completo: intro + todos los reels sin sus ganchos
export const OWNER_FULL: TutorialProps & {id: string} = {
	id: 'owner-full',
	title: 'PetHealth para dueños',
	music: 'audio/music-1.mp3',
	lines: [
		line('owner-full', 1, 'Así se usa PetHealth, la salud de tu mascota en un solo lugar.'),
		...OWNER_REELS.flatMap((r) => r.lines.slice(1)),
	],
};

// Caracteres de voz a generar (para estimar el costo en ElevenLabs): el completo reutiliza la voz de los reels
export const OWNER_VOICE_CHARS = [...OWNER_REELS.flatMap((r) => r.lines), OWNER_FULL.lines[0]].reduce((s, l) => s + l.text.length, 0);
