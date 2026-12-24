# More accuracy: what to try next (24 December 2026)

Marks: **S** = a source says it (link); **I** = I infer or estimate it; **L** = licence, "checked" = read at the source by me, "not checked" = not read there.
Nothing here was run on the app or on match video. No app code was written. Earlier notes (ball.md, players.md, systems.md, DECISIONS.md) were read first; changes to their verdicts are in section 3.

## 1. In short
1. The two worst mistakes (contested catch, drop shown as catch) are being decided from the flight and the second after it. The notes show that this evidence is worn out: the two players differ by less than the error.
2. The strongest unused evidence is **the next play** and **the score bar**. I found no use of either in `src/auto`, `src/ball` or `src/core` (text search only).
3. The best learned addition is a small **"does this player hold the ball?" network** on enlarged crops of each candidate, for about a second after the catch. What was missing was training film. There is now: **about 29 hours of CC0 high school football in 1080p**, most of it with commentators whose words can give rough labels.
4. No model found, open or commercial, decides contested catches from one side camera with a published accuracy.

## 2. Ranked shortlist

### 1. Let the next play and the score bar decide the result
**Solves:** 1 and 2 directly (also touchdown against drop in the end zone, and 3 when the ball is not seen at all).
**What:** a whole-game step after all plays are read. Each play gets several possible results (caught by A, intercepted by B, incomplete, touchdown), each with its present score. Then find the best chain over the game:

| Result of this play | What the next snap should look like |
|---|---|
| Incomplete or dropped | same offence, same yard line, down + 1 |
| Caught | same offence, line moved to where the play ended |
| Touchdown | same offence at the try spot (5 yards, or 10/12 by rule set), then the other team from its own 5 |
| Intercepted | the other shirt has the ball, near where the return ended |
| Failed fourth down | the other shirt has the ball, but at its own 5-yard line |

