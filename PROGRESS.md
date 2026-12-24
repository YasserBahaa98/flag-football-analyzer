# Progress

## Done in v1
Guided start and demo season, film room, field mapping, AI and hand tracking, camera check, 2D and 3D replay, player and team pages, practice plan, reports, backup, CSV, Copy for Claude, offline use.

## Added after v1
Rebuilt 3D replay with eight cameras, free roam, space view and clip saving. "What if?": pause, drag players, choose the ball, play it, go back. Published on GitHub Pages. Real video and replay side by side on one clock.

**Automatic replays:** choosing a video now finds the plays, follows the turning camera, works out the ground (painted lines, or people's heights without them), follows the players and builds the replays. Camera changes in the replay now turn as well as move.

**New look:** a new design for every page, a full-height replay with the facts beside it, a more realistic field, and fewer buttons on show at once.

**Milestone:** commit `c4b9cfc` is the version before smooth running lines. The smoothing is one separate commit after it, so it can be undone alone with `git revert`.

**Speed and graphics card repair:** see DECISIONS.md. A speed report after each run. Games are named after their video file, with a date only if the file name holds one, and both can be changed.

**Following the ball and the players better:** a small AI looks for the ball in every picture, and the app reads the snap, the throw, the catch, incomplete passes and interceptions from its flight. Players who leave the picture and come back are put together again. See DECISIONS.md, and README.md for the scores on plays kept aside.

**Tour:** first visitors are shown around in ten steps. "Show me around" on every page starts it again or goes straight to one topic.

**Clearer replays and care for the graphics card:** the camera stays from play to play and no longer stutters at the sideline. Players lunge, dodge, stumble and celebrate, with signs for a missed flag, a runner who got past and the flag pull. The app guesses the flag pull, with a question mark until a coach agrees. Catches in the air no longer cut the receiver off. Rules for the graphics card are in `src/core/care.ts`.

**Second game:** tipped and bounced balls, the defender who really intercepted, plays that go on while the camera races after the ball, and plays at the very start of a shot. Fully right: 38 of 46 plays in the first game (32 before), 20 of 32 in the second (14 before), 7 of 15 on the part kept aside (5 before). See README.md.

**Long matches and interceptions:** the ball is only looked for in plays, its pictures are lined up on the graphics card, and two ways to unpack the video race each other. The camera swinging back gives an interception away, also without a score board. Throws from far away are no longer taken for something slow, and a ball that is dropped and rolls away is cut into its parts. Without the score board: 38 of 46 and 23 of 32 fully right (tuned on). On a camera that zooms in hard on the passer: 2 of 18 not seen before, and 0 of 14. The speed on a graphics card and on a whole match is not measured yet.

**Players who ran off the pitch:** in the replay whoever crosses a line stops at most three yards behind it. Before, somebody was further out in 30 of 78 plays, mostly after the play was over. A play without readable lines is no longer put beside the pitch.

**What to check:** the replay also asks what happened when the app saw no throw, and a button goes from one open question to the next.

Tried without success: a ball that lies still on the grass does not tell a drop from a catch, as spare balls and cones look the same. How soon everybody stops after the catch does so only a little.

Checked: 245 unit tests, 74 browser checks, the automatic run in the built app on real clips, an independent review with a score on plays kept aside, and the built app on a plain web host in a subfolder.

## Not tested
The search for the ball on a real graphics card (it failed on the first one tried, and was put right with an imitated card that shows the same fault; its speed is still unknown), smoothness of the 3D replay on a real graphics card, Safari, Firefox, Windows, Mac, the recorded way of running on a real graphics card, HEVC video, full-length game files, yards on a real measured field, real coaches using it.

## Next, in order
1. Run it on the team's own video. On a second game about half of the plays were fully right; the goal is 90 %. Every new score needs footage nobody has looked at.
2. Get a new speed report from the computer with a graphics card, and one from a full game.
3. Use the score board for more than drops: which team is which, touchdowns the app missed, interceptions. Tell who came down with the ball when two players jump for it (the replay asks for now), tell dropped passes from caught ones, and get the flag pull right more often. These are the most common mistakes now (README.md has the counts).
4. Follow players better when they come back into the picture: the pieces are found for 96 % of the moments, but only 87 % end up with the right player. Then, a mask per player where two of them cross.
5. Check yards against 5 or more cones at measured spots.
5. For cameras that zoom in hard: one shared camera spot for the whole match, and the throw and the catch also when the receiver was not followed. Tell a fast swing or zoom from a cut; in uncut film some plays start late or are split in two.
5. Watch a coach use it without help, and fix where they get stuck.
6. Build a play by hand, by dragging players on an empty field. The owner asked to be reminded of this later.
7. The end of a play after an interception: when everybody slows down for more than two seconds before the run back, the replay stops too early (seen once).
8. Low, shaky video without lines: players are missed and the direction is often a guess.

## Resuming work
`npm install && npm run build && npm test && npm run e2e`. Real footage and model files are never committed, except our own small `src/ball/ball.onnx`, which was trained on openly licensed pictures only. The two small files in `src/board` are PP-OCRv5 (Apache 2.0), with the big numbers stored in half precision; the engine turns them back when it starts. Before pushing, build from a fresh clone: ignored files are missing there.

**Watching while it works:** a long video is worked through in stretches of three minutes, so the first replays are there early. A search that was stopped, or whose page was closed, goes on at the last finished stretch. In six recordings the stretches found every play that the search over the whole video finds.

**Filming check:** the app says when a video was filmed in a way it cannot read well, and how to film the next one.
