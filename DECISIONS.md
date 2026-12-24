# Decisions

**A web app.** It runs on any computer with a current browser, costs nothing to host, and needs no installer, signing certificate or store. Players open reports on phones without installing anything. The cost: work lives in one browser, so backups matter.

**The video stays on the device.** There is no server to pay for, and footage of people, possibly minors, is not collected.

**RF-DETR Small, in the browser.** Proved first on a real frame: it found 14 people where the original Python model found 15. Graphics card mode uses the 58 MB half-precision file. Processor mode uses the 31 MB 8-bit file, which was the fastest of the sizes tried there (about 0.56 s a picture). The model is downloaded from Hugging Face on first use and kept.

**Our own tracker, based on ByteTrack.** ByteTrack matches boxes by overlap. The app samples 8 to 12 pictures a second to keep the wait short, so a sprinter's boxes often do not overlap at all. Matching uses distance in body heights, size and shirt colour instead. The two-stage idea (confident detections first, weak ones second) is kept.

**A turning camera is followed, not refused.** At first any camera movement hid the yards. Now the app measures how the camera turned and zoomed from the background, picture by picture. See "Doing it all by itself" below. Matching the field by hand still needs a still camera.

**The ball was not detected in v1.** It is a few pixels wide and blurred, so throws and catches were marked by hand. That still works, and what a person says always wins, but the app now looks for the ball itself: see "Finding the ball" below.

**Distance ignores standing still.** Tracking shake alone added 18% to distances at first. Distance is now counted in 0.3 second strides above a walking drift, and smoothing adapts to how shaky a track is.

**Room is hidden when fewer defenders than receivers were followed.** Otherwise everyone looks open.

**Findings need evidence.** A focus area needs several plays and links to them. At most three per player.

## The two extra features

1. **Practice plan builder.** Analysis only helps if it changes training. It turns the film's findings into a timed session with drills and names, ready to print.
2. **Who was open at the throw?** Quarterback decisions decide many flag plays and are hard to see from the sideline. This shows every receiver's space at the moment of the throw.

## Graphics card repair and speed

- **The half-precision AI file was broken on graphics cards.** One layer squares its numbers and reaches about 450,000, but half precision stops at 65,504. The result became infinity and most people vanished: 101 of 285 found on 11 moments of a real match. Processor tests never showed it, because processors use wider numbers. The app now divides that one layer's weights by 16 after the download. The next step evens out the size of the numbers, so the answers stay the same: 537 of 538 people on 22 moments. This was checked by imitating half precision, not on a real card, so each engine must also pass a test picture before it is used.
- **Video is read straight through** with WebCodecs (Mediabunny, MPL-2.0) instead of jumping to every picture. Before using it, the app compares three pictures with the normal player. If they differ or the format is not supported, it jumps as before.
- **Reading, AI and maths run at the same time.** Graphics cards take both halves of a picture together. The 8-bit processor version adjusts itself to each picture, so it must take one at a time; two copies with half the cores each are used instead.
- **Edited videos have their own rule for snaps.** A shot often starts at the snap, so there is no standing still to compare with. The app follows the background from look to look; where nothing matches and the camera is then steady, a new shot starts. One look can count at most 12 runners, because a fade between shots once looked like 34 and hid the real plays.
- **The ball is only looked for in plays.** The people of a stretch are read first. They show whether it is a play and when it starts, so the slow search for the ball runs from one second before the snap (2.5 when the snap is not certain) until just after the end. In a whole match most of the video is standing around. Up to three stretches wait for their ball, so memory stays small however long the video is.
- **The three pictures the ball AI needs are lined up on the graphics card**, in the same sums as on the processor, and checked against them at the start. The commands are recorded as for the people AI, half precision is used where the card has it, and up to three pictures go together. Each way has to find a made-up ball first. A way that is too slow in one go ends the attempts. Whether the card got slower is judged by the time for each picture, not for each piece of work.
- **Two ways to unpack the video race each other.** Browsers unpack on the graphics card, and then every picture waits for the AI. The app times that against the processor under the real load, for each kind of picture, and keeps the quicker one. The second way only takes part if it shows the same pictures at three moments, in colour, and if it ever fails the first goes on.
- **Not done, because it could lose plays:** looking less often, smaller pictures, or skipping the AI where little moves.

