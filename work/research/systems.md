# Other systems, the field/camera part, and the correction screen
Marks: **[M]** measured here on this video, **[C]** claimed by others (link), **[G]** my guess or a sum on paper. Scripts and raw numbers: acc/work/field (README there). Test plays were not used.

## 0. In short
1. **Cheapest big gain found: the feet point is too low.** The app uses the bottom of the box, which lies under the front foot; hand marks lie between the feet. The difference is about 6 % of the person's height, always the same way. Lifting the point by that share takes the error against hand marks from **0.62 / 1.09 yd (middle / 90th percentile) to 0.27 / 0.52** [M: 170 marks in d1-d3, the share always taken from the other two plays].
2. **The field fit is good in most plays and plainly wrong in a few.** The same feet placed by today's camera and by a much stricter one differ by 0.17 yd in the middle case, 0.50 at the 90th percentile [M]. It is off by 1 yd or more at 94 s and 213 s (1.1 and 1.6 yd), by about 29 yd along the field at 84 s, and at 222 s no lines were used.
3. **Outside positions mostly do not come from the field fit.** Of 27 positions more than 1 yd outside, 25 stay outside with the strict camera; the pictures show mostly people who really had stepped out as the play ended (2.4).
4. **One camera spot for the whole video holds and is worth building** (2.2): checked at 313 s and 477 s too. It should repair the misplaced plays (94 s and 213 s fit the shared spot; 84 s and 222 s were not tried) and gives a pitch edge that can be trusted.
5. **None of this fixes swapped or missing people**, which do more harm than half a yard. The makers of American football tracking data from film whose process is described use people to correct it. A screen that asks about doubtful moments only is the most certain way to a large gain (section 3).

