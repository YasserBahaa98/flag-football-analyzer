# Following the ball for the whole play
Marks: **M** = measured here; **C** = claimed by others (link); **G** = my guess. Work files: `acc/work/ball` (README there).

## Short answer
1. **Build our own small ball finder (BallNet)** that looks at three neighbouring pictures at once, at full size and full picture rate, after the camera movement has been taken out. No free, ready-made finder for American footballs with clean terms turned up.
2. **Join its spots with a whole-play search**: "held by person i / in the air / on the ground", with throws as curved flights between two people. The search decides, not the single picture.
3. Keep RF-DETR 'sports ball' as a second opinion, mainly for the ball lying before the snap and carried close to the camera.

## Ranked list
## Measured on d1-d5 and s1 (**M**)
Every third hand-marked picture, 184 in all; "found" = a spot within 12 pixels of the mark. Marks as corrected on 23 December. BallNet v0 had 20 minutes of training (planned 35, cut short); it never saw this video. The logo and score bar are masked by hand. Off-pitch spots are NOT removed yet, so the false counts include spectators.

| | limit | held (103) | air (59) | ground (3) | share of spots that are the ball | false per picture |
|---|---|---|---|---|---|---|
| BallNet v0 | 0.6 / 0.5 / 0.4 | 8 / 15 / 22 % | 44 / 66 / 76 % | 0 / 33 / 67 % | 14 / 8 / 5 % | 1.1 / 3.2 / 7.4 |
| RF-DETR small, six tiles | 0.3 / 0.2 / 0.1 | 7 / 14 / 42 % | 34 / 46 / 64 % | 33 / 67 / 100 % | 11 / 8 / 5 % | 1.3 / 2.6 / 8.1 |
| both together | same pairs | 12 / 23 / 48 % | 56 / 75 / 88 % | 33 / 67 / 100 % | 9 / 6 / 4 % | 2.5 / 5.8 / 15.2 |

Found per play, all states, at the three limits (strict / middle / loose):

| | d1 | d2 | d3 | d4 | d5 | s1 |
|---|---|---|---|---|---|---|
| BallNet v0 | 21/21/32 | 19/27/38 | 31/48/62 | 12/35/42 | 21/33/42 | 19/33/33 |
| RF-DETR six | 32/47/63 | 19/27/43 | 24/34/62 | 12/27/62 | 3/6/33 | 19/24/52 |
| both | 37/47/68 | 27/35/54 | 41/62/79 | 19/42/69 | 24/36/58 | 19/33/52 |

Share of spots that are the ball, and false spots per picture, by play and by what the ball was doing (strict / middle / loose):

```
---- share right % (false per picture), strict / middle / loose
v0 d1 18% (0.8) / 6% (2.6) / 4% (6.9); d2 20% (0.7) / 9% (2.8) / 5% (7.6); d3 21% (1.0) / 12% (3.1) / 7% (6.9); d4 4% (2.4) / 6% (4.6) / 4% (8.4); d5 12% (1.4) / 7% (3.7) / 4% (8.1); s1 33% (0.3) / 12% (2.3) / 5% (5.9); when held 6% (1.1) / 4% (3.4) / 3% (7.6); when air 27% (1.2) / 19% (2.8) / 10% (7.0); when ground 0% (1.3) / 11% (2.7) / 10% (6.3); when unseen 0% (1.0) / 0% (3.3) / 0% (7.8)
six3 d1 60% (0.2) / 26% (1.1) / 8% (6.4); d2 5% (3.5) / 5% (5.6) / 3% (11.7); d3 13% (1.4) / 10% (2.8) / 5% (9.8); d4 23% (0.3) / 15% (1.4) / 8% (6.6); d5 8% (0.3) / 5% (1.1) / 5% (5.8); s1 11% (1.3) / 6% (3.2) / 6% (7.1); when held 4% (1.5) / 4% (2.9) / 5% (8.2); when air 24% (1.1) / 16% (2.4) / 7% (8.4); when ground 17% (1.7) / 20% (2.7) / 9% (10.7); when unseen 0% (0.7) / 0% (1.7) / 0% (6.2)
both d1 23% (1.0) / 9% (3.7) / 4% (12.9); d2 6% (4.3) / 4% (8.3) / 3% (18.8); d3 13% (2.5) / 8% (5.9) / 4% (16.5); d4 6% (2.7) / 6% (6.0) / 4% (14.9); d5 11% (1.7) / 6% (4.7) / 4% (13.6); s1 9% (1.8) / 5% (5.6) / 4% (12.8); when held 4% (2.6) / 4% (6.3) / 3% (15.5); when air 19% (2.3) / 12% (5.3) / 6% (15.1); when ground 10% (3.0) / 11% (5.3) / 6% (17.0); when unseen 0% (1.7) / 0% (5.0) / 0% (13.7)
```