- **Position maths runs on up to 8 cores**, half of those the computer has. On the first real graphics card it was the slowest part: 148 of 150 seconds of the search on one core. Each look and each stretch goes to whichever helper is free, and results are put back in order, so the answer does not depend on who finished first.
- **The graphics card replays a recording.** The library worked out some 650 steps again for every pair of pictures and waited for the card five times. Four values in the half-size file that never depend on the picture are now written into it, so all steps stay on the card and can be recorded once. At the start the usual way, and recordings for 2 and 4 pictures, look at test pictures; the fastest one with the right answers is used. If the card ever fails, the app starts afresh without a recording.

## Tried and dropped

- An early Python tracking script. Its published result was wrong: the test clip had a cut between two camera shots in the middle, so tracks could not have survived it.
- A 4-bit version of the model: found the same number of people but was slower.

## 3D replay

**The replay is the main screen, built for laptops.** Games are usually filmed from the side, so the 3D view adds what the video cannot show.

**Body movement is calculated, not measured.** Steps match the distance covered, so feet do not slide. The screen always says that movement and ball path are illustrated.

**The scenery is decoration and must stay cheap.** Grass, trees and stands are drawn by the app, so nothing is downloaded. Sharp texture filtering at low angles was the largest cost and is kept low. When pictures come slowly, the app lowers the sharpness before anything else.

**"What if?" makes an ordinary play.** A version is built from the real play plus the dragged lines, so every camera, the space view and clips work on it without special cases. Undo drops the last version. Dragged players speed up and slow down believably, and are capped near the top speed measured on that play.

**Other players do not react in "What if?".** They repeat what they really did or stand still. A guessed reaction would look like evidence and is not.

**Running lines are drawn smooth, and only drawn.** The line runs straight through the middle of the wiggles and turns only where the player really turned (trend filtering). On known shapes with added shake it is closer to the true run than the tracked line is, and no drawn point is more than 0.3 yards from the path. Speeds, distances and players' positions never use it. A "bend as little as possible" version looked just as smooth but cut corners, so it was dropped.

**Side by side, the video leads.** While playing, the replay shows the video's own time instead of running its own clock, so a stutter cannot pull them apart. The gap is at most one drawn picture and does not grow. When paused, both go to exactly the same moment. Plays are stored as times in the video, so the app warns when a file of a different length is opened.

## Doing it all by itself

The steps are ordinary geometry and image measuring, written for this app, so nothing extra is downloaded. Each one can be tested on made-up footage with known answers (`tests/auto.test.ts`).

**Finding plays.** Twice a second the app counts how many people are running, compared with the background and with their own size, so a turning camera does not count. Each chest is matched as a whole patch: following a few spots on a shirt lost them in a sprint, exactly when it mattered. A snap is a moment when far more people run just after than just before. The detailed pass checks this again: on the test game, people moved 3 to 11 times faster after a real snap than before it, and at most 2.2 times faster in the stretches that were not plays. The middle player must also end up at least 3 yards away: in real plays it was 5 to 10 yards, in a chatting group whose tracks kept swapping it was 2. These limits come from one game.

**Following the camera.** Small background details are followed between pictures (Lucas-Kanade). A camera in one spot can only turn and zoom, which is a much stricter fit than a free warp, so players running past do not disturb it. Pictures are also compared with older ones so errors do not add up. When a fast swing makes the details impossible to follow, tiny copies of the two pictures show roughly how far it went, and the details are followed from there. One lost picture would otherwise cut a play in half.

**Finding the ground.** Two ways, used together. Someone twice as far away looks half as tall, so everyone's height in the picture gives the camera's height and tilt, in yards. Painted lines, when there are any, then fix the direction and the 5-yard spacing much more exactly. Bare grass gives only scraps of lines, so at least one long straight strip per picture is needed before paint is believed.

**Following players on the ground, not in the picture.** Positions are kept in yards, so a swinging camera no longer throws the tracks off. A line that leaps faster than anyone runs is cut, because two people crossed and it hopped to the wrong one.

**Reading the play.** The snap is when the ball flies back, or, where that was not seen, a quarter of a second before people start running. The defence stands beyond the ball, so the teams can be split by where they line up even when the shirts look alike. The quarterback stands still behind the centre; when a second player fits as well the play says it is unsure, and when the snap was not filmed nobody is named. People who stand still out wide, and people whose clothes have a hue nobody else has, are taken as coaches and referees.

**Finding the ball.** A football in such a video is a blurred speck of about ten points, and general AIs miss it most of the time in the air. So a small AI (0.7 million weights, 2.9 MB) was trained for just this. It sees three pictures in a row, laid on top of each other so that the grass stands still, and marks what could be a ball. It names about a dozen places in every picture, and most are wrong: shoes, gloves, painted marks. That is fine, because the next step is strict.