## 1. What others do
| System | How | People's part | Accuracy | Copy |
|---|---|---|---|---|
| **Hudl IQ** (American football, film) [link](https://hudl.com/blog/how-hudl-iq-creates-football-data) | field lines found by AI and drawn over every picture; people found in every picture; referees removed | people check the field overlay, name players, **join paths when a player leaves and returns, keep paths on the right player when groups meet**; warnings for impossible speeds and a tackler too far from the ball | about 60 hours of work per game, 16 h turnaround; no error figure [C] | the kinds of question to ask, and the warnings |
| **Sportlogiq** (All-22) [link](https://www.sportlogiq.com/2020/04/23/elementor-2593/) | field template on every picture; sideline and end-zone film together; follows the point **between the feet**; 10 a second | its site speaks of over 96 % "with manual correction" within 18 h for one product [link](https://sportlogiq.com/en/technology/) (seen in search only, sport unclear) [C] | no yards given | the point between the feet; the roster fixes who can be on the field |
| **SkillCorner** (soccer broadcast) [link](https://www.skillcorner.com/articles/does-camera-position-and-capture-style-affect-tracking-quality) | people outside the picture are **estimated by a model and flagged** | not said | 90-98 % of players identified, by camera spot [C] | flag, never show as seen |
| **Three commercial broadcast trackers, tested independently** [link](https://arxiv.org/pdf/2508.19477) | against stadium cameras | - | position error (RMSE) 1.68-16.4 m overall; **about 1.1 m when the player was seen**, 4.6-12.2 m when not [C] | the honest yardstick: 1 yd when seen is commercial level |
| **SoccerNet game state winners** [2025](https://arxiv.org/html/2508.19182v1), [2024](https://arxiv.org/html/2504.06357) | paths first **split** wherever shirt or number disagrees, then **merged** if a person could have run the gap and the look agrees; fixed camera reduced to turn/tilt/roll/zoom, plus lens distortion | none | best 63.9 of 100 (GS-HOTA) [C] | split, then merge; one camera spot |
| **GTA-Link** [link](https://arxiv.org/html/2411.08216v1) | the same as an after-step on any tracker | none | ByteTrack identity errors 3147 to 2107 and 4558 to 3149 [C]; licence not checked | the idea |
| **BroadTrack** [link](https://arxiv.org/html/2412.01721v1) | tripod model over a whole game; lines plus background motion in one fit | none | middle error 2.4 px; distortion helped most [C] | the camera model; licence not checked |
| **PTZ-Calib** [link](https://arxiv.org/html/2502.09075v1) | 30-50 pictures around one spot tied together once, then every picture is placed against them | 2-4 pictures matched by hand | 0.12 degrees, 0.08 m on made-up data [C] | one map per video |
| **Nie et al., Amazon** [link](https://cdn.amazon.science/2c/75/0f3bbae44ac7aed02c700bed0694/a-robust-and-efficient-framework-for-sports-field-registration.pdf) | learned points and lines plus tracking on American football | none | 0.22 m average, 0.18 m middle [C]; no weights found | shows about 0.2 yd is the level to aim at; we are there in most plays |
| **SynLoc 2026 winner** [link](https://arxiv.org/html/2609.02705) | cuts out each person and finds **the ground point under the hips** with a pose model | none | 97.4 against 76.2 for a one-look model (score at 1 m) [C] | a second, larger look at each person for the feet |
| **Rugby sevens, few labels** [link](https://ar5iv.labs.arxiv.org/html/2204.04049) | person gives names to about 6 short path pieces per player, the look model learns from them | grid of path pieces | IDF1 about 76-84 on clips; full game recall only 54 % [C] | name pieces, not pictures |
| **SPAM labels** [link](https://arxiv.org/html/2404.11426v1) | only the joins the model is unsure of go to a person | one click per join | 3.3 % of the work gave nearly the result of full labels [C] | the strongest case for asking only about doubtful joins |
| **Hudl with Encord** [link](https://encord.com/customers/hudl/) | AI first, people fix with split/merge | yes | about 10 h to 1 h per job (seen in search only) [C] | split/merge as the basic action |
| Roboflow football, AutoScout [1](https://roboflow.com/blog/american-football-player-tracker) [2](https://patrick15yao.github.io/projects/autoscout.html) | RF-DETR + ByteTrack; lines and hash marks + homography | none | no position or identity error published | nothing we lack |

Found nothing useful: SkyCoach (quick replay only), GoArmy Edge (plays are drawn by hand), TeamXStream, Sportsbox, Veo, Trace, Pixellot and Catapult (nothing published on method or error). **No product or open project was found that turns one-camera flag football film into 3D by itself.**
**People outside the picture:** predictions miss by 5.4 m in the middle case, 7.3 m on average ([soccer](https://export.arxiv.org/pdf/2311.14642)) [C]. So draw them as unknown, or let them wait, as the app does.

**Ranked, what to copy:** (1) ask a person about doubtful joins only; (2) split paths at every doubtful meeting, then merge with rules on speed, shirt and head count; (3) the point between the feet, first by the simple lift in 2.5; (4) one camera spot and one lens per video; (5) automatic warnings (too fast, outside, six in a team, ball far from its carrier) that turn into questions; (6) flag what was not seen.

## 2. Field and camera
### 2.1 Today, measured [M]
22 plays of the first 280 s (stored replays rev/check4; two test plays and the two plays without a usable fit left out), 62,694 one-yard pieces of painted line looked up in full-size pictures:
- Line to paint: middle 1.0-1.3 px (0.05-0.09 yd) in most plays, 90th percentile about 3-7 px (0.26-0.47 yd). Worst: 84 s, 94 s, 213 s. The high end includes numbers and hash marks taken for lines, so it is an upper limit.
- The camera should have one height and spot. Over 26 plays the height runs from 5.10 to 5.82 yd, and the spot, leaving out 84 s and 213 s, from 34.3 to 35.4 along and -11.1 to -13.2 across. These errors mostly cancel against zoom and tilt, which is why the lines still fit.
### 2.2 One spot for all plays [M]
Shared: camera spot and height, lens bend that grows with zoom, middle of the lens, places of the painted lines. Per picture: turn, tilt, roll, zoom.
| Fit (second measurement: 619 pictures, 60,897 pieces) | middle | 75th | 90th percentile |
|---|---|---|---|
| spot + lens bend by zoom | 0.43 px | 1.09 | 3.11 |
| + middle of the lens | 0.40 | 0.98 | 2.61 |
| + line places free | 0.33 | 0.80 | 2.18 |
| **+ both** | **0.32** | **0.66** | **1.54** |
| same, without roll | 0.33 | 0.74 | 1.96 |
- Same first measurement, same scoring: today's zoom and turn with one spot and *no refit* 2.7 px; refit with one spot 0.56; lens bend by zoom 0.50; all 0.39.
- Spot: 34.8-34.95 along, -11.5 to -12.3 across, 5.55 high. The across value trades against the line places, so trust it to about 0.4 yd.
- Lens: bend k1 = 0.008 + 0.08 x (zoom - 2), with zoom and distance in picture heights. It matters when zoomed in, and nothing in the app models it.
- **The painted field is not exactly 70 x 25.** With the yard lines as ruler, the sidelines come out 24.3-24.7 apart, the left end line about 0.55 yd inside its place, the right goal line 0.15-0.3 outside. Part of this may be lens the model misses (a free pixel shape still improves the fit, to an unlikely value), so not better than 0.2 yd.
- **It holds later in the video**: with spot, lens and line places from the first 280 s simply held, the lines at 310-323 s lie within 0.64 px and at 474-487 s within 0.23 px (middle case; today 1.51 and 1.56). Freeing the spot again does not help (0.67, 0.28).
- **Seen from above** (out/maps.png, top today, bottom one spot, both from pictures of all plays laid over each other): the one-spot map is sharp, with straight lines, hash marks along both sides and the middle, and readable numbers. Today's is smeared at the near sideline and in the right end zone. This map can also serve as the drawn field in the replay.
### 2.3 What that means for people [M]
4,740 player positions, today's camera against the one-spot camera: along the field middle 0.05, 90th percentile 0.21; across 0.12 and 0.43; together 0.17, 0.50, 99th percentile 2.06 yd. Per play the shift is under 0.25 yd in 18 of 22; larger at 94 s (1.08 across), 213 s (1.64 across), 246 s (0.41 across), 166 s (0.38 along).
### 2.4 Where outside positions come from
Seen people of the 22 plays: 36 of 4,740 positions are more than 0.5 yd outside, 27 more than 1 yd, in nine short episodes in seven plays, all in the last second or two [M]. Looked at one by one (out/outside.jpg):
- **Really outside: 3 episodes** (32.5 s twice, 138.5 s), after a run over the end line or sideline.
- **On or just over the line: 3** (56 s, 80 s, 129 s). The one at 129 s was jumping; a jump looks like standing farther away.
- **Not clear whether it is the player or someone standing there: 2** (80 s, up to 4.9 yd; 201 s).
- **Wrong: 1** (9 s), a place the app filled in, lying by the bench.
So do not push everyone inside: that would bend true runs. Instead (a) end the play at the flag pull or step out, (b) never fill a gap to a place outside, (c) turn "outside for over half a second before the end" into a question, (d) repair the misplaced plays with the shared spot. Not covered: 84 s and 222 s, where no strict camera could be fitted, so "outside" there may well be the placing. The user's complaint may come from such plays.
### 2.5 Design
1. **Pass 1**: as today, per play. Then measure paint along the *expected* lines in the 960x540 looks (see `measure` in lib.py: brightness across the line, median along each yard, strip with darker grass on both sides, search 1.2 yd or 26 px). Store only the points: about 100 per look.
2. **Spot vote**: median spot of plays with `laid`; members within 1.5 yd and 6 % height. Two groups mean the camera was moved: two spots.
3. **Joint fit** over all members (`Fit` in globalfit.py): weighted least squares that ignores outliers; per-picture unknowns are solved away first, so the big system has only about 25 unknowns. In the browser this is a few million small sums per round, seconds on one core [G].
4. **Pass 2**: each play, also those that failed alone, is solved with spot and lens fixed, so only turn, tilt, roll and zoom are left (two known points are enough to start). Between line looks use the follower's motion, corrected smoothly, as `polish` does.
5. **Accept** only if the middle error is under 1.5 px and at least 12 pieces show; otherwise keep today's answer and the doubt.
6. **Data**: `View` gets `lens {k1, k1z, cx, cy}` and `paint` (measured line places); `toField`/`toImage` bend the lens and stretch painted places to 0..70 and 0..25. Old plays have no lens, so nothing changes for them. For smaller videos without paint keep today's path.
7. **Feet noise is lopsided.** One picture row is 0.025 yd deep near the camera, 0.075 mid-field and 0.17 at the far sideline (zoom 2) [G, geometry]. A 3-row error at the far side is half a yard.
8. **Feet (do this first, it is one line).** At detection, in `followPeople` and `feet` in people.ts: `y -= 0.06 x` (picture height of a 1.88 yd person standing there, from `toPicture`). Measured share 0.053, 0.064, 0.061 in d1, d2, d3.
   Limits: one video, one marker, boxes from the processor version of the AI; check the share again on the graphics card version and on other footage. The shift is nearly the same for everyone, so distances *between* players gain less than the numbers suggest.
9. **Smoothing is not the bottleneck** [M]. Against hand marks, unsmoothed, today's smoothing and a two-way Kalman smoother with lopsided noise all give the same (0.62, 0.63, 0.63 yd; after lifting, 0.27 unsmoothed and 0.27 with the two-way one, whose 90th percentile is worse, 0.64 against 0.52). Keep today's.
10. **Better pictures of people matter little for the feet row**: boxes of the app and of a slow, careful pass differ by 1 row in the middle case, 3.5 at the 90th percentile (0.16 / 0.41 yd). The careful pass has the same box-bottom habit. A pose model that finds the ankles could go below 0.27 [G]; try it only after the lift.
11. About 9 % of hand-marked, clearly visible players (16 of 185) had nobody followed within 25 pixels at that moment [M]. That is a finding and linking problem, not a field problem.
### 2.6 Rejected
- Learned field-line models: PnLCalib and No-Bells-Just-Whistles are for soccer; PnLCalib's code is GPL. The Roboflow field sets found are soccer or have no licence shown. None knows this field, and plain line finding already reaches 0.3 px.
- A stitched panorama from background details: not needed where paint shows, since the paint itself is the map. Keep as an idea for fields without lines.
- Fitting the field from players' positions, or using box heights when paint shows: both weaker than lines.
- Dropping roll: costs 0.4 px at the 90th percentile for nothing.
- Models that predict unseen players: errors of several yards, and it would look like evidence.

## 3. The quickest correction screen
**Principle: ask, do not make them search.** The person never draws boxes; every answer is one key or one click and becomes a fixed rule (same person / not the same person / plays / does not play), after which the *whole play* is worked out again. One answer can therefore fix several mistakes and cancel other questions.

How many risky moments there are today [M, 26 plays]: 11.7 meetings per play in the picture, 4.6 of them between equal shirts; 0.8 gaps over half a second; 3.7 late starts or early ends.

**One screen, four steps per play, next play opens by itself**
1. **The ten.** Picture at the snap, ten rings in team colours. Click a ring to remove it, click a person to add them, right-click to change team. Space = right.
2. **Doubtful meetings**, worst first. The second around the meeting plays in a loop at half speed, enlarged and held steady by the field map, with two coloured rings. Space = right, S = swapped, U = cannot tell (path is cut and shown as unsure).
3. **Lost and found.** "Where did this one go?" Numbered people; press the number, 0 = left the picture.
4. **Ball.** Click who has it after the snap; arrow keys to the throw, T; click who catches, or I for incomplete. The ball then follows its carrier or the flight between those points, marked "set by you".

**At any time:** drag a ring to correct a place (the path is worked out again between fixed points); hold the mouse on a player while the video runs at half speed to trace them, snapping to the nearest found person. Z = undo. A bar shows "3 questions left"; finished plays get "checked by you".
**Order of questions:** doubt x seconds of path at stake, double for equal shirts and for passer or catcher. Stop asking below a limit; a "check everything" switch shows the rest.
**Time** [G]: about 3.5 s a question (1.2 s loop, 1.35 s to decide, 0.3 s key); 4 questions, 6 s for the ten and 15 s for the ball make 35 s a play, so 25-30 minutes for about 50 plays, or 12-15 without the ball. For comparison, full marking by hand took 10.45 minutes per minute of ice hockey ([CVAT](https://arxiv.org/pdf/2205.10949), seen in search only) [C].
**Needs from the linker:** for every join its margin over the second-best choice, and support for fixed joins and forbidden joins. Build these first; the screen is thin on top of them.

## 4. Trap for everyone using the bench
`fps=8:round=down` in ffmpeg gives the **last** picture of each eighth of a second, so a bench picture labelled 237.000 s is really the one at 237.12 s (checked by comparing pictures) [M]. Labels are 0.08-0.12 s early. That is up to about a yard for a sprinter when compared with hand marks by label. `real()` in ts/feet.py gives the true time. The app itself asks for exact times and should not be affected (not checked).
