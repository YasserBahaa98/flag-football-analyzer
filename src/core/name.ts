// A game's name and date from the name of its video file.
const CAMERA = /\b(img|vid|video|pxl|dsc[fn]?|mov|mvi|mah|clip|gx|gh|gopr|gp|p|dji|whatsapp|signal|telegram|screen|recording|screenrecording|screenrecorder|trim|copy|of|at|am|pm|new|untitled|movie|final|ts|wa|e)\b/gi;
export function gameFromFile(file: string): { name: string; date: string } {
  // Websites put "_" where a title had a sign that file names cannot hold. "[abc123xyz_-]" at the end is a web address.
  const base = file.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/\s*\[[\w-]{11}\]$/, '').replace(/\s*\((\d{1,2}|\d{3,4}p[^)]*)\)$/i, '').replace(/\s+_+\s+/g, ' - ').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  const m = /(?:^|\D)(20[0-4]\d)[-. ]?(0[1-9]|1[0-2])[-. ]?(0[1-9]|[12]\d|3[01])(?=$|\D|\d{6}(?:\D|$))/.exec(base), real = m && new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`).getUTCDate() === Number(m[3]), date = real ? `${m[1]}-${m[2]}-${m[3]}` : '';
  // A name made by a camera says nothing, so the date is used if there is one.
  const words = base.replace(/([a-z])(?=\d)|(\d)(?=[a-z])/gi, '$1$2 ').replace(CAMERA, '').replace(/[^\p{L}]/gu, '');
  if (!words && date) return { name: `Game on ${new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`, date };
  return { name: (base.length > 90 ? `${base.slice(0, 88).trimEnd()}…` : base) || 'Game', date };
}
/** Names the app used to give by itself, which held the day the video was added and not the day of the game. */
export const oldAutoName = (name: string) => name === NEW_GAME || /^Game on \d{4}-\d\d-\d\d$/.test(name);
/** A game added by hand, until its video is chosen. */
export const NEW_GAME = 'New game';
