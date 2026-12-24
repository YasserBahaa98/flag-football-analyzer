# More accuracy, third round: new ideas only (24 December 2026)

**S** = a source says it (link). **I** = my inference or estimate. Nothing was run on the app or on match video. I read ball.md, players.md, systems.md, accuracy2.md, README.md, DECISIONS.md, and parts of `src/auto/spill.ts`, `src/core/contest.ts`, `src/ball/spots.ts`. All gains are guesses until the cheap test is done.

## 0. Where we stand
- 58 of 78 marked plays are fully right (38 + 20). 90 % would be 71, so 13 more plays. The fair number is still 7 of 15 on plays not looked at.
- 32 plays cannot prove a gain of 2 or 3. Compare old and new on the same plays, count "mended" and "broken", and keep a new match unseen.
- **Warning for the "who holds it" network of accuracy2.md.** S: ready-trained spotters scored near-perfectly on broadcast tennis and almost nothing on phone and court-level film (E2E-Spot bounce F1 0.130). A rule layer over ball track and poses, with nothing fitted on event labels, stayed above 0.8 on three such clips; two of them were used to tune it (https://arxiv.org/pdf/2610.38042). After fine-tuning, leaving one clip out, the spotter reached about 0.8 on two amateur clips and 0.2 on a low phone angle. I: a network trained on high school film from a press box may fail from a low sideline. Test it on another camera angle before building it in. Explicit evidence (ideas 1-4) travels better.

## 1. Which team is chasing? (1 day)
**What (I):** in the 0.4-2 s after the ball arrives, measure for each team how fast its players close in on each candidate, compared with the second before. After a catch the defence closes in. After an interception the roles flip: the old offence chases, the defenders stop or run along. After a drop nobody chases anybody. Today only the interceptor's own turn is used, plus "everybody stops".
**Fixes:** interceptions read as catches; some contested catches between opponents; some drops.
**Evidence:** S: from paths and player types alone, with no ball, the holder is right 83.7 % of the time in soccer; 87.7 % with picture crops, 89.6 % with masked training; 283 matches (https://arxiv.org/html/2512.19528v1). S: people looking at a sports picture with the ball removed find it 2-3 times more often than models, using gaze and pose, but reach only about 19-34 % (https://arxiv.org/html/2511.00261). I: so one picture of gazes is weak; movement over time is what helps. No source found tests the role flip itself.
**Cost:** nothing at run time, no file. Own code, no licence.
**Cheap test (1 h):** script over the stored replays of the 78 plays: closing speed per team, before and after. Plot for interceptions, catches, drops. **Stop** if no limit catches at least half of the interceptions read as catches while breaking at most 1 right catch.
**Risk:** play ends at once (interception in the end zone, immediate flag pull), chasers outside the picture, few interceptions to test on.

## 2. Vote over shaken runs, then ask only where the vote splits (2-3 days)
**What (I):** the reading step (flights, people, result) is cheap once ball spots and boxes exist. Run it about 30 times with small changes: spots left out at random, limits moved, foot places and camera shaken by their known errors, player linking with the second-best join. Count results.
- The majority answer replaces the single run. This mends results that hang on one limit.
- The split is the doubt. Ask one question for the play where one click removes most doubt; choose passer / throw / who / caught by what the runs disagree on.
- The film room shows: "41 plays sure, 9 to check".
- Where a video HAS a score board, its verdict is a free label for caught / not caught. Use such videos to check the doubt score on many more plays than anyone can mark. The board is then a teacher, not a need.
**Fixes:** all kinds, as "right after a few clicks"; automatically perhaps 1-3 of 78.
**Evidence:** S: Learn-then-Test gives finite-sample error guarantees, including for "answer only when sure" with the exact binomial tail (https://arxiv.org/pdf/2110.01052). S: confidence in video models does not fall enough when evidence is removed; the doubt must be tied to the evidence present (https://arxiv.org/html/2601.00138v2). I: that is why shaking the evidence beats reading a score. S: labels for uncertain joins only: 3.3 % of the work for nearly the full result (SPAM, already in systems.md).
**How many marked plays (my calculation, one-sided 90 %, one fixed limit):** to claim "at most 10 % wrong among the sure ones" you need 22 sure plays with 0 wrong, about 40 with 1, about 58 with 2, about 100 with 5. Holds only if new matches resemble the marked ones.
**Cost:** CPU only, about 30 times a cheap step; time it first. No file, no licence.
**Cheap test (2 h):** 30 shaken runs over saved spots of the 78 plays. Sort by agreement. **Stop** if the least certain quarter holds fewer than half of the 20 wrong plays.
**Risk:** steady mistakes (a drop that looks like a catch every time) do not split the vote. Ideas 1, 3, 4 have to bring the missing evidence.

## 3. The walk back: the 5-25 seconds between plays (2-3 days, uncut matches only)
**What (I):** accuracy2.md proposed the ball line of the NEXT snap. New is what lies between, which needs neither score board nor painted yard numbers. An uncut hour has it for every play; the app already looks twice a second there when searching for plays, so the boxes exist.
- *Incomplete:* the offence jogs back to the line it came from; one person goes away from the group to fetch the ball.
- *Caught:* both teams gather where the runner was stopped; the line moves there.
- *Interception or failed fourth down:* the teams change; the groups on the pitch swap ends or people.
- A drop deep downfield gives the strongest signal: 10-20 yards of walking back.
Output is a likelihood for each result, joined with the next-snap line in one chain over the match (hidden Markov, as in accuracy2.md).
**Fixes:** drops read as catches, interceptions, part of the hand-offs and never-seen short passes (gain of yards without a flight).
**Evidence:** S (from accuracy2.md, not reread): noisy detectors plus a hidden Markov model over the match: 77 % of plays typed right, 95 % when the offence side is known (https://web.engr.oregonstate.edu/~sinisa/research/publications/wacv14.pdf). S: in hockey, whistles and picture together were used to find play and stoppage (https://openaccess.thecvf.com/content/CVPR2021W/CVSports/papers/Pidaparthy_Automatic_Play_Segmentation_of_Hockey_Videos_CVPRW_2021_paper.pdf). Nobody found who uses the walk back itself.
**Cost:** almost nothing; the camera must be followed between plays at 2 looks a second (I: may need 4-5).
**Cheap test (1-2 h):** on the uncut video now being uploaded, take 20 passes, watch only the 15 s after each play on a small muted picture with the play itself hidden, and write down caught / not / changed sides. **Stop** if a person is right in under 80 %.
**Risk:** cannot be tested on the two highlight games. Camera put down or turned between plays. Short gains look like incompletions. Penalties.

## 4. Add up weak ball traces along each story (3 days)
**What:** astronomy finds objects too faint for one picture by adding pictures along every possible path ("shift and stack"). S: signals along the true path add up, those along wrong paths do not; the same works on lists of weak detections, about 30 times faster with a small loss of depth (https://arxiv.org/abs/2509.26279). S: weak-target radar joins a network's map with a Viterbi search (https://cris.bgu.ac.il/en/publications/learn-to-track-before-detect-via-neural-dynamic-programming/).
**Here (I):** take BallNet's raw map, not the peak list, from 0.3 s before to 1.0 s after contact, and add its log-odds along each full story:
 a. caught by A: the ball stays at one place *in A's own moving frame* (chest, belly or hand), so it adds up while arms and grass do not;
 b. caught by B: same with B;
 c. dropped: free fall from the contact, small sideways speed, bounce;
 d. tipped: a new free flight in a new direction;
 e. hand-off: in the passer's frame until t, then in the runner's.
Compare totals, also with the same paths moved half a yard aside (what background alone gives).
**What exists already:** `spill.ts` tests story c with spots above 0.3; peaks under 0.04 and beyond 20 a picture are thrown away. New are the raw map, the body-fixed stories a/b/e, and comparing stories instead of one-sided limits. DECISIONS.md says spots after the catch look alike for drops and catches; that was about the spots themselves, not about their place in each candidate's frame.
**Fixes:** contested catch, drops, tips at release, hand-offs.
**Cost:** re-run BallNet on about 35 pictures per catch (I: 0.1-0.4 s a play at the guessed 3-10 ms), then well under a million look-ups. No new file.
**Cheap test (2 h):** raw maps for the marked contested catches and drops, plus as many clear catches; make one body-fixed average picture for each candidate; look, then score. **Stop** if the right candidate wins in under 70 %, or if stories a and c do not separate on the clear cases.
**Risk:** BallNet finds only 22-38 % of held balls; adding does not help where the ball is fully covered. Gloves and shoes also stand still in the body frame. Neighbouring pictures share their mistakes, so the gain is less than the square root of the number of pictures.

## 5. Learn the end of the pass from made-up plays with real noise (5-7 days)
**What (I):** the weakness is few marked plays. Physics is known, and so are BallNet's faults (misses by state, false spots, 0.27 yd foot error). Make 100,000 plays in the ground-and-camera model: throw, tip at the release, deflection, drop, bounce, contested catch, interception, hand-off, pump fake. Pass them through the measured noise: real false spots and real gaps copied from the saved runs. Train a small network (sequence of spots + candidate paths, under 1 MB) to give the probability of each story and the times. It replaces about ten hand-set limits and gives one joint answer. `src/demo/sim.ts` already makes players and routes; ball flight, tips, drops and noise must be added.
**Fixes:** tips at release, short passes, throw and catch times, drops that leave a trace.
**Evidence:** S: table tennis network trained only on 140,000 made-up flights works on real film: 97.1 % spin direction; with half the pictures and 10 % missing it keeps 97.1 %, the earlier version trained without such faults falls to 67.7 % (https://arxiv.org/html/2511.20250v1). I: modelling the faults is the whole point. S: the same for tennis and soccer flights, simulated training only, with a part that predicts where a flight ends; small LSTMs, 1 ms a picture (https://arxiv.org/html/2506.05763v1). S: a soccer tracker with states "in flight / held by player i / waiting after the kick / out", deciding with a delay of 50 pictures, finds kicks with F1 0.74 against 0.66 for an older joint optimisation, 53 pictures/s on one processor core (https://arxiv.org/html/2506.07981v1).
**Licence:** own code and data. No code licence was found for the table tennis work: use the idea only.
**Cost:** under 1 MB, milliseconds on the processor.
**Cheap test (2 h):** make 300 noisy plays of four kinds (clean catch, drop, tip at release, interception) and run today's rules on them. If the rules make the same mistakes as on film, the simulator is true enough. **Stop** if today's rules are over 95 % right on them, or fail in ways never seen on film.
**Risk:** where the ball is hidden the network can only learn guesses; made-up bodies near the ball are too clean. Do not make up how people react: that must come from film.

## 6. Two-way following as an alarm for swaps (2 days)
**What:** run the player linking once forwards and once backwards over the same boxes. Where both agree the person is safe; where they part, mark a doubtful window. Inside windows only: cut and rejoin, use masks (EdgeTAM, already known), or ask. Change the answer only when the second evidence clearly contradicts, never on a weak hint. (I: the two-way test for this app.) Add two free identity marks averaged over the match (I): true body height from the calibrated camera, and stride rate.
**Fixes:** players mixed up after crossing, and the wrong receiver that follows from it.
**Evidence:** S: windows opened only where best and second-best join lie close together, masks only there, change only on clear contradiction: +1.5 HOTA and +1.7 IDF1 on SportsMOT; 94.7 % of the windows change nothing. Splitting and joining afterwards gives +7.8 HOTA (https://arxiv.org/html/2606.13033). I found no paper on forward-backward agreement as an alarm in sport.
**Caution:** whole-play joining was tried here and did not beat the app (players.md). So use this as an alarm and for cutting, not as a new linker.
**Cost:** linking twice, processor only. Masks 65 MB, optional.
**Cheap test (1 h):** turn the time of the saved boxes of d1-d5 and s1 round, run the same tracker, list where they part. **Stop** if fewer than 60 % of the marked swaps are flagged, or more than 3 false alarms a play.
**Risk:** both directions make the same mistake when the players look alike.

## 7. The ball finder learns this match's ball from flights that gravity has proven (3-5 days)
**What (I):** after the first pass over the match, take the 20-40 surest flights. Spots on them are proven balls of THIS match (colour, light, blur, compression); all other spots in the same pictures, away from any flight, are proven non-balls (this team's gloves, these cones). Train only a last small layer on BallNet's inner features, in the browser, in about a second (logistic regression, pulled towards the shipped values). Then score unclear plays again, including shorter flights that failed the limit.
**Fixes:** very short passes, unseen hand-offs and snaps, tips; also false flights.
**Evidence:** S: a small network trained during the match on a slow teacher's answers, without hand labels, beat fixed sport-wide networks and at times its teacher; people in soccer and basketball (https://orbi.uliege.be/handle/2268/234413; numbers not read). S: pseudo-labels for small targets were part of the SoccerTrack 2025 winner (https://arxiv.org/html/2602.00484). No paper found for balls with gravity as the teacher.
**Cost:** a second output from ball.onnx; seconds per match. Own code.
**Cheap test (2 h, Python):** per match, fit the last layer on spots of the surest flights of half of the plays; score the hand marks of the other half. **Stop** if balls found at the same false rate rise by under 5 points, or held balls do not rise at all.
**Risk:** learns "ball in the sky", not "ball in the hand". Add snaps and the last 3 pictures before each landing as examples. A false flight among the teachers poisons it: use only the surest.

## 8. Whistle time (1-2 days, uncut film with own sound)
**What (I):** the sound was rejected because a whistle follows every ending. But WHEN it comes tells something: soon after the ball touches the ground when incomplete, but only at the flag pull when caught and run. "Catch", then whistle within about 1 s while the catcher still runs free, speaks for a drop. It also gives the end of the play.
**Fixes:** some drops; play end; flag-pull time.
**Evidence:** S (from accuracy2.md, not reread): adding sound to close-up video raised drops found from 79 to 85 %. S: whistles and other shrill sounds were confused with cheering in older work (https://www.dcs.gla.ac.uk/~jj/publications/conference/2004/bailliem_m_cvpr04.pdf). The robot-football detector (https://arxiv.org/abs/2411.17347) gives no numbers in its abstract.
**Cost:** a narrow band filter at 2-5 kHz, own code; about a second per match (I).
**Cheap test (1 h):** in an uncut video, note for 20 passes whether a whistle is heard and when. **Stop** if heard in under 60 %, or if times for drops and catches overlap by more than a third.
**Risk:** whistles from other pitches, wind, coaches; sound reaches the camera late (0.1 s for 35 m). Never decide by it alone.

## 9. Filming advice (half a day, helps every future match)
README asks for 1080p. Add: 60 pictures a second instead of 30, shutter 1/500 s or faster where the phone allows, and the camera high. I: twice as many looks at a short pass, half the streak. A flight of 0.3 s gives 9 pictures at 30 a second and 18 at 60. An optional second phone behind the end zone, joined by sound, is the only thing that truly sees many contested catches; a later project (8-12 days).

## 10. Order
Day 1: tests of 1, 2 and 6 on stored data. Then the tests of 3 and 8 on the uncut video. Build 1 and 2, then 3 if uncut matches are the normal case, then 4. Only after that 5, fed by the outputs of 1, 3, 4. Everything goes into one sum per story, not into new if-rules.
Realistic (I): 1 to 4 together mend 6-10 of the 20 wrong plays automatically; the rest should land in "please check". 90 % fully automatic on unseen matches is not promised by anything found; 90 % after 5-10 clicks a match looks reachable.
Speed for an hour of film: 1, 2, 3, 6, 8 add no work on the graphics card. 4 and 7 look only at short windows.

## 11. Rejected
- **Molmo 2** (video pointing and tracking) to make labels: weights Apache 2.0, but its page says "research and educational use" and that some training sets are for academic, non-commercial use only (https://huggingface.co/allenai/Molmo2-8B). No ball results. Not for shipped weights.
- **Other big picture-language models as label makers**: S: about 0.1 s off on tennis contacts (2610.38042), at or below 17 % when finding a hidden ball (2511.00261). A person labels 500 plays faster than their mistakes can be cleaned.
- **Gaze or head direction of all players**: heads are about 10 pixels; best soccer orientation has 27 degrees middle error (https://arxiv.org/pdf/2003.00943).
- **Learned holder from paths only** (TranSPORTmer https://arxiv.org/html/2410.17785v2, PathCRF): needs hundreds of matches of tracking data; idea 1 takes the useful part by hand.
- **Full 3D ball networks from table tennis or soccer**: wrong ball, wrong flight; keep the training recipe.
- **Motion deblurring or super-resolution before the ball finder**: no new information, invents edges.
- **Dense optical flow or event-camera tricks on the ball**: BallNet already sees three aligned pictures; dense flow loses a ten-pixel ball moving more than its own size.
- **Point trackers (TAPIR, CoTracker) on the ball**: lose a blurred ball in hands; CoTracker's licence is not free as far as known.
- **Full test-time training of the player finder**: finding misses 0.7 %, not the bottleneck.
- **Ultimate frisbee**: only drone positions, hand labels, a student project; no pass or turnover reader found.
- **Kaggle NFL contact detection**: winners' text could not be verified; relies on league tracking chips.
- **McByte++, SAMIDARE, Occlusion-Aware SORT (2026)**: general trackers with small gains here; idea 6 takes the principle.
- **Smoothing players backwards in time**: measured already, no gain (systems.md).

## 12. Not verified
ARTHuS numbers (page refused), whistle detector figures, SynthNet numbers, licence of the tennis benchmark, first-place Kaggle write-up, code licences of the table tennis papers.
