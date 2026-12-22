import { expect, test } from 'vitest';
import { gameFromFile } from '../src/core/name';

test.each([
  ['UNITED STATES X SPAIN _ IFAF WORLD FLAG CHAMPIONSHIP 2024 _ Game Highlights.mp4', 'UNITED STATES X SPAIN - IFAF WORLD FLAG CHAMPIONSHIP 2024 - Game Highlights', ''],
  ['Foxes_v_Comets_2026-10-03.MP4', 'Foxes v Comets 2026-10-03', '2026-10-03'],
  ['VID_20261010_153012.mp4', 'Game on 10 Oct 2026', '2026-10-10'], ['PXL_20260704_181500123.TS.mp4', 'Game on 4 Jul 2026', '2026-07-04'], ['20261010153012.mov', 'Game on 10 Oct 2026', '2026-10-10'],
  ['IMG_1234.MOV', 'IMG 1234', ''], ['GX010123.MP4', 'GX010123', ''], ['Final game (1080p60).webm', 'Final game', ''], ['Comets game [dQw4w9WgXcQ].webm', 'Comets game', ''],
  ['Week 3 20261399.mp4', 'Week 3 20261399', ''], ['مباراة النهائي.mp4', 'مباراة النهائي', ''], ['.mp4', 'Game', ''],
])('%s', (file, name, date) => expect(gameFromFile(file)).toEqual({ name, date }));
