# Where the work stands
These notes, the research and the measuring tools were moved here from the private Ideas repo on 24 December 2026. The app itself does not use this folder. This repo is public: never put match videos, pictures or marks here.

# Latest state (24 Dec 2026, evening; read this first)
- Live: `169911d`, long videos in stretches, "Go on from there", filming check. 268 unit tests, 79 browser checks.
- Ball AI v2 (`work/v2.pt`, 116 minutes of training on CC0 film) is trained and NOT live. It sees the ball in 34.3 % of pictures of a throw (live 25.1 %) with fewer strong spots (15.6 against 19.5), but whole plays got worse: Spain 37/46 (live 38), Brazil 19/32 (live 23).
- Two fixes chosen beforehand did not help: its confidence put on the old scale (37 and 19), both AIs combined (36 and 19).
- New mistakes: 376, 88, 94, 138, 239.5. Throws are found in time; the ending (caught, dropped, intercepted) flips. So the ending rules are tuned to the live ball AI and these two matches, and 61/78 is optimistic for a new match. Next: make the ending rules steady, judged with BOTH ball AIs at once, so a rule only counts if it holds for each.

# Before that (24 Dec 2026, 16:10 UTC)
- Long videos in stretches of 3 minutes (first replays early, "Go on from there" after a stop) and the filming check: finished, reviewed independently (8 findings, all fixed, each with a test), 268 unit tests and 79 browser checks pass, a fresh copy builds. Last step before publishing: one real run on a 30 second clip (scratchpad perf/n10run), then push analyzer `main` and look at the live site.
- The user has no other video and said: decide yourself.
- Accuracy: seeing the ball is the bottleneck. In throws the app reads right, the ball AI sees the ball on its curve in only about a quarter of the pictures. Enlarging the pictures 1.5x did not help. Under way in scratchpad `train/`: longer training of the ball AI on free film (CC0 high school games from archive.org) with balls thrown through it BEFORE real video compression. `get.py` downloads, `make.py` prepares, `train.py` trains from the current weights (about 2.5 hours), `evalrun.py` + `evalcmp.ts` compare with the live version on 66 marked throws (live: 25.2 % of pictures, 7.5 % by chance, 32 throws clearly seen). Only publish it when the whole chain gives at least 38/46 and 23/32.

# State on 24 December 2026, 15:10 UTC
- Live: analyzer `3aed2a1` (245 unit tests, 74 browser checks). Everything is published, nothing is left over.
- New: faster work for long matches, interceptions by the camera swinging back, far throws, nobody drawn more than 3 yards off the pitch (`onPitch` in unseen.ts), plays without lines no longer beside the pitch (`ASTRAY` in place.ts), question "What happened to the ball?" and button "Next to check" (`noThrow`, `toCheck` in contest.ts).
- Scores without the score board: Spain 38/46, Brazil 23/32 (tuned on). Third film (`hq3`, not seen before): 2 of 18, also with the right number of players (7 a side; the first run said 5 by mistake and gave the same). That film is now seen.
- Why it fails there: no team shirts, defenders right at the ball (no 7-yard rule, so attack and defence are mixed up), 7 a side, camera zooms in hard. Not like the user's matches; do not tune the app towards it at their cost.
- Of 78 plays the app was sure of 38 (35 right, 92 %) and asks about 40. With every question answered about 72 of 78 would be right (worked out, not tried with a person).
- Tried, no use: ball lying still on the grass after the catch; flipping "everybody stopped" to a drop (4 right, 2 wrong, too few). Not testable so far: next play starts from the same spot = drop (needs an uncut match with readable lines).
- One browser check ("what if: plays the new version") failed once in three runs, a timing matter on a slow computer.
- Next: a piece of the user's own uncut match; the next-play rule; plays shown while the search still runs; a new Speed report. Remind the user later of building plays by hand.

# State on 24 December 2026, before that
- Live: analyzer `b580199` (game and play chosen in two lists). On top of it, being finished: faster work for long matches (ball only searched in plays, lined up on the graphics card, two ways to unpack the video), interceptions told by the camera swinging back (`swing.ts`), all 12 points of an independent review, throws from far away (`afar`) and balls that are dropped and roll away (`pieces`), both in `flight.ts`.
- Without the score board: first match 38/46, Brazil 23/32 (20 before). Both tuned on.
- Third film: archive.org `uwwtvwi-Fall_25_Intramural_Flag_Football_Championships`, 3.5 hours, three matches, one camera with strong zoom. CAREFUL: minutes 88 to 107 were already used on 23 Dec (`uww.mp4` = 5280 to 6180 s; `m2.mp4` = 5520 to 6420 s). On that part 0 of 14 plays fully right. Unseen until measured: `hq3/m3.mp4` = 2561 to 3461 s (Young Rich v Fettyboyz, start of the second half), 18 plays marked by eye before any answer of the app. Further unseen parts: 700 to 2400 s, 9600 to 12800 s (both teams in black).
- What goes wrong with such a camera: catchers are out of the picture until the ball arrives, so no pair of people fits the throw; the lens and the height of the camera are guessed anew for every play and come out 10 to 17 yards high; quick zooms at the snap look like cuts. Ideas: one shared camera spot per match, report throw and catch also when the catcher was not followed, tell a whip of the camera from a cut (blur).
- Research with ranked ideas: `research/accuracy3.md`.