- **On all 547 marked pictures** BallNet v0 at 0.3 finds 82 % in the air, 38 % held, 62 % on the ground (8 marks only), with 12.4 false spots a picture.
- **Flights** (`flights.py`: v0 spots joined into smooth curves on the camera-corrected ground picture, settings written once, not tuned): **9 of 11 marked flights found**, 135 of 175 marks in the air covered (77 %). That is 4 of 5 throws and 5 of 6 other flights (snaps, and one early toss in d2). The found ones start within 0.08 s of the marked first picture in the air. Missed: the throw in d1 and the snap in d5. The long throw in d5 is followed only for its first half.
- The same run also gives **36 false curves in six plays** (arms, legs). The best curve is the ball in 5 of 6 plays; the search over holders below has to throw out the rest.
- **One picture alone is far too weak**: even at the strict limits about 9 of 10 spots are wrong. The held ball is the open problem.
- Read these numbers with care: six plays, one match, one camera, and 3 ground marks in the table.

### 1. BallNet, own model
- In: picture before, this one, one after (outer two moved onto the middle one with the camera movement the app already follows); out: heat map at half size. 0.71 M weights, 10.9 billion multiplications for 1280x608 (**M**), about 3 MB as 32-bit, 1.5 MB as 16-bit. On the user's card about 3-10 ms a picture (**G**, not measured).
- Training on this machine works: 16 crops of 128x128 forward and back in 0.47 s on one busy core (**M**); first run 50,944 crops in 20 minutes, loss 1.11 and still falling (**M**). Second run (v1): see below.
- Risk: medium. Held balls half covered by arms stay the hard case; a dark ball on a dark shirt cannot be seen by any model, so the search below must bridge it.

