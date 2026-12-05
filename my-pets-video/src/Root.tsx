import {Composition, Folder} from 'remotion';
import {Trailer} from './Trailer';
import {TutorialVideo} from './tutorials/TutorialVideo';
import {OWNER_FULL, OWNER_REELS} from './tutorials/owner';
import {SHELTER_FULL, SHELTER_REELS} from './tutorials/shelter';
import {FPS, tutorialDurationSec, type TutorialProps} from './tutorials/types';

// Dos formatos del mismo trailer: 9:16 para Reels/TikTok/historias y 16:9 para YouTube y la web
export const RemotionRoot = () => {
	return (
		<>
		<Folder name="Tutoriales-Duenos">
			{[...OWNER_REELS, OWNER_FULL].map(({id, ...props}) => (
				<Composition
					key={id}
					id={id}
					component={TutorialVideo}
					fps={FPS}
					width={1080}
					height={1920}
					defaultProps={props as TutorialProps}
					durationInFrames={Math.ceil(tutorialDurationSec(props) * FPS)}
				/>
			))}
		</Folder>
		<Folder name="Tutoriales-Refugios">
			{[...SHELTER_REELS, SHELTER_FULL].map(({id, ...props}) => (
				<Composition
					key={id}
					id={id}
					component={TutorialVideo}
					fps={FPS}
					width={1080}
					height={1920}
					defaultProps={props as TutorialProps}
					durationInFrames={Math.ceil(tutorialDurationSec(props) * FPS)}
				/>
			))}
		</Folder>
		<Folder name="Trailer">
			<Composition id="Trailer-Vertical" component={Trailer} durationInFrames={477} fps={30} width={1080} height={1920} />
			<Composition id="Trailer-Horizontal" component={Trailer} durationInFrames={477} fps={30} width={1920} height={1080} />
		</Folder>
		</>
	);
};
