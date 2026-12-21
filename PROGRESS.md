# Progress

## Done in v1
Guided start and demo season, film room, field mapping, AI and hand tracking, camera check, 2D and 3D replay, player and team pages, practice plan, reports, backup, CSV, Copy for Claude, offline use.

Checked: 16 unit tests, 18 browser checks from opening a video to a player report, AI run in the built app on one real play, and the built app on a plain web host in a subfolder.

## Not tested
Safari, Firefox, Windows, Mac, graphics card mode, HEVC video, full-length game files, yards on a real measured field, a real play from a still camera, real coaches using it.

## Next, in order
1. Film one real play with a still, high camera and 5 or more cones at measured spots. Check yards and tracking on it.
2. Watch a coach use it without help, and fix where they get stuck.
3. Speed up correcting tracks, which is where most of the time goes.
4. Consider compensating for small camera movement.

## Resuming work
`npm install && npm run build && npm test && npm run e2e`. Real footage and model files are never committed.