**A throw has to obey gravity.** Only spots that cross the picture fast on one smooth curve count as a flight. Then every pair of players is tried: with both places known, the ball's height is known all along the way, and only the right two people give a curve that falls the way things fall. Last, the flights must make a chain: only who caught the last one can throw the next. This gives the snap, the passer, the throw, the catch and the receiver together. A strong throw that ends where nobody is was an incomplete pass.

**Only one pass forward, and from behind the line.** After a catch the ball often flies on, tossed back or to the referee. The throw is therefore the last one that left from behind the line; whatever follows is not the pass. A throw is called certain only if the snap was seen flying to the thrower, nothing else could be the throw, and the curve fits closely. Otherwise the play says so.

**What the app read does not count until somebody agrees.** Results read from the ball are shown in the replay, but stay out of all statistics and advice until a person presses "That's right", corrects them, or adds the yards.

**The ball AI gets four colour values per picture, though it needs three.** With three (nine for the three pictures), the engine we use read the first layer wrongly on every graphics card, as if the ball were where it was one picture earlier. The app's own check caught it and switched the graphics card off for the ball, so the first published version showed no ball at all on fast computers. The fourth value is ignored, and the answers are the same to the last digit. `e2e/ball.mjs` runs the ball AI through the browser's graphics path, which the unit tests cannot.

**What the ball AI learned from.** Footballs in Open Images (boxes CC BY 4.0, pictures CC BY 2.0), two flag football videos that their owner gave to the public (CC0), and balls pasted into them. No match video from a user of this app was used.

**It says what it does not know.** Every automatic play lists its doubts. What the app read about the throw is kept apart from what a person says, so going through a video again replaces the first and never the second.

**Where on the pitch.** Both sidelines are 25 yards apart and the yard lines 5, which fits the paint in only a few ways. The exact yard line is named only where a sideline is seen to stop at an end line. Cameras mostly stand still between plays, so what one play shows holds for the others. Without paint, all plays together must fit on the pitch. A play is only ever moved as a whole, never turned or bent, and someone who steps out stays out.

**Feet, not the bottom of the box.** The AI's box ends below the front foot. Players now stand 6 % of their height above it, which is between their feet. This alone took the typical error from 0.63 to 0.27 yards on plays marked by hand.

**A second burst of running does not end a play.** A receiver who breaks free looks like a new snap. In one shot, two snaps are never less than ten seconds apart, so the play before now keeps its full length. In the test game this gave back the end of several plays, among them a throw and catch, and a run to a touchdown.

**A leap is not a step back.** Someone who jumps for the ball has their feet higher in the picture, which looks like shooting three yards away. The path was cut there, so the receiver was lost right after a jumping catch. Where a path would be cut, the app now first checks whether a leap explains it. Doing this everywhere bent ordinary running and made players much worse, so it is only done at those places.

**The runner runs on.** When four people meet at a catch, the player tracker may go on with the wrong teammate. If the "catcher" then stands still where a teammate vanished, and somebody in the same shirt runs out of that spot, the two are changed back.

**The flag pull is a guess and says so.** The flag is too small to see. The app looks for the moment a defender reaches the runner and the runner then slows down. That finds the moment a little more than half of the time, and the right defender less than half. So it is shown with a question mark, never stored as a fact and never counted before a person agrees.

**A ball that turns on its way was tipped or bounced.** The flight is cut in two where it turns. Beside a player it was tipped, and then it comes down in other hands or on the grass. With nobody there it bounced, and whoever picks it up has not caught it.

**A defender catches few passes, unless he runs the ball back.** The path of the ball often fits a receiver and the defender beside him equally well. Making interceptions more likely in general turned real catches into interceptions. What does tell them apart is that an interceptor turns round and runs the other way. It is not enough when he falls, stops or runs past a receiver who goes on. The rule was set on two real interceptions and tried on made-up plays.

**One shot fading into another is a cut.** The camera seems to go from one to the other, but people are suddenly much bigger or smaller, more than any zooming explains.

**What did not work for two players who jump for one ball.** The two fit the path of the ball to within 0.04 to 0.4 yards of each other, which is less than the error. Where the catch happened does not tell drops from touchdowns either: both are mostly in the end zone.

**What did not work for dropped passes.** The spots where the ball AI sees a ball after the catch look the same for caught and dropped passes, because a caught ball is carried and tossed around as well. What does help a little is that everybody slows down at once when the play is dead. That also happens after touchdowns and quick flag pulls, so the app only asks and does not decide.

