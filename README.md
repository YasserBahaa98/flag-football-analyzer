# Flag Football Analyzer

**Open it: https://yasserbahaa98.github.io/flag-football-analyzer/** (best on a laptop, in Chrome or Edge)

A free web app that helps a flag football team learn from its own game video. Choose a video and it finds the plays, follows the players and builds a 3D replay of each one by itself. You also get player profiles, team habits, a practice plan and reports you can send to a phone.

- **Free.** No account, no subscription, nothing to install.
- **Private.** The video is never uploaded. It stays on your computer, and so does everything you type.
- **Honest.** Speeds, distances and ball paths are estimates and are labelled that way.

## Try it first

Open the app and press **Try the demo season**. It has three made-up games, so you can click on everything without any risk.

**Lost?** Press **Show me around** at the top of any page. It starts the short tour from the beginning, or takes you straight to one thing: pick it from the list **What do you want to do?** The tour borrows the demo season when you have no plays of your own yet, never changes your work, and brings you back to where you were.

## Filming: this matters most

1. **Stay in one spot at the side of the field, as high as you safely can.** A stand, a ladder platform or a tall tripod all help a lot. Turning the camera to follow the play is fine. Walking with it is not.
2. **Keep every player in the picture.** Someone who is never filmed cannot appear in the replay. Avoid zooming. After five plays the app says so if too many players were outside the picture or the shirts look alike.
3. **Do not cut the video during a play.** Edited highlights with close-ups and several cameras mostly cannot be turned into replays.
4. **Turn the phone sideways**, and use 1080p or better.
5. **Give the two teams clearly different shirt colours.** Painted yard lines help too: with them the yards are measured, without them they are estimated.
6. **On an iPhone**, choose Settings > Camera > Formats > **Most Compatible**. Some browsers cannot open the other format.
7. **Ask before you film.** Get permission from the players, and from parents if anyone is under 18. Take care with who receives reports.

## Using it

Use Chrome or Edge on a computer for the film work. Reports are made for phones.

1. **Film room.** Add a game, set how many play on each side, and choose the video. The app works through it and adds each play as soon as it is ready. A video of more than about four and a half minutes is done in stretches of three minutes, so the first replays can be watched while the rest is still being worked on. Keep the page open. You can use other pages meanwhile. If the page was closed or you pressed Stop, choose the video again and press **Go on from there**: it carries on at the last finished stretch. After the app has been improved, press **Go through the video again**: new replays take the place of the old ones, and plays you tagged, named or marked stay. The bin next to the game's name deletes a game.
2. **Say which shirts are yours** when it asks. It then knows your team in the other plays too.
3. **Check the plays.** Each one lists what the app was unsure about, such as the exact snap or the direction. In **Players**, click someone to say who it is, and fix mistakes with *Join*, *Split* and *Correct by clicking*. In **Field**, yellow lines are drawn over the real video so you can see whether the app understood the ground. The app reads the snap, the throw, the catch and who had the ball from the video. In **Tag**, correct what is wrong and add the rest. The app also guesses who pulled the flag; that guess is often wrong, so it carries a question mark.
   - **By hand:** you can still mark where a play starts and ends, match 4 spots on the field when the camera stands still, and trace players yourself. **Do it all for me** builds the replay for a play you marked.
