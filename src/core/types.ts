// Field coordinates are yards. x runs end line to end line, y runs from the
// sideline nearest the camera to the far one. Image coordinates are fractions
// (0 to 1) of the video's width and height, measured at a player's feet.
export type Pt = { x: number; y: number };
export type Side = 'us' | 'them';

export type Field = { length: number; width: number; endzone: number };

export type Player = { id: string; name: string; number: string; side: Side; position?: string };

export type Mapping = { id: string; name: string; points: { img: Pt; field: Pt }[]; ref?: string };

export type Game = {
  id: string; name: string; date: string; opponent: string;
  video?: { name: string; duration: number; aspect: number };
  mappings: Mapping[];
  demo?: number;
  /** Average shirt colours, learned from the video. */
  shirts?: Partial<Record<Side, [number, number, number]>>;
  /** Set once the whole video has been searched for plays. */
  searched?: boolean; /** The search was broken off. All plays that start before this moment of the video, in seconds, are done. */ searchedTo?: number; /** The video is being gone through again, or that was broken off. */ redo?: boolean; /** The video was looked through for a score board. */ board?: boolean;
  /** A small picture of one player from each team, and whether you have said which one is yours. */
  faces?: Partial<Record<Side, string>>; teamKnown?: boolean;
};

/** `guess`: nobody was seen there. The app filled a short gap between two sightings. */
export type TrackPoint = { t: number; x: number; y: number; by: 'ai' | 'hand' | 'guess' };
export type Track = { id: string; side?: Side; playerId?: string; points: TrackPoint[]; color?: [number, number, number];
  /** Set by the app, in place of `side`, for someone who stood outside the pitch all through the play. */
  off?: Side };

export type Moment = 'snap' | 'throw' | 'catch' | 'pull';
export type Result = 'complete' | 'incomplete' | 'interception' | 'run' | 'sack' | 'penalty';
export const RESULTS: Record<Result, string> = {
  complete: 'Complete', incomplete: 'Incomplete', interception: 'Interception',
  run: 'Run', sack: 'Sack', penalty: 'Penalty',
};

export type Drawing = { id: string; kind: 'arrow' | 'circle' | 'free'; pts: Pt[]; t: number };
export type Comment = { id: string; playerId?: string; t: number; text: string; still?: string };

export type Play = {
  id: string; gameId: string; start: number; end: number;
  offense: Side; dir: 1 | -1;
  down?: number; toGo?: number; formation?: string; call?: string; look?: string;
  result?: Result; gain?: number; touchdown?: boolean;
  passerId?: string; targetId?: string; /** The defender who caught an intercepted pass, once a person has said so. */ takerId?: string; pullerId?: string; missedPullIds?: string[];
  moments: Partial<Record<Moment, number>>;
  losX?: number;
  mappingId?: string;
  cameraMoved?: boolean;
  /** Set when the app made this play by itself. */
  view?: View; auto?: { doubts: Doubt[]; /** Made before the video was gone through again: a new replay takes its place. */ old?: true; /** Set once the way the snap is read since version 1 was used. */ ball?: 1; /** Set once a person has said who took the snap. */ told?: boolean; board?: Board; saw?: Saw; /** Set once a person has said that the throw and the catch were read right. */ agreed?: boolean };
  tracks: Track[]; drawings: Drawing[]; comments: Comment[];
};

/** How the camera stood during a play, worked out from the picture itself. It turns positions in a moving picture into yards. */
export type View = {
  method: 'lines' | 'people'; aspect: number;
  /** Camera height above the ground, in yards. */
  height: number;
  /** Where the camera pointed (3x3 rotation, row by row) and its zoom, a few times a second. */
  poses: { t: number; r: number[]; f: number }[];
  /** A spot on the ground measured from the camera, the same spot on the field, and which way the field runs there. */
  from: Pt; at: Pt; along: Pt;
  /** How each part of `at` is known: read from the paint, taken from other plays with the camera in the same spot, or
   *  worked out as the one place where all plays fit on the pitch. Otherwise it is assumed. `grid`: the 5-yard lines show, but not which is which. */
  known?: { x?: 'paint' | 'camera' | 'plays'; y?: 'paint' | 'camera' | 'plays'; grid?: boolean };
};
/** What the app read from the ball in the video. The play starts out with the same values; where it says something else now, a person changed it. */
export type Saw = { snap?: number; throw?: number; catch?: number; targetId?: string; result?: Result; /** The defender who caught an intercepted pass. */ takerId?: string; /** When the flag came off, and who pulled it. */ pull?: number; pullerId?: string; /** Whoever intercepted was first taken for one of the offence. */ turned?: boolean; /** Everybody stopped right after the catch, so perhaps the ball was dropped. */ dead?: boolean; /** The score board showed that it was no catch. */ board?: boolean };
/** What the score board in the video said when the play began. The clock is in seconds. */
export type Board = { score?: [number, number]; clock?: number; half?: number; down?: number };
/** What the app worked out by itself and is not certain about. */
export type Doubt = 'snap' | 'passer' | 'teams' | 'way' | 'yards' | 'people' | 'ball';

export type Project = {
  version: 1; id: 'team' | 'demo'; teamName: string; field: Field;
  /** Players on each side; 5 if not set. */
  size?: number;
  players: Player[]; games: Game[]; plays: Play[];
};

export const FIELDS: Record<string, { label: string; field: Field }> = {
  ifaf: { label: '5v5 international: 50 × 25 yards', field: { length: 70, width: 25, endzone: 10 } },
  nflflag: { label: 'Wide: 50 × 30 yards', field: { length: 70, width: 30, endzone: 10 } },
  small: { label: 'Small: 40 × 25 yards', field: { length: 60, width: 25, endzone: 10 } },
};

export const uid = () => Math.random().toString(36).slice(2, 10);
export const emptyProject = (): Project => ({
  version: 1, id: 'team', teamName: 'My team', field: { ...FIELDS.ifaf.field }, players: [], games: [], plays: [],
});
