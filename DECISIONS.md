# Decisions

**A web app.** It runs on any computer with a current browser, costs nothing to host, and needs no installer, signing certificate or store. Players open reports on phones without installing anything. The cost: work lives in one browser, so backups matter.

**The video stays on the device.** There is no server to pay for, and footage of people, possibly minors, is not collected.

**RF-DETR Small, in the browser.** Proved first on a real frame: it found 14 people where the original Python model found 15. Graphics card mode uses the 58 MB half-precision file. Processor mode uses the 31 MB 8-bit file, which was the fastest of the sizes tried there (about 0.56 s a picture). The model is downloaded from Hugging Face on first use and kept.

**Our own tracker, based on ByteTrack.** ByteTrack matches boxes by overlap. The app samples 8 to 12 pictures a second to keep the wait short, so a sprinter's boxes often do not overlap at all. Matching uses distance in body heights, size and shirt colour instead. The two-stage idea (confident detections first, weak ones second) is kept.

**A still camera is required for yards.** Following a moving camera reliably needs visible lines on every picture, which small fields rarely have. The app detects movement and hides yard figures instead of showing wrong ones.

**The ball is not detected.** It is a few pixels wide and blurred. Marking the throw and catch takes two key presses and is right.

**Distance ignores standing still.** Tracking shake alone added 18% to distances at first. Distance is now counted in 0.3 second strides above a walking drift, and smoothing adapts to how shaky a track is.

**Room is hidden when fewer defenders than receivers were followed.** Otherwise everyone looks open.

**Findings need evidence.** A focus area needs several plays and links to them. At most three per player.

## The two extra features

1. **Practice plan builder.** Analysis only helps if it changes training. It turns the film's findings into a timed session with drills and names, ready to print.
2. **Who was open at the throw?** Quarterback decisions decide many flag plays and are hard to see from the sideline. This shows every receiver's space at the moment of the throw.

## Tried and dropped

- An early Python tracking script. Its published result was wrong: the test clip had a cut between two camera shots in the middle, so tracks could not have survived it.
- A 4-bit version of the model: found the same number of people but was slower.

## 3D replay

**The replay is the main screen, built for laptops.** Games are usually filmed from the side, so the 3D view adds what the video cannot show.

**Body movement is calculated, not measured.** Steps match the distance covered, so feet do not slide. The screen always says that movement and ball path are illustrated.

**"What if?" makes an ordinary play.** A version is built from the real play plus the dragged lines, so every camera, the space view and clips work on it without special cases. Undo drops the last version. Dragged players speed up and slow down believably, and are capped near the top speed measured on that play.

**Other players do not react in "What if?".** They repeat what they really did or stand still. A guessed reaction would look like evidence and is not.

**Running lines are drawn smooth, and only drawn.** The line runs straight through the middle of the wiggles and turns only where the player really turned (trend filtering). On known shapes with added shake it is closer to the true run than the tracked line is, and no drawn point is more than 0.3 yards from the path. Speeds, distances and players' positions never use it. A "bend as little as possible" version looked just as smooth but cut corners, so it was dropped.

**Side by side, the video leads.** While playing, the replay shows the video's own time instead of running its own clock, so a stutter cannot pull them apart. The gap is at most one drawn picture and does not grow. When paused, both go to exactly the same moment. Plays are stored as times in the video, so the app warns when a file of a different length is opened.