# Latest state (24 Dec 2026)
- Everything is published: flag-football-analyzer `8c7bddf` (194 tests, 71 browser checks). There is no unpublished patch any more.
- First game 38 of 46 fully right (32 before). Second game 20 of 32 (14 before); on the half kept aside 7 of 15 (5 before). That half has now been looked at, so a next honest score needs new footage.
- Still wrong: two players jump for one ball (path fits both within 0.04 to 0.4 yd), dropped passes shown as caught, very short passes at the goal line.
- Tried without success: where the catch happened does not tell drops from touchdowns.
- Idea: one click "who has it?" in the replay for contested catches; look for the ball in somebody's hands after the catch.

# State on 23 December 2026, 23:20 UTC (newest first)

Goal of the user: at least 90 % of plays fully right (passer, throw, catch, receiver, result). They also sent a second match (USA v Brazil, uploaded, private: never commit or publish it or pictures of it).

NOT published yet: `unpublished.patch` = all changes on top of analyzer main at dfa0440 (`git apply`). Contents: drops (`spill.ts`), throw after the play was over (`sack.ts`), ball slipping out of the hand (`slips`), slow flights, camera followed through fast swings with any lens (`fitAnyLens`, `smeared`, `held` in view.ts and plays.ts), play goes on while the camera races, pictures on the video's own grid (`onPicture`), score bar letters not taken for balls. Reviewed independently; all findings fixed and tested (tests/drop.test.ts, tests/swing.test.ts).

Scores: first match (all 46 plays used for tuning): live 32, now 38 (one mark corrected after a blind second look). College match from archive.org, 8 a side and zoomed in far: low (1 of 8 at the last count).
Second match of the user: first score with the code as it is, before any tuning, is being measured (scratch folder `bra`: search.py, prep.py, chain.sh; marks made blind by two markers in `bra/marks/a` and `b`).
Left: that score, tests, build, browser checks, player benchmark (89.3 % or better), README numbers, publish, report.

# State on 23 December 2026 (newest first)

The user asked for: camera kept between plays, no sideline stutter, 95 % accuracy, flag pull shown, better animations, guardrails for the graphics card ("very important"). Plays 5 and 6 were named as bad.

Done in flag-football-analyzer (see its last commits): camera kept (`kept` in Replay.tsx), smooth sideline camera (`rail.ts`), graphics card rules (`core/care.ts`), duels, signs and animations (`core/duel.ts`, `scene3d.ts`), flag pull as a guess with "?" (`auto/pull.ts`, `core/pull.ts`), leaps no longer cut the catcher off (`landed` in people.ts), takeover of leftover paths and referees outside the line (reading.ts), passes seen in two halves (throws.ts).

First part live at 2ea7d25 (reviewed independently, all findings fixed, 71 browser checks). Second part after it: play 5 fully right (`runner.ts` runsOn, `outside` in reading.ts) and the question "Was it dropped?" (`wentDead`).

Measured by eye marks of 46 plays (private, not in any repo). ALL plays have now been looked at; nothing is unseen any more, so a new video is needed for the next honest number.
| | 13 plays first seen at the end | 33 plays tuned on | same 33, version before (013e5b5) |
|---|---|---|---|
| passer | 13 | 30 | 28 |
| throw | 13 | 28 | 21 |
| receiver | 13 | 28 | 20 |
| result | 11 | 24 | 19 |
| everything | 9 | 23 | 17 |
The version before scored the same 9 of 13 on the unseen plays, so the gain in events is only on tuned plays. Runner's marker on the real runner at the end: 18 of 32 before, 24 of 32 now (unseen 7 to 8 of 10).
Flag pull: right moment 13 of 22, right defender 10 of 22 (unseen 4 and 3 of 7).
Player benchmark (six plays): 89.0 % before, 89.3 % now. ALWAYS run it (tools/events/var.sh) after touching people.ts or reading.ts: a first version of `landed` pulled it down to 76.5 %.

Biggest remaining mistakes: dropped passes shown as caught (6 of 7), runners lost in a crowd (363.5, 388, 447, 94.5), then 340.5 and 356.

What did not work: telling a dropped pass from a caught one by the ball spots after the catch (caught ones score as high). Stripes on the referee's shirt: too small in the picture.
Known hard: 340.5 and 356 (long throws from one end of the field to the other, most players out of the picture), 222.5 (ball seen in 5 pictures only), 468.5 and 546.5 (sack read as a throw), 490 (handoff), interception returns.

Tools for this: `tools/events/` (paths inside point to the old scratch folder).

# Flag football analyzer: where the work stands (23 December 2026, 11:30 UTC)

