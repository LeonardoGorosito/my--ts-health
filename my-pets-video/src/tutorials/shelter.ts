import {line, reel} from './owner';
import type {TutorialProps} from './types';

// ==========================================================
// GUIONES: REFUGIOS (cuenta demo "Refugio Patitas Demo"; grabación en scripts/reels-shelter.mjs)
// ==========================================================

export const SHELTER_REELS = [
	reel('shelter-adopcion', 'Adopciones', [
		'¿Y si cada adopción viniera con su historia clínica?',
		'Cargás a cada animal con su ficha: vacunas, castración y peso.',
		'Lo marcás “En adopción” y contás cómo es.',
		'Aparece en la página de adopciones de tu refugio, lista para compartir.',
		'Cuando lo adoptan, mandás un link y la familia recibe toda su ficha.',
	]),
	reel('shelter-equipo', 'Voluntarios', [
		'En un refugio, nadie rescata solo.',
		'Desde Equipo, invitás a tus voluntarios con un link.',
		'Ellos cargan vacunas y tratamientos desde su celular.',
		'Y dar en adopción queda solo para quien administra.',
	]),
];

export const SHELTER_FULL: TutorialProps & {id: string} = {
	id: 'shelter-full',
	title: 'PetHealth para refugios',
	music: 'audio/music-1.mp3',
	lines: [
		line('shelter-full', 1, 'Si tenés un refugio o rescatás animales, PetHealth es gratis para vos.'),
		...SHELTER_REELS.flatMap((r) => r.lines.slice(1)),
	],
};