- **S** The British 5v5 rules (meant not to stray far from the international IFAF ones, which I did not read) give: a change of possession starts a new series at the succeeding spot; a failed fourth down gives the ball at the own 5-yard line; tries from 5 or 12 yards (https://bafra.info/rules/smallsided/5/5v5%20Rules%202025.pdf, articles 18 and 24). "Incomplete = back to the previous spot" is general football rule knowledge; I did not find the sentence in that short document.
- **S** The same idea worked at scale: noisy detectors per play plus a hidden Markov model over the game, 10 amateur games, more than 1450 videos: 77 % of plays typed right against 44 % by guessing; with the offence/defence side given correctly, 95 % (https://web.engr.oregonstate.edu/~sinisa/research/publications/wacv14.pdf, table 3). So who has the ball at the next snap carries most of the information.
- **I** The app already has the pieces: shirts, which side of the line, the ball line at the snap, a pitch position held across plays.
- **Score bar:** read down, distance, score and possession mark at the start of each play and compare with the play before. Both test games have a score bar (notes mention masking it). PP-OCRv5 mobile recogniser: 16.5 MB ONNX, **L** Apache 2.0, checked (https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx); official browser kit exists (https://www.paddleocr.ai/v3.6.0/en/version3.x/inference_deployment/cross_platform/browser.html). **I** One or two readings a play: no noticeable time. For a fixed font, matching digits without any model may do.
- **Speed:** the chain itself is free. **Work:** 2-3 days; score bar 1-2 more.
- **Cheapest test (1 hour):** no code in the app. For the 46 + 32 marked plays, list from the stored replays the offence shirt and ball line at each snap; apply the table by a short script; count (a) how many wrong results it would mend, (b) how many right ones it would break. Then read the score bar by eye for the same plays, which gives the ceiling of the OCR part.
- **Risk:** highlight films skip plays (the second game is one). A gate is needed: use it only when the down follows on, or the score bar agrees. Penalties and gains of zero yards look like incompletions. Phone videos have no score bar; there only the ball line and the shirts help, and where no paint shows the yard line is weak. Gives nothing for the last play of a film.

### 2. "Who holds it?" network on enlarged crops of each candidate
**Solves:** 1, 2, partly 3; the same outputs show who runs with it (4).
**What:** for every player near the end of the flight, cut the same box from about 13-16 pictures between 0.2 s before and 1.2 s after the catch, from the full-size picture, with the camera movement taken out. A small network answers per picture: holds the ball / does not. Compare the players with each other, and with "nobody" (= dropped or tipped). Feed in the BallNet heat map as a fourth picture channel. **I** This looks at arms, posture and tucking the ball away, which ball spots alone do not show; that is why it can succeed where "ball spots after the catch look alike" failed.
- **S** Soccer, 25 pictures/s, 128x128 crops, 7 pictures, ResNet50 with temporal shift: 86 % precision and 98 % recall on single tubes; but naming the holder in every picture only 71.9 % right, against 70.6 % for a simple threshold (https://scitepress.org/publishedPapers/2025/133177/pdf/index.html). 36 matches of training data.
- **S** Paths alone 83.7 %, paths + crops 87.7 %, crops alone 82.0 %, with pre-training 89.6 %; 283 matches, private (https://arxiv.org/html/2512.19528v1). So **crops and paths must be combined**.
- **S** Catch against drop of American footballs: 2276 throws, 12 pictures of 200x200: 90.4 % right, **drops found 79 %**, with sound 85 %. Close camera, one person, plain background; authors say data only on request (https://pmc.ncbi.nlm.nih.gov/articles/PMC9864489). Our pictures are much harder.
- **S** Actions per player from tubes in soccer (X3D-L, 2 s at 352x640): F1 35.9 from video alone, 52.1 with relations between players, 67.5 with the whole game around it; tackles stay near 0-4 (https://arxiv.org/pdf/2511.16183v1, table 2). A second argument for number 1.
- **Network:** a 2D network with temporal shift (E2E-Spot style: plain 2D steps, safer in the browser than 3D ones, **I**). E2E-Spot code **L** BSD 3, checked (https://raw.githubusercontent.com/jhong93/spot/main/LICENSE). Alternatives with video pre-training: X3D-S, 3.8 M weights, 2.96 billion multiplications a clip (https://pytorchvideo.readthedocs.io/en/latest/model_zoo.html), code **L** Apache 2.0, checked, weights' terms not stated there; MoViNet A0/A2, 3.1 M weights, 2.7 / 10.3 billion (https://arxiv.org/pdf/2103.11511), PyTorch port **L** MIT, checked (https://raw.githubusercontent.com/Atze00/MoViNet-pytorch/main/LICENSE). Kinetics-600 does contain "passing American football (in game)", "catching or throwing baseball / softball / frisbee" and "tackling" (label list checked, https://raw.githubusercontent.com/google-deepmind/kinetics-i3d/master/data/label_map_600.txt). Kinetics is made of YouTube clips: same kind of doubt as COCO, which the app already accepts.
- **Size and speed (I):** 8-16 MB at half precision; 4-10 people x 3-5 billion multiplications per play, well under a second a play on the RTX 4060 once warmed up. Whether X3D/MoViNet's 3D steps run on WebGPU in onnxruntime-web was not confirmed.
- **Training film:** section 4. **Work:** 1.5-2.5 weeks: labels 3-5 days, training 2-3, building in 2-3.
- **Cheapest test (2 hours):** before any training, make strips of 12 crops (each candidate, 0.2 s before to 1.0 s after) for the contested catches and drops in the marked plays plus as many clean ones, hide the names, and let someone who has not seen the plays say who holds it. If a person cannot tell from the strip in at least 80 % of cases, no network will. Second step: frozen features (DINOv2 small is already tested here) plus a linear classifier, leaving one play out at a time; only a hint with so few plays.
- **Risk:** high school 11-a-side with helmets and pads differs from flag football; the ball there is the same. Occluded catches stay unsolvable. Contested catches are rare in any film.

### 3. Pose at the catch, on the referee, and at the flag
**Solves:** 1 and 2 (hands), touchdown against incomplete (referee), 4.
**What:** run a pose model only on crops for about 1 s round the catch, for 3 s on referees after it, and on runner and nearest defenders at the end of the play.
- *Hands:* distance from ball spots to each wrist from 0.1 s before to 0.4 s after; whose two wrists stay together with the ball afterwards.
- *Referee:* both arms up = touchdown; arms swept level across the body = incomplete (common knowledge, no source read). This is new evidence exactly where "everybody stops" failed, since that happens after both. **S** A patent already uses referee poses matched to a pose list, naming touchdown (Intel, US 11514704, active: https://patents.google.com/patent/US11514704). It describes several cameras, a 3D pose and controlling video upload; I did not read the claims. Someone should, before shipping this part.
- *Flag:* a defender's wrist close to the runner's hip, then pulling away; better than "nearest defender" (**I**).
- **Model: RF-DETR Keypoint (June 2026)**, new since the notes. **S** 71.8 AP at 576x576, 9.7-9.8 ms on a T4 (TensorRT), 40.7 M weights, gives an uncertainty for each point and whether it is hidden (https://roboflow.com/blog/launch-rf-detr-keypoint-in-roboflow, https://rfdetr.roboflow.com/latest/learn/benchmarks/). **L** code and weights Apache 2.0, checked on the makers' pages; learnt from COCO. Export to ONNX is documented; I found no ready ONNX file. **I** about 80 MB half precision; half-precision trouble like the one repaired in RF-DETR small must be expected.
- **Second choice:** ViTPose+ small, already measured here for feet: 66.6 MB half precision, 42 MB 8-bit, **L** Apache 2.0 (from the notes), ONNX ready (https://huggingface.co/onnx-community/vitpose-plus-small-ONNX).
- **S** With only 100 training clips, a model on pose + ball + court beats picture models: 49.2 against 42.7 and 30.7 F1 in badminton, 27.0 against 22.1 and 6.7 in soccer (https://arxiv.org/html/2511.14186v1). No licence file found in its code: use the idea only.
- **Work:** hands 3-4 days, referee 2, flag 3. **Cheapest test (1-2 hours):** ViTPose+ small in Python on the marked contested catches, enlarged crops: draw the wrists and look. Count how often the wrists of both players are right within a hand's width. For the referee: count by eye in how many touchdown and incomplete plays a signalling referee is in the picture at all. Under a third: drop that part.
- **Risk:** wrists at 60-90 pixel players in a tangle are the worst case for pose; motion blur. A referee is often out of the picture.

### 4. People out of the picture: correct the past when they return, and use "the camera looked there and nobody was"
**Solves:** 5, the case shown in the owner's screenshot.
**What (I, ordinary tracking logic):** (a) while hidden, a player is a cloud of possible places, not a point; (b) every picture removes the places that the camera sees and where nobody stands, so a ghost can never stand beside the catcher; (c) when the player is seen again, the whole hidden stretch is drawn anew from both ends (last seen place and speed, first seen place and speed, top speed limit), always outside the picture; (d) never seen again: keep to the edge just outside the picture, dark label.
- **S** Guessing hidden players without their return: middle error 3.3-8.9 m up to 9.6 s, half of the cases last longer (https://arxiv.org/abs/2607.11548; code **L** MIT, checked: https://raw.githubusercontent.com/nowayfootball/offscreen-impute/main/LICENSE). Its best method keeps each player's usual place relative to the team. Soccer; flag routes are less regular. The earlier verdict "do not predict" therefore stays for players who never return; **two-ended filling with the camera rule is a different, much easier task** and was not weighed before.
- **Speed:** nothing. **Work:** 2-4 days.
- **Cheapest test (1 hour):** take players of the marked plays who are seen throughout, hide them for 1, 2 and 4 s as if the camera had turned away, and compare "wait at the last place" (today), forward guess, and two-ended filling with the camera rule, in yards. And count over all stored plays how many seconds an unseen figure stands inside the camera's view: should become 0.
- **Risk:** if the return is given to the wrong person, the whole hidden stretch is wrong too; needs number 5 and the doubt margin.

### 5. Recognise people over the whole match, not one crop against one crop
**Solves:** 5, helps 1 and 4 (names stay right).
**What (I):** the notes measured one crop against one crop within a play (39 % after 3-5 s). A match gives hundreds of crops of the same 10-20 people. Average the DINOv2 features of 10-20 clean crops of each path, take out what all team mates share, train a tiny linear layer in plain TypeScript on this match (same path = same person, seen at the same time = different persons), and keep a list of people over all plays. Shoes, sleeves, hair, build and number then count.
- **S** Training a full person network on each clip's own paths gave only +0.45 HOTA and took 7 of 16 minutes for 30 s of film on an A100 (https://mdpi.com/1424-8220/23/18/7938). So the full version is not worth it; the linear one costs almost nothing but the gain is unproven.
- **Shirt numbers:** PP-OCRv5 on the back crops, only as a bonus when a number is read the same way several times. **S** A commercial product names hidden or faded numbers as its largest cause of errors (https://intercom.help/sportsvisio/en/articles/16597407-how-accurate-are-sportsvisio-stats). Trained number readers found so far rest on non-commercial sets.
- **Size:** DINOv2 small 44 MB half precision, **L** Apache 2.0 (from the notes). **Work:** 3-5 days.
- **Cheapest test (1-2 hours):** repeat the table in players.md with the average of 10 crops against the average of 10 crops, with and without the linear layer, on d1-d5 and s1. Go on if the 3-5 s value rises from 39 % to 60 % or more.
- **Risk:** same shirts, small people; one team mate swapped inside a path spoils its average.

### 6. A second round for BallNet: held, tipped and goal-line balls from the new film
**Solves:** 3 and feeds 1 and 2.
**What:** mark 1,000-2,000 balls in hands, at the release and just after a catch or drop in the CC0 1080p film, shrink to 720p, add drawn motion streaks, retrain; then run it at the catch and the release at *every* picture, with 5 instead of 3 aligned pictures.
- **S** Newer small-ball papers go this way: direction of movement (TrackNetV5, https://arxiv.org/html/2512.02789), hidden-ball training (TOTNet, https://arxiv.org/html/2508.09650v1), centre and length of the streak (BlurBall, https://arxiv.org/pdf/2509.18387v2). All racket sports; use the ideas, not the weights.
- **I** Super-resolution adds no information for a ball that is only 6-15 pixels wide in the file; several aligned pictures do. BallNet already sees the full size. So no upscaler.
- **Speed:** as today, times about 1.3. **Work:** 4-6 days, mostly marking.
- **Cheapest test:** the existing score (547 marks), split into "within 0.3 s of release or catch" and the rest, to see how much there is to gain; then 300 marks and one short training run.
- **Risk:** medium; the notes' own test rule says to stop if held-ball finding does not move.

### 7. A small picture-and-language model as second opinion
**Solves:** perhaps 1 and 2. **An hour's test, not a plan.**
- Qwen3.5 0.8B or 2B, **L** Apache 2.0, checked (https://huggingface.co/Qwen/Qwen3.5-2B, https://huggingface.co/onnx-community/Qwen3.5-0.8B-ONNX). Runs in a browser on WebGPU (https://runtimewire.com/article/alibaba-qwen3-5-small-browser-demo-local-ai). Files as listed there: about 0.65-0.85 GB (0.8B, 4-bit) and 1.6 GB (2B, 4-bit).
- Or Chrome's built-in model: nothing to ship; web pages from Chrome 148, takes images; needs more than 4 GB of graphics memory and 22 GB of free disk (https://developer.chrome.com/docs/ai/prompt-api). The model can change under the app; own Google terms, not checked.
- **S** Evidence against: without training, Qwen3.5-4B found 34 % of shots and 58 % of misses in soccer with 30 % precision, although it also got the commentary; Qwen3-VL-8B found no shot at all (https://arxiv.org/pdf/2610.37583). The good results there come from paid server models.
- **Test (1 hour):** the strips from number 2, question "which player ends up with the ball, or nobody?", each strip asked in both orders. Under 70 % right on clear cases: drop it. **Work** if good: 3 days. **Risk:** confident nonsense; huge download.

### 8. Learn from the coach's own corrections, on the coach's computer
**Solves:** all, slowly. **What (I):** every "That's right" or correction becomes a stored example (numbers only: scores of 1-3, not pictures). A dozen weights that mix the evidence are refitted in milliseconds, pulled towards the shipped values so few examples cannot do harm; and people of number 5 get fixed names. Nothing leaves the computer. **Work:** 2 days after 1-3. **Test:** fit the mixing weights on game 1, score on game 2, and the other way round. **Risk:** small; gains little until the evidence itself is good.
Full training in the browser is not worth it: small gain (+0.45, above) and heavy on the card.

**How they fit together (I):** one score per possible result = flight fit + holder network + wrists + run-back rule + referee + next play + score bar, each with a weight measured on marked plays. When the best two are close, say so and ask "who has it?". Order: tests of 1, 2 (strips) and 4 in one day; build 1 and 4; then the film for 2.

## 3. What changes in the earlier notes
- **ball.md: "Belmont ... 480p only as offered" is wrong.** The mp4 is 480p, but the original .ts file beside it is 1920x1080 (18.5 GB for 092625-vs-lexington; read from https://archive.org/metadata/snafuinfinityfootball_092625-vs-lexington). There are far more games than the two named.
- **DECISIONS.md, drops:** "ball spots look alike" and "everybody stops" are true but do not close the question: next snap, score bar, referee's arms and posture of the holder were not tried.
- **players.md, look-features 39 % after 3-5 s:** one crop against one crop; not a verdict on averages over a match.
- **systems.md, "predicting unseen players: errors of several yards":** still right going forward; not for filling between two sightings.
- **ball.md, SAM 3 licence text could not be opened:** now opened. "SAM License", 19 November 2025, own agreement with terms to pass on, not Apache/MIT (https://raw.githubusercontent.com/facebookresearch/sam3/main/LICENSE). Still too heavy: picture part 1.7 GB, about 2.5 s a picture in a browser (makers of https://huggingface.co/jax-image-tools/sam3-video-onnx). EdgeTAM remains the choice for masks at crossings.
- **RF-DETR keypoint "not tested":** now a proper Apache release with numbers (shortlist 3).

## 4. Open film for a catch / drop / interception classifier
Counted from archive.org's own records on 24 December (nothing downloaded but records). Quality of the picture and camera work **not looked at**.

| Film | Amount, 1080p | Terms | Remarks |
|---|---|---|---|
| Belmont Media Center high school games, 2023-2025 mainly (https://archive.org/details/snafuinfinityfootball_092625-vs-lexington and sisters, creator "Belmont Media Center") | CC0: 14 recordings, 29 h; 11 of them (22.5 h) name commentators | CC0 as marked by the creator, checked | the safe set |
| Same maker, 2013-2021 | "Public domain mark": 37 recordings, 69 h; 23 (45 h) name commentators | the mark is a statement, not a licence; use second, or ask the maker | same style |
| 2018 Division 8 final; CHS v Monterey 2012 | 2.7 h at 360p; 1.7 h at 480p | CC BY 4.0 / 3.0 | too small for hands |
| Hill Country, 8 a side | 480p | CC0 | uploader's right not checked |
| Taunton flag, 2 games (in the notes) | 1080p | CC0 | the only real flag film; keep one for testing |
| US military flag football clips (https://www.dvidshub.net/video/963365/aaw25-flag-football-tournament, 4:21) | short clips, size not stated | marked public domain; free use with a no-endorsement note, faces keep their rights (https://www.dvidshub.net/about/copyright) | adults, flag belts: useful for flag pulls |

- **How much (I):** at 25-35 passes a game, the CC0 set gives about 350-500 passes, perhaps 150-200 of them not caught and 10-25 intercepted; everything together about 1,300 passes. Enough to fine-tune a small network, thin for interceptions.
- **Cheap labels (I):** run Whisper on the sound (**L** code MIT, checked: https://raw.githubusercontent.com/openai/whisper/main/LICENSE) and look for "incomplete", "intercepted", "dropped", "caught by"; then a person checks 5 s per play: about 2-3 hours for 500 plays plus drawing who. **S** Whisper on commentary was done for soccer (https://arxiv.org/html/2405.07354v1). Commentary comes 1-4 s late (**I**).
- **Size:** full files are 6-26 GB. Find the plays in the 0.7 GB copy, then fetch only those seconds of the .ts by byte range (**I**, not tried).
- The players are minors: train only, never publish pictures, keep the film out of the repository.

**Not usable:** AFMOT (CC BY-NC-SA, gated: https://huggingface.co/datasets/rinost081/AFMOT/blob/main/README.md), SoccerNet and FOOTPASS video (non-disclosure agreement), StatsBomb American football (non-commercial), NFL Big Data Bowl (competition data, terms not confirmed). Professional games found on archive.org under "public domain" were clearly put there by others: do not touch.

**Synthetic:** **S** a detector trained on rendered soccer matched one trained on real film and was better on blur (https://arxiv.org/abs/2501.09281); licence not found. **I** Useful for BallNet (ball in rendered hands, streaks), poor for "who holds it", where the interplay of two bodies is the point. Later.

## 5. What the companies do
- **NFL / Hawk-Eye:** chips in ball and pads and a skeleton of every player in every stadium; even so the Associated Press reported that the chips cannot settle which team gained possession of a loose ball precisely enough for officials (seen in a search summary only; page refused: https://www.washingtontimes.com/news/2025/feb/1/technology-improved-nfl-officials-still-spot-footb/).
- **MaxPreps flag football:** people enter the completions and flag pulls (search summary, https://maxpreps.playonsports.com/flag-football).
- **SportsVisio:** aims at 97 %; most errors are the right event given to the wrong person; numbers, similar shirts and a camera that does not keep everyone in the picture are the causes (link above).
- **Hudl, Sportlogiq, SkillCorner:** as in systems.md: people correct, unseen players are estimated and flagged. Veo, Pixellot: nothing new published on method. **None publishes an accuracy for drops, contested catches or flag pulls.**
- **I** So one question "who has it?" for the few close plays is the industry's own answer, and belongs beside all of the above.

## 6. Looked at and rejected
- **T-DEED** (basis of SoccerNet 2024/25 winners): GPL 3 (https://github.com/arturxe2/T-DEED), and weak with little data. Its forerunner E2E-Spot is BSD.
- **SoccerNet 2025 ball action winner** (T-DEED again, pre-trained on 500+ matches, 60.0 against 51.7: https://arxiv.org/html/2508.19182v1): the gain comes from data we cannot use.
- **V-JEPA 2.1:** smallest is 80 M weights at 384 (about 160 MB); code mostly MIT, weights' terms not stated separately (https://raw.githubusercontent.com/facebookresearch/vjepa2/main/README.md). Only as a teacher during training.
- **VideoMAE small:** weights non-commercial as I remember; not checked. X3D/MoViNet do the job.
- **YOLO pose (11, 26):** AGPL, and RF-DETR Keypoint is as good.
- **RTMPose / RTMW:** no gain over the two above; training sets partly non-commercial (from memory, not checked).
- **pg-handpose** (21 hand points): CC BY-NC-SA; hands are 5-10 pixels here anyway.
- **SAM 3 / 3.1, EfficientSAM3:** see section 3; EfficientSAM3 licence not found.
- **Training person recognition on every match:** +0.45 HOTA for minutes on an A100.
- **Learned guessing of hidden players:** metres of error; US 12,462,416 (STATS) covers something similar.
- **Super-resolution of the ball:** invents, does not measure.
- **TrackNetV5, TOTNet, BlurBall weights:** racket sports.
- **Sound (whistle, crowd):** a whistle follows every ending, caught or not; edited films carry music. Only useful for labels (section 4).
- **Learning flag pulls from video:** tackles score under 5 of 100 in the best comparable work; try wrists first.
- **Slow-motion repeats in TV pictures** as a second view of the catch: attractive, but finding and matching them is a project of its own, and team videos have none.
