import {Audio, Video} from '@remotion/media';
import {AbsoluteFill, Easing, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Placo} from '../brand/Placo';
import {brandFont} from '../brand/theme';
import {FPS, GAP_SEC, OUTRO_SEC, type TutorialProps} from './types';

// ==========================================================
// TUTORIAL 9:16: grabación real de la app en un celular, voz en off, subtítulos grandes
// (la mayoría mira sin sonido) y cierre con Placo. Ver types.ts para el formato de los datos.
// ==========================================================

const GREEN = '#047857';
const PHONE_W = 660;
const PHONE_H = Math.round((PHONE_W * 1688) / 780); // proporción de la grabación (390x844 a 2x)

// Inicio de cada línea en segundos
const timeline = (p: TutorialProps) => {
	let t = 0;
	return p.lines.map((l) => {
		const dur = Math.max(l.voiceSec, 1.2) + GAP_SEC;
		const start = t;
		t += dur;
		return {...l, start, dur};
	});
};

const Caption: React.FC<{text: string}> = ({text}) => {
	const frame = useCurrentFrame();
	const t = interpolate(frame, [0, 6], [0, 1], {extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
	return (
		<div style={{position: 'absolute', left: 60, right: 60, bottom: 110, display: 'flex', justifyContent: 'center', opacity: t, translate: `0px ${(1 - t) * 18}px`}}>
			<div style={{backgroundColor: 'rgba(17,24,39,0.88)', color: 'white', fontFamily: brandFont, fontWeight: 700, fontSize: 54, lineHeight: 1.18, textAlign: 'center', padding: '22px 34px', borderRadius: 28}}>
				{text}
			</div>
		</div>
	);
};

// Tramo de la grabación ajustado a la duración de la frase
const Clip: React.FC<{rec: string; from: number; to: number; dur: number}> = ({rec, from, to, dur}) => {
	const rate = Math.min(3, Math.max(0.5, (to - from) / dur));
	return (
		<Video
			src={staticFile(rec)}
			trimBefore={Math.round(from * FPS)}
			playbackRate={rate}
			muted
			style={{width: '100%', height: '100%', objectFit: 'cover'}}
		/>
	);
};

// Placa de título (líneas sin clip): el gancho del principio
const TitleCard: React.FC<{text: string}> = ({text}) => {
	const frame = useCurrentFrame();
	const t = interpolate(frame, [0, 12], [0.6, 1], {extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.6))});
	return (
		<AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', padding: 90, gap: 50}}>
			<div style={{scale: t}}><Placo size={300} /></div>
			<div style={{fontFamily: brandFont, fontWeight: 700, fontSize: 84, lineHeight: 1.1, color: 'white', textAlign: 'center'}}>{text}</div>
		</AbsoluteFill>
	);
};

const Outro: React.FC = () => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	const t = interpolate(frame, [0, 0.5 * fps], [0, 1], {extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
	return (
		<AbsoluteFill style={{backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', gap: 40, opacity: t}}>
			<Placo size={340} />
			<div style={{fontFamily: brandFont, fontWeight: 700, fontSize: 96, color: 'white'}}>PetHealth</div>
			<div style={{fontFamily: brandFont, fontWeight: 500, fontSize: 52, color: '#D1FAE5', textAlign: 'center', lineHeight: 1.3}}>
				Creá tu cuenta gratis
				<br />
				link en la bio
			</div>
		</AbsoluteFill>
	);
};

export const TutorialVideo: React.FC<TutorialProps> = (props) => {
	const {fps, durationInFrames} = useVideoConfig();
	const lines = timeline(props);
	const outroFrom = durationInFrames - OUTRO_SEC * fps;

	return (
		<AbsoluteFill style={{background: `radial-gradient(circle at 50% 0%, #10B981 0%, ${GREEN} 45%, #064E3B 100%)`}}>
			{/* Chip con el tema del video */}
			<div style={{position: 'absolute', top: 70, left: 0, right: 0, display: 'flex', justifyContent: 'center'}}>
				<div style={{fontFamily: brandFont, fontWeight: 700, fontSize: 40, color: GREEN, backgroundColor: 'white', borderRadius: 999, padding: '14px 34px'}}>{props.title}</div>
			</div>

			{lines.map((l, i) => (
				<Sequence key={i} from={Math.round(l.start * fps)} durationInFrames={Math.round(l.dur * fps)} name={l.text}>
					{l.clip ? (
						<div style={{position: 'absolute', top: 170, left: (1080 - PHONE_W) / 2, width: PHONE_W, height: PHONE_H, borderRadius: 64, overflow: 'hidden', border: '14px solid #111827', boxShadow: '0 40px 80px rgba(0,0,0,0.35)', backgroundColor: 'white'}}>
							<Clip rec={l.clip.rec} from={l.clip.from} to={l.clip.to} dur={l.dur} />
						</div>
					) : (
						<TitleCard text={l.text} />
					)}
					{l.clip ? <Caption text={l.text} /> : null}
					<Audio src={staticFile(l.voice)} />
				</Sequence>
			))}

			<Sequence from={outroFrom} name="Cierre"><Outro /></Sequence>

			{props.music ? (
				<Audio
					src={staticFile(props.music)}
					volume={(f) => interpolate(f, [0, fps, durationInFrames - fps, durationInFrames], [0, 0.12, 0.12, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}
				/>
			) : null}
		</AbsoluteFill>
	);
};
