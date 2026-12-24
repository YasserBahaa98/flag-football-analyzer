# Finding and following the players: what to build
State: 23 December, handed back at the usage limit; what is unfinished stands at the end. "Measured" = by us on the tuning plays; "claimed" = by the authors; "guess" = ours. The test plays were never opened.

Cost base: RF-DETR small, one look at 512x512 = 8 ms on the user's card (given) and 306-316 ms here with 2 threads (measured), so 1 ms on the card is about 39 ms here. Costs on the card below are worked out that way and are guesses until tried in the browser.

## Ranked list (order changed by the measurements: finding is NOT the bottleneck)
1. **Use the lines the app already has.** Own code, no file, no cost. Measured, d1-d3: players are on some raw path in 96 % of marked moments but in only 87 % in the finished play; 32 of the 60 lost moments are a raw path that is there and not used (people who left the picture and came back, or after a swap). Fix: "each team has exactly 5", so whoever of that team appears while one is missing is the missing one. Gain: up to about 9 points of found moments (measured gap, not a tried fix).
2. **Mask tracking through crossings: EdgeTAM.** Measured on ONE play only (d3, ten people started from my boxes at the first picture): right line 88.8 % against 82.1 % for the app over 193.5-201.6 s; it holds the O2/O4 crossing at 195.0-196.5. It mixes up people who leave the picture and return (7 changes of line against 2), so use it only for crossings and let 1 handle returns. Claimed elsewhere: +8 to +14 identity score. Files 19.8 + 17.8 + 20.9 + 6.7 = 65 MB, [ready ONNX with the memory parts](https://huggingface.co/jax-image-tools/edgetam-video-onnx) (Apache 2.0, not run by us; we ran the PyTorch weights). [Code and weights Apache 2.0](https://github.com/facebookresearch/EdgeTAM), trained on SA-1B and SA-V. Cost: about 8.9 s a picture for ten people here on a shared processor; exporter claims about 40 ms a picture in a browser, computer not named, one person at a time. Risk: speed on the user's card is unknown.
3. **Look-features as a tie-breaker for gaps under about 1.5 s: DINOv2 small**, 112x224 crop. Right team mate 89 % after 0.3-0.7 s, 79 % after 0.8-1.4 s, only 39 % after 3-5 s (shirt colours 62, 45, 34 %). Not good enough to recognise a player who returns after seconds. [Apache 2.0](https://huggingface.co/facebook/dinov2-small), ONNX [88 MB](https://huggingface.co/onnx-community/dinov2-small), 44 MB half precision; 53-105 ms a crop here.
4. **Pose for the feet: ViTPose+ small.** Sideways place from the ankles, depth from the lifted box bottom: 4.1 px against 5.2 px today (90 %: 11.4 against 14.0). Small, real, last. [Apache 2.0](https://huggingface.co/usyd-community/vitpose-plus-small), trained on COCO, AI Challenger, MPII, CrowdPose; ONNX [67 MB half precision](https://huggingface.co/onnx-community/vitpose-plus-small-ONNX); 99 ms a person here.
5. **Softer joining of doubled boxes** (overlap-over-union above 0.7 instead of overlap over the smaller box): d2+d3 missed 9 instead of 14 of 301. Free; not tried through the whole chain.
6. **Six tiles or RF-DETR large: not for the players.** Six tiles through the app's own linking: 84 % against 84 %. They may still pay for the ball. RF-DETR large: 704x704, [Apache 2.0](https://rfdetr.roboflow.com/latest/learn/benchmarks/), [62 MB half precision](https://huggingface.co/Younicorn/rf-detr-large-ONNX), 2.1 times the small one here, about 17 ms a look on the card (guess).

**Tried and not better: linking the whole play at once** (my simple version, `work/players/link.py`: short sure pieces, one best joining). Right line on d1-d3, where its settings were chosen: 82.9 %, with look-features 83.7 %; app raw paths 86.8 %, app finished 83.9 %. On d4, d5, s1, which had no part in the choice: 81.1 % and 84.5 % against 88.0 % and 86.7 %. The papers' large gains ([GTA-Link](https://arxiv.org/abs/2411.08216), [selective masks](https://arxiv.org/abs/2606.13033), [Constructor](https://arxiv.org/abs/2504.06357)) did not carry over with this version; do not replace the app's linking with it.

## Licences to watch
- All detectors named here, also the one the app uses, learnt from COCO (pictures with mixed licences) and Objects365 (its own terms). D-FINE's authors say themselves that their Objects365 weights "should not be assumed to be commercially cleared". The weights are given out under Apache 2.0; the training pictures are not passed on.
- The usual person-recognition weights (OSNet, MIT) learnt from MSMT17, a research-only set; sports versions from SportsMOT (CC BY-NC). Do not ship.

## Rejected
- Ultralytics YOLO (all): AGPL. RF-DETR XL/2XL finders: Platform licence, not free. DEIMv2: own licence, commercial use on request.
- SAM 3: SAM licence (free, but own terms to pass on) and 1.7 GB for the picture part, 2.5 s a picture in a browser (claimed). Too heavy.
- D-FINE L/X (Apache 2.0): see the results; X costs 4.7 times RF-DETR small here.
- SportsMOT / SoccerNet trained finders and trackers (Deep-EIoU, MixSORT, MeMOTR, SambaMOTR, CAMELTrack weights): training data non-commercial or under agreement; Halpe26 foot-point weights likewise.
- McByte / McByte++, SAMURAI, DAM4SAM, SAM2Long: good ideas on top of SAM 2; the idea in 3 is simpler and only runs where needed.
- CoTracker3: non-commercial as far as we know (not confirmed). TAPIR/TAPNext: Apache 2.0, but no browser version found; points on a shirt do not survive a crossing better than masks.
- NFL Kaggle solutions: lean on the league's own tracking chips; nothing to reuse.
- Sapiens, SAM 3D Body: 2 GB and own licence.

## Results (measured on the tuning plays d1-d5, s1 with the hand marks; players only, not referees)
**1. People missed** (score limit 0.2; 718 clearly visible, 72 partly covered, 8 hidden player moments):
| finder | visible missed | partly covered missed | hidden missed | cost against today |
|---|---|---|---|---|
| RF-DETR small, two halves (today) | 5 (0.7 %) | 18 (25 %) | 4 | 1 |
| RF-DETR small, six tiles | 4 (0.6 %) | 16 (22 %) | 4 | 3 |
| RF-DETR large, two halves | 2 (0.3 %) | 13 (18 %) | 6 | 2.1 |
| D-FINE large, two halves | 2 (0.3 %) | 10 (14 %) | 6 | 1.4 |

Joining doubled boxes less eagerly (d2+d3, small halves): the app's rule (overlap over the smaller box above 0.7) misses 4 visible + 10 partly covered; joining at overlap-over-union above 0.7 only: 2 + 7. Free, but adds some doubled boxes.

**2. Look-features: right one picked among team mates** (chance about 20-25 %; one crop against one crop, d1+d2+d3 pooled, only people not overlapping):
| | 0.3-0.7 s later | 0.8-1.4 s | 1.6-2.6 s | 3-5 s |
|---|---|---|---|---|
| shirt colours in six bands | 62 % | 45 % | 39 % | 34 % |
| DINOv2 small, 112x224 | 89 % | 79 % | 56 % | 39 % |
| DINOv2 small, 56x112 | 77 % | 73 % | 53 % | 45 % |
| OSNet (reference, not shippable) | 95 % | 81 % | 69 % | 59 % |

**3. Feet** (506 visible people of d1-d3, referees included; 90 % value in brackets):
| | distance to the hand mark |
|---|---|
| middle of the box bottom, raw | 8.0 px (15.9) |
| the same lifted by 6 % of the height (today) | 5.2 px (14.0) |
| ankles from ViTPose+ small, usual shift taken off | 4.4 px (11.3) |
| ankles sideways, lifted box bottom for depth | 4.1 px (11.4) |

**4. The app's own linking** (commit 5976261, run on saved boxes, 12.5 pictures a second, only the time the run covers; "right line" = share of marked moments held by that player's one main line)
| | right line d1 / d2 / d3 | together |
|---|---|---|
| two halves (today) | 98 / 75 / 82 % | 84 % (313 of 373) |
| six tiles | 94 / 75 / 84 % | 84 % (312 of 373) |

More careful finding alone changes nothing. Where today's 60 lost moments go (d1-d3): 32 a raw path runs through the player but is not used in the finished play (players who left the picture and came back, or after a swap); 12 there is a box but no path; 11 on another player's line; 4 or 5 no box at all. So today's boxes allow about 99 %.
Place of the line: 6.0 px from the hand mark, the same as the box it comes from (5.9 px), so the linking adds no error of its own.

Held-out tuning plays (d4, d5, s1; app at 5976261): finished play 86.7 % right line, 86.9 % found; raw paths 88.0 % and 96.6 %. Same picture as d1-d3. Moments not on any finished line there: 32 a raw path is there and not used (d4 8, d5 22, s1 2), 23 a box but no path, 6 no box.
Caution: small samples (373 marked moments on d1-d3); boxes were read at 12.5 a second and the app's own snap finding was not part of this.

## Unfinished
- Masks: only d3 is scored. EdgeTAM in the browser (speed, ONNX result) not tried.
- `pure.py` (how much perfect joining alone would give, against swaps inside a piece): never ran, it was still waiting in the queue. Run `../../tools/slot.sh ../../py/bin/python pure.py`, about 2 minutes.
- RF-DETR keypoint for the feet, RF-DETR's own inner features as look-features, referees by look: not tested.