**Players who come back are matched for the whole play at once.** The camera follows the ball, so receivers leave the picture and return seconds later. Every loose piece is given to the player it fits best, or to nobody, by comparing all possible ways to share them out: where each was heading, how fast they would have had to run, the shirt, and whether they would have been in the picture all along.

**Someone who is not seen stays solid, with a dark label.** Players used to turn faint or stop in mid-stride, which looked like a fault. Now they slow down and wait where they were last seen, inside the pitch. Gaps the app filled in are saved as guesses and drawn dashed, never as sightings.

**A changed shirt means a changed person.** When two players cross, the line can hop to the other one. If the shirt turns into another colour and stays that way, the path is cut there. When two people fit about equally well after more than a second, the pieces are left apart rather than guessed.

**Teams by shirt.** Red and navy are about equally dark, so comparing brightness split the teams wrongly. Colour now counts for more than brightness, and each team gets its best five by shirt and side of the line.

**Nobody stands where the camera sees no one.** A player who runs out of the picture used to wait where they were last seen, also when the camera turned there and showed grass. Now they are kept just outside the picture, no faster than people run, and meet the place where they are seen again. Measured on 67 players who left and came back in two matches: the typical (median) distance between where the replay had them and where they turned up went from 6.3 to 3.8 yards. Somebody lost in the middle of the picture is left alone, because they are mostly hidden behind another player.

**The replay asks when the film cannot tell.** In a contested catch both players fit the flight of the ball to within half a yard. A coach sees it at a glance, so one question with buttons is better than a guess. It is asked once, can be undone, and the answer stays when the video is gone through again.

**The score settles what the film cannot show.** Whether a ball was caught is often hidden, but the score is not. The app reads the board at three moments of every play and only ever turns its own unchecked catches into drops, never the other way round. It keeps its hands off when the place on the pitch is a guess, when a flag pull was seen, or when the next play's teams are doubtful, because videos are cut together and plays may be missing. The reader is an existing free one; it runs on the processor, so the graphics card has no part in it.

**The score board is a bonus, never a condition.** Most teams film without one. What it settles must also be read from the play itself as far as possible, and every score is given without it first.

**The camera gives an interception away.** Whoever films follows the ball. When a pass seems to be caught and the picture then swings back against the way the offence goes, by 12 degrees within 1.5 seconds, while somebody beside the catch turns around at once and runs back, the ball was intercepted. It is not used when everybody stopped right after the catch, when a receiver whose team is certain runs back themselves, or from behind the end zone, where a swing means nothing. If the app had put the interceptor in the wrong team, the replay's question offers them as the receiver too.

**A dropped ball counts for more right after the catch.** Much less of its fall has to be seen when it leaves the catcher within 0.4 seconds. Later it may be a player who throws the ball away because the play is over.

**The ball is shown only while there is something to go by.** It flies from the centre to the quarterback, and from there as the app read it from the video. Where the app did not look for the ball, it is hidden after 2.5 seconds unless a throw, catch or run is marked.

**A second copy of the video is opened for the work**, so the one on screen stays free to use.

**Not possible from one camera:** if the camera hardly turns, is zoomed in a lot, and no lines can be read, the zoom cannot be separated from the distance. The app then assumes a normal phone lens. On heavily zoomed television pictures this makes distances too short, by about a fifth on one clip and nearly half on another.

**Nobody runs away from the pitch in the replay.** Whoever is more than a yard past a line slows down and stops at most three yards behind it. This only changes the drawing: speeds, distances and separation still come from where the player was seen. In the video next to it the player may run on.

**A long video is done in stretches.** The app used to look through the whole video before it built the first replay, which for a match of an hour is a long wait with nothing to show, and closing the page lost it all. Now it searches three minutes, builds those plays, and goes on. Plays that begin in the last 20 seconds of a stretch wait for the next one, because what follows can still change them. The only thing that depends on the rest of the video is how strong the strongest snap is, so early on the app may look closely at a stretch or two more. As long as nothing as clear as a snap has been seen, during a warm-up for instance, it only searches on, so the graphics card is not kept busy with nothing. On six recordings no play was lost, and two stretches more were looked at: one was a play found already, the other a real kick. Replays that wait for a newer one carry a mark, so going through a video again can also be broken off and carried on another day.

**The app says when the filming is the problem.** Two numbers tell a good video from a bad one: how many of the players are in the picture in the first five seconds of a play (87 of 100 in the two matches the app reads well, 48 of 100 in one where it failed), and in how many plays the shirts looked alike (7 and 19 of 100, against 92). It only speaks up after five plays. The limits lie well between those numbers but come from few videos.