### 2. Moving small things, no model
- Subtract the camera-corrected pictures 2 before and 2 after; what is left is what moved. **M** on d1: the ball in the air stands out as a small separate blob, but there are 134 blobs a picture in all (limbs, spectators), so it only works together with a curve fit and person boxes. Useful as extra candidates in flight; not scored, because BallNet already gets the same picture differences. Same idea in Parisot and De Vleeschouwer (**C**, https://research.dial.uclouvain.be/bitstreams/0a898cd0-e3b3-46a8-ad33-d9bc48de1127/download). Own code, no licence question.

### 3. RF-DETR small, class 'sports ball', on full-size tiles
- Already shipped; code and weights Apache 2.0 (https://huggingface.co/onnx-community/rfdetr_small-ONNX), trained on COCO. Six tiles cost six looks a picture: about 50 ms on the user's card (**G**, from 8 ms a look); 2 to 4 s a picture here on a crowded processor (**M**).

## Licences: code, weights, training pictures
| What | Terms | Safe for a model we give away? |
|---|---|---|
| Open Images V7, 184 hand-picked American footballs | boxes CC BY 4.0, pictures listed as CC BY 2.0 (https://storage.googleapis.com/openimages/web/factsfigures_v7.html#licenses; Google does not guarantee each picture's licence) | **Yes**, with credit; ids are in `work/ball/web/oi_boxes.json` + `oilist.py` |
| Taunton flag football, 2 games, 1080p | uploader TCAM TV marks them CC0 (https://archive.org/details/tcamtvmav-Taunton_Flag_Football_League_14_Under_Semi_Finals, ..._10_Under_Semi_Finals) | **Yes** by licence. It shows children: use for training only, never publish the pictures |
| Belmont and Hill Country high school games | CC0 / public domain on archive.org (e.g. https://archive.org/details/snafuinfinityfootball_092625-vs-lexington) | **Yes**, not used yet; 480p only as offered |
| Pasted footballs, own drawing and blur | cut from the Open Images pictures above | **Yes**, same credit |
| The user's own match video | private | **No**, not without the user's clear yes. Used here only to measure |
| Fanatics Flag Football Classic on archive.org | marked CC BY, but a copy of a YouTube upload by someone else | **No**, the uploader may not own it |
| MOTAF / AFMOT (players) | CC BY-NC, no redistribution (https://huggingface.co/datasets/rinost081/AFMOT) | **No** |
| NFL sets on Kaggle | helmets and tracking data; rules page could not be read from here | **No**, treat as competition-only |
| Roboflow 'FlagFootball' (Ball class) | CC BY 4.0 according to a search result (https://universe.roboflow.com/j-riede/flagfootball) | Probably, but the site answers 403 from here and downloads need an account |

## Looked at and rejected
- **WASB** (https://github.com/nttcom/WASB-SBDT): code MIT; weights for soccer, tennis, badminton, volleyball, basketball only, their own terms not stated. The weights load in our rewrite (`wasbnet.py`), 1.5 M weights, but were not scored. Good fallback layout.
- **BlurBall** (https://github.com/cogsys-tuebingen/blurball): code MIT, table tennis only, weights' terms not stated. Its idea, learning the blur streak, is worth copying later.
- **TOTNet** (https://github.com/AugustRushG/TOTNet): code MIT, racket sports, main data research-only.
- **TrackNet v2-v5**: racket-sport weights; v4/v5 add the picture differences we get from camera correction.
- **SAM 3**: own licence with conditions; summaries say commercial use is allowed, the licence text itself could not be opened. Not needed so far.
- **OWLv2, Grounding DINO**: only as label helpers; licence not checked, not run.
- **RF-DETR medium/large**: Apache 2.0, 121 and 486 MB (large is over the 100 MB limit; 245 MB as 16-bit). Not run: no time.
- **box2boxcam soccer balls** (CC BY 4.0, https://huggingface.co/datasets/Totorotibo84/box2boxcam-football-ball-detection-dataset): round balls. Its own numbers show how weak standard detectors are on small balls: 23 of 149 found, 55 of 149 after training (**C**).
- **OpenSportsBall**: soccer, closed terms, AGPL code.
- **Veo, Hudl and similar apps**: they do not say how they find the ball.

## Is more training worth it? Yes, one more round
Two faults of v0 are known and mended in v1: (a) real balls in the Taunton crops were counted as "not a ball", because nobody had marked them, which teaches it to miss held balls; (b) it had never seen yard boards, pylons or coloured gloves, its most common false spots. v1 has 54 places with real balls and 649 false friends sorted by eye from v0's 720 strongest spots, unknown strong spots are no longer punished, and drawn boards, pylons, gloves and flags are pasted in. **How to judge v1** (`work/ball/out/score_v1.txt`): ship it if, against v0 on the same pictures, held at 0.4 rises well above 22 %, air at 0.5 stays at 66 % or more, and false spots at 0.5 fall below 3.2 a picture. If held does not move, more of the same training will not help: mark 500 to 1,000 held balls in the free video instead.

## Whole-play ball logic (design; only step 3 tried, in the picture instead of in 3D)
**Inputs, 25 times a second:** ball spots with a score (BallNet, plus RF-DETR and moving blobs), people's paths on the ground and their boxes, camera position, turn and zoom.
1. **Clean.** Drop spots that stay at the same place in the picture while the camera turns (logos such as the football at the bottom left, the score bar). Drop spots clearly off the pitch unless they fit a flight.
2. **Score.** For each spot `s = log(p / (1 - p))`, corrected so that s = 0 means "no news". No spot found is 0 while held, about -0.5 a picture in flight.
3. **Flights.** Camera centre C is fixed, each spot gives a direction d(t). The ball is `X(t) = X0 + V t - g t^2 / 2`. The rule "X(t) - C is parallel to d(t)" is linear in X0 and V, so 6 numbers come from a small least-squares sum. Start from pairs of spots 2-4 pictures apart, keep others within 6-8 pixels, refit, allow gaps of 5 pictures. Gravity gives the distance only weakly on short throws: also ask that the start is within 1 yard of the thrower at 1.5-2.3 yards height, and the end within reach of a person or on the ground. Reject over 30 yards/s or paths below the ground.
4. **Search (Viterbi) over time x holder.**
   - *held by i*: best spot inside i's box widened by 15 %, higher weight around chest and hands. Ball place = that spot, else the body.
   - *hand-over i to k*: only within 1.5 yards, fixed cost.
   - *flight i to k* or *i to ground*: one jump from start to end, worth the sum of its spots minus a fixed cost.
   - *on the ground*: spot at ground height that does not move over the grass.
   - Football rules: before the snap the ball lies at the centre; the first flight goes to someone behind the line; one forward pass; after a drop the play is over; holder at the end is whoever loses a flag or leaves the pitch.
5. **Read the moments.** Snap = first picture of the first flight (or when the resting spot is left); throw and catch = ends of the flight, refined from the spots nearest the hands; drop = the flight ends on the ground.
6. **Other signs, only to break ties:** throwing arm raised in the 0.3 s before a flight; others turning and running to where it lands; the pursuers' aim point for who carries it.
7. **Say how sure.** Compare the best path with the best one that has another holder at that moment. Small gap: show "not sure" instead of a guess. Everything stays correctable by the coach.

Same principles in published work: holder first, then ball (EPFL, https://infoscience.epfl.ch/record/185107); states flying / held / rolling with physics (Maksai et al., https://arxiv.org/abs/1511.06181); Viterbi over who holds it (PathCRF, https://arxiv.org/abs/2602.12080, 69.6 % of moments right from player paths alone, soccer, **C**).