**UPDATE 23 Dec, later: live at 013e5b5.** The user's report showed the ball AI failing on their graphics card (engine bug with 9 input channels in NHWC; the file now has 12, `src/ball/ball.onnx`), and plays cut short by a second burst (SOONEST in plays.ts). Both fixed, tested and live. Waiting for: a new Speed report (time of the ball search). Known: the interception return at 153.5 still ends about 2 s early. Next: players who come back into the picture. Any repacking of a new ball AI must add the fourth colour value too (tools: gpu check in the analyzer's e2e/ball.mjs).

**UPDATE: all code below is on the analyzer's main branch. The first publish failed (ball.onnx was ignored by git, so it was not uploaded); fixed in the commit after 790a21c. Live since 18d72f4 and checked. Left: a new Speed report from the user, then players who come back into the picture, and the reminder about building plays by hand.**

Repo: YasserBahaa98/flag-football-analyzer (`main`). Live: 86877ca. Everything below is NOT published yet.
`unpublished.bundle` holds `main` on top of 86877ca, with the ball work AND the tour merged (11:45 UTC).

Restore, in a clone of the analyzer: `git fetch <path>/unpublished.bundle main:work`. If the container is still alive it is already in /home/user/flag-football-analyzer.

## State on 24 December 2026 (newest, read this first)

- Published: ghost players kept outside the camera's view (`src/core/unseen.ts`: `ahead`, `around`, `everywhere`), one-click question "Who came down with it?" (`src/core/contest.ts`), score board reader (`src/board`, `src/core/scores.ts`). Two independent reviews done, all findings fixed.
- Scores: USA v Spain 38/46, with the board 40/46. USA v Brazil 20/32, with the board 22/32. The board rules were tuned on both games; a fair new number needs a new match video.
- Ideas ranked in `research/accuracy2.md`. Next: use the board for which team is which, missed touchdowns and interceptions; a small "does this player hold the ball?" AI trained on the CC0 Belmont films (1080p .ts files; players are minors, never publish pictures); poses of the catcher's wrists.
- Scratch tools (may be gone): `ocr/s.ts` (board rules on both games), `ui/board.mjs` (presses the button in the real app), `ends/back.ts` and `ends/left.ts` (where players who left and came back were put).

## What the user asked for (still open)
1. Replay accuracy is the top priority: research tools and algorithms, players off the pitch, the ball hardly ever seen. Work reviewed by an independent reviewer.
2. A tutorial for first visitors, with a button to start it again.
Done and live already: deleting games; lines that followed the camera.

## Scores (six marked plays, all used for tuning, so expect less elsewhere)
| | live | now |
|---|---|---|
| right player, right place | 78.2 % | 89.0 % |
| followed for 90 % of the play | 35/60 | 45/60 |
| typical distance | 0.63 yd | 0.28 yd |
| snap error | 0.28 s | 0.03 s |
| ball right | 30.9 % | 89.9 % |
| over 1 yd off the pitch | 0.8 % | 0.4 % |
Extra unmarked plays checked by eye: 94.5, 213, 37, 376, 144 read right (213 and 376 only after fixes), 222.5 missed a very short pass (marked unsure). 84.5 gets no replay: the clip starts after the snap.

## Next steps, in order
1. DONE: ball AI v1 judged and not taken (false spots 3.6 against 3.2 per picture; ball right 80.9 % against 89.9 %). v0 stays.
2. DONE: tour merged, 131 unit tests pass.
3. DONE: reviewed (publish after fixes); all findings fixed and tested, hidden plays scored. First hidden score live to new: right figure 95.2 to 95.3 %, distance 0.64 to 0.19 yd, swaps 14 to 4, snap 0.20 to 0.03 s, ball right 40.0 to 68.6 % (75.2 % after the passer fix that this same test showed the need for).
4. tsc, all vitest, build, e2e (alone), whole-app run, look by eye. Update README and PROGRESS numbers.
5. Push to main, check Pages and the live site. Report honestly, including that 5-10x was not promised and that the ball AI has not been timed on a real graphics card. Ask for "Go through the video again" and a new Speed report.
6. Later: remind the user about building plays by hand.
Player research is finished (`research/players.md`). Best next gain for following players: raw paths reach 96 % of player moments on three plays, the finished replay only 87 %, mostly players who come back into the picture; untried idea: always hold five per team. Second: EdgeTAM masks at crossings only (one play tested, 88.8 % against 82.1 %, speed in the browser unknown). Do these after publishing.
Dropped: six tiles per picture (no gain). Optional: shared camera spot for misplaced plays.

## Rules
Totally free; no pull request unless asked; push straight to the analyzer's main. Never commit the match video, pictures or marks from it; never train a model we give away on it. Marks and prepared plays exist only in the container's scratchpad (`acc/truth`, `acc/win`); if it is gone, the user has to upload the video again and marks must be redone.
Tools are in `tools/` (paths inside point to the old scratchpad).