4. **Notes.** Draw on the picture and leave a comment for a player.
5. **Replay.** Watch the play in 3D: turn it with the mouse, roam freely, or pick the sideline, overhead, quarterback, defence or a player's own view. **Who was open at the throw?** compares every receiver's space, and **Show space** draws it on the field. **Save clip** makes a video for the team chat. The **Lines and view** button (sliders) chooses whose running lines are drawn. **Smooth lines**, in the same place, takes small wiggles out of them; switch it off to see them exactly as tracked. The **?** button lists the mouse and keyboard controls.
   - **Video side by side:** the real video and the 3D replay play together from one set of controls, at the same moment. Click a player in either one to highlight them in both. Scroll on the video to zoom in, drag to move the picture. With **What if?**, the left shows what really happened and the right shows your version. **Save clip** then saves both in one video. The demo game is made up, so there it shows a drawing instead of real footage. After reopening the app, choose the video file again first.
   - **Flag pulls and duels:** signs over the players show a missed flag, a runner who got past, and the flag pull, and *Slow key moments* slows down there. **Flag pull?** with a question mark is the app's guess. Under **The ball**, press **That's right**, or click the right defender and press **Pulled the flag now** or **Missed the flag**.
   - **The camera stays** as you chose it when you go to another play.
   - **Free roam:** drag to look around, W A S D to move, E and Q for up and down, Shift to go faster. It works while the play runs too.
   - **What if?** Pause at any moment and drag players to try something that did not happen. Their new lines are drawn in pink. Choose who gets the ball and whether the others carry on or stand still, then press **Play my version**. **Back to the real play** returns to the moment you paused. The real play is never changed, and your versions are not saved, so use **Save clip** to keep one.

Only the paths on the ground come from your video. The trees, stands and lights are decoration. Arms, legs, the way players face and the flight of the ball are drawn to match. In **What if?**, other players do what they really did: they do not react to your change.
6. **Players, Team and Practice plan** fill themselves in. Every finding links to the plays behind it.
7. **Share and save.** Make a report file for a player or the team, and download spreadsheets.

Success rates, tendencies and the play library need only the tags.

**Download a backup after every session** (Share and save). Your work is stored in one browser on one computer, and clearing browser data deletes it. The backup also moves your work to another computer. It does not contain the video.

### Using your Claude subscription

The app does not need Claude and never contacts it. On *Share and save*, **Copy for Claude** copies your numbers and a coaching question. Paste that into your normal Claude chat. Shirt numbers are used instead of names unless you tick the box.

## How far to trust the numbers

**In made-up plays, where the true positions are known** (`npm test` prints these):

| Situation | Typical position error | Typical running speed error |
|---|---|---|
| Camera 6 yards up, precise tracking | 0.16 yd | 4% |
| Camera 6 yards up, rough tracking | 0.28 yd | 8% |
| Camera 6 yards up, traced by hand | 0.30 yd | 9% |
| Camera 2 yards up, precise tracking | 0.41 yd | 8% |

These are middle values: half the errors are bigger. The top speed on a single play is off by more than 10 to 18% about one time in ten. Compare a player with themselves over several plays, and do not treat small differences as real. Real footage will be less accurate than made-up plays, and yards have **not** been checked against a measured real field.

**Fully automatic, on real video.** The first four minutes of one 7-a-side game with painted yard lines, filmed from a stand by someone turning the camera, with both teams in nearly the same shirts. The app was set to 5 a side and nobody helped it:

| What | Result |
|---|---|
| Real plays turned into replays | 7 of 7 |
| Other stretches wrongly turned into replays | 0 of 5 looked at closely |
| Direction of the offence | right on 6 of 7; the wrong one was flagged as unsure |
| Quarterback | right on 5, a referee on 1, blank on 1 |
| Players followed | 8 to 10 per play. Some are missed, and a bystander is sometimes included |
| Top speeds | mostly 5 to 17 mph; the few near 20 are probably too high |

The rules were adjusted on this same game, so expect worse on yours. Low, shaky video without lines works poorly: players are missed and the direction is often a guess. In an edited highlights video of a world championship game, all 24 plays in the first 280 seconds became replays, with 6 to 10 of the 10 players followed. The snap was within about a second of the time judged by eye. The search was adjusted on that same part. On two more minutes that were not used for adjusting, all 9 plays fully or mostly shown became replays, with nothing wrongly added.

**Measured by hand, on plays the app was not tuned on.** Five plays of a world championship game, 5 a side, were marked by hand and kept aside. The version before looked for the ball only around the snap:

| What | Before | Now |
|---|---|---|
| Moments where the right figure stands for a player | 95.2 % | 95.3 % |
| Typical distance from the real place | 0.64 yd | 0.19 yd |
| Two players swapped | 14 times | 4 times |
| Typical error of the snap | 0.20 s | 0.03 s |
| Moments where the ball is with the right person or in the right place | 40 % | 69 %, then 75 % |

The last number went from 69 to 75 % after a mistake that this same test brought to light was put right, so 69 % is the fair one. Throws were found in 4 of 5 plays. On six harder plays that *were* used for tuning, the right figure went from 78 to 89 % of the moments and the ball from 31 to 90 %. All of this is one game with painted lines and a good camera spot, and five plays are few. Expect less on other videos.

**What happened in the play.** The throw, the catch and the result were marked by eye in 46 plays of that same game, and in 32 plays of a second one with another camera and other teams. "Everything right" means the passer, the moment of the throw (within 0.3 s), the moment of the catch (within 0.35 s), the receiver or interceptor, and the result. A play the app does not find counts as wrong. The score board is not used in this table, because most teams film without one:

| What the app reads by itself | First game, 46 plays | Second game, 32 plays |
|---|---|---|
| Passer | 43 | 29 |
| Throw | 44 | 27 |
| Catch | 43 | 27 |
| Receiver or interceptor | 44 | 25 |
| Complete, incomplete or intercepted | 40 | 24 |
| **Everything right** | **38 (83 %)** | **23 (72 %)** |
| Everything right, with the version before | 38 | 20 |

**The app was tuned on all of these plays, so they flatter it.** When 15 plays of the second game had not been looked at yet, 7 of them were fully right. On a new video, expect about half, and check who caught the ball.

**A camera that zooms in hard on the passer does not work yet.** In a third film (college teams, 7 a side), one camera zooms in on the passer and then races after the ball. 32 plays were marked there, 18 of them before the app had seen any of it: most plays were found, but only 2 of those 18 were fully right, and none of the other 14. The receivers are out of the picture until the ball arrives. Film from high up and keep all the players in the picture.

**The score board.** When the video shows the score, the app reads it (on the processor, about a minute per game) together with the clock and the down. Points stay on the board, so a "catch in the end zone" after which the score never changes was a drop. A good fourth down after which the other team has the ball at once was one too. It is only a bonus. In the version before this one it lifted the first game from 38 to 40 plays fully right and the second from 20 to 22, and put none wrong; it was not measured again since. These rules were made while looking at all of these plays. On your own recordings without a score in the picture nothing changes. For games saved earlier, press **Read the score board** in the film room.

What goes wrong most is the end of the pass: two players jump for the same ball and the app gives it to the wrong one, or a dropped pass is shown as caught. When two players were close to the ball, when everybody stops right after a catch, and after every interception, the replay asks **Who came down with it?** One click on the receiver, the defender or nobody puts it right. When the app saw no throw at all, it asks what happened to the ball: a sack, a run, or a pass it missed.

**Next to check** above the replay goes from one of these open questions to the next. In the two games above the app was sure of 38 plays, and 35 of those were fully right (92 %). It asked about the other 40, and all but three of the mistakes in plays it had found were among them. So a coach who answers the questions gets most of the way without watching every play again. This, too, was counted on the plays the app was tuned on.

An incomplete pass counts as right at the moment it was touched or came down. The moment of a flag pull was right in about half of the plays when last measured, and who pulled it less often.

**Speed.** On a computer with an RTX 4060 graphics card and 20 cores, a 9:27 game takes 4:29, down from 9:34 before the speed work. That was measured before the app looked for the ball; the search for the ball adds time that has not been measured on a graphics card yet. Measured on a 4-core computer without a graphics card, on 30 seconds of edited highlights that are nearly all play: 281 seconds, down from 439 before the last speed work. (The search now finds more plays in such videos, so building them all takes longer.) Reading the video, which used to hold back computers with a graphics card, is about 8 times faster.  After each run, open **Speed report** under the result to see how long every step took, and download it to share. It holds times, computer type and counts, never video, pictures or names.

