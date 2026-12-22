# Progress

## Done in v1
Guided start and demo season, film room, field mapping, AI and hand tracking, camera check, 2D and 3D replay, player and team pages, practice plan, reports, backup, CSV, Copy for Claude, offline use.

## Added after v1
Rebuilt 3D replay with eight cameras, free roam, space view and clip saving. "What if?": pause, drag players, choose the ball, play it, go back. Published on GitHub Pages. Real video and replay side by side on one clock.

**Automatic replays:** choosing a video now finds the plays, follows the turning camera, works out the ground (painted lines, or people's heights without them), follows the players and builds the replays. Camera changes in the replay now turn as well as move.

**New look:** a new design for every page, a full-height replay with the facts beside it, a more realistic field, and fewer buttons on show at once.

**Milestone:** commit `c4b9cfc` is the version before smooth running lines. The smoothing is one separate commit after it, so it can be undone alone with `git revert`.

**Speed and graphics card repair:** see DECISIONS.md. A speed report after each run. Games are named after their video file, with a date only if the file name holds one, and both can be changed.

Checked: 100 unit tests, 43 browser checks from opening a video to a player report, the automatic run in the built app on two real clips, AI run in the built app on one real play, and the built app on a plain web host in a subfolder.

## Not tested
Smoothness of the 3D replay on a real graphics card, Safari, Firefox, Windows, Mac, the recorded way of running on a real graphics card, HEVC video, full-length game files, yards on a real measured field, real coaches using it.

## Next, in order
1. Run it on the team's own video, and on a second lined game. The rules were set on one game, so this is the real test.
2. Get a new speed report from the computer with a graphics card, and one from a full game.
3. Find the ball in the video. The AI in use can see it: in 53 pictures where it was clearly visible, it found it in three out of four, with about one wrong spot per picture. That could give the exact snap and some throws and catches.
4. Check yards against 5 or more cones at measured spots.
5. Watch a coach use it without help, and fix where they get stuck.
6. Build a play by hand, by dragging players on an empty field. The owner asked to be reminded of this later.
7. Low, shaky video without lines: players are missed and the direction is often a guess.

## Resuming work
`npm install && npm run build && npm test && npm run e2e`. Real footage and model files are never committed.