**Graphics cards.** Before using a graphics card, the app looks at a test picture with known people in it. If the answer is wrong, it tries a more precise version of the AI, and then the processor.

The app is also careful with the card:

- **Nothing runs while nothing moves.** A paused replay draws no pictures at all, and a hidden tab pauses. A replay on repeat stops after five minutes without a touch.
- The replay never draws more than about 75 pictures a second, or more than 2560 x 1440 points, however good the screen is.
- The AI gives the card one piece of work at a time, across all open pages of the app, and lets it rest after each. If the card gets much slower, for example because it is hot, the rests get longer.
- A card that needs more than a second for one piece of work is not used. If the card or its driver stops answering, the app stops sending work, and after two failures it leaves the card alone until the page is opened again.
- Fifteen seconds after the work is done, the AI leaves the card.
- In the film room you can choose **Gentle** (at most half of the time) or not to use the card at all.

A web page cannot read a card's temperature. The card and its driver protect themselves against heat; these rules keep the app from asking too much in the first place.

### Other limits

- The place on the pitch comes from painted sidelines, yard lines and end lines. Where they do not show, it is worked out from the other plays, or is a guess, and the play says so.
- Players are often lost before a play ends, mostly because the camera has turned away from them. They get a **dark label** and wait where they were last seen, but never where the camera shows an empty spot: then they are kept just outside the picture until they are seen again. That place is a guess and never counts in any number. Short gaps are filled with a likely path, drawn dashed.
- The ball is found while it is in the air, not in someone's hands. A ball that bounces off the receiver is read as incomplete when that can be seen; if the app got it wrong, press **It was dropped** under **The ball**. Handing the ball over is not seen. Without a throw the ball stays with the passer, and the play says so. Clicking a player there says who caught it or ran with it. What the app read counts in the numbers only after you press **That's right** or correct it.
- Videos that a browser can only read by jumping, and slow computers without a graphics card, skip the search for the ball. The **Speed report** says so.
- Room and "who was open" need at least as many defenders followed as receivers.
- Body technique, such as throwing motion or footwork, is not analysed.
- Tested in Chrome's engine on Linux only. The graphics card mode has run on one Windows computer in Chrome. Not tested: Safari, Firefox, Mac, iPhone HEVC video, a full-length game file, or phone video of a small flag field.

## Putting it online for free

The app is a folder of plain files. Whoever has the address can open the app, but they see only the app: your team's work and video are not in it.

**Netlify (simplest).** Go to <https://app.netlify.com/drop> and drag the built `dist` folder onto the page. The free plan has a monthly allowance that a single team is unlikely to use up.

**GitHub Pages (in use now).** Every change to this repository updates the website by itself. In the repository's **Settings > Pages**, set **Source** to **GitHub Actions**. On a free GitHub account this needs a public repository. The website itself is public either way.

**Not Cloudflare Pages:** it refuses files over 25 MB, and one file here is 28 MB.

Keep the same address once your team has started. Saved work belongs to the address, so moving means restoring from a backup.

## For developers

```
npm install
npm run dev       # work on it
npm run build     # makes dist/
npm test          # unit and accuracy tests
npm run e2e       # browser test, needs a build, ffmpeg and Playwright with Chromium
```

[DECISIONS.md](DECISIONS.md) explains why it is built this way. [PROGRESS.md](PROGRESS.md) says what is done and what is next.

Uses RF-DETR (Apache 2.0) for finding people, PP-OCRv5 by PaddlePaddle (Apache 2.0; stored here in half precision) for reading the score board, onnxruntime-web, Three.js, Preact and Vite (MIT), and the Barlow typeface (OFL).
