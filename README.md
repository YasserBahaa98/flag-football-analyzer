# Flag Football Analyzer

**Open it: https://yasserbahaa98.github.io/flag-football-analyzer/** (best on a laptop, in Chrome or Edge)

A free web app that helps a flag football team learn from its own game video. You cut the video into plays, follow the players, and get 3D replays, player profiles, team habits, a practice plan and reports you can send to a phone.

- **Free.** No account, no subscription, nothing to install.
- **Private.** The video is never uploaded. It stays on your computer, and so does everything you type.
- **Honest.** Speeds, distances and ball paths are estimates and are labelled that way.

## Try it first

Open the app and press **Try the demo season**. It has three made-up games, so you can click on everything without any risk.

## Filming: this matters most

1. **Keep the camera completely still during a play.** Use a tripod or clamp the phone to a fence. Do not pan or zoom. If the camera moves, the app hides the yard figures.
2. **Film from the sideline, as high as you safely can.** A stand, a ladder platform or a tall tripod all help. In our made-up test plays, positions were more than twice as accurate from 6 yards up as from 2.
3. **Turn the phone sideways** and get at least **4 cones or line corners** in the picture, spread out. 5 or more is better, because then the app can check itself.
4. **Give the two teams clearly different shirt colours.**
5. **On an iPhone**, choose Settings > Camera > Formats > **Most Compatible**. Some browsers cannot open the other format.
6. **Ask before you film.** Get permission from the players, and from parents if anyone is under 18. Take care with who receives reports.

## Using it

Use Chrome or Edge on a computer for the film work. Reports are made for phones.

1. **Film room > Tag.** Open the video. Mark where a play starts and ends, then the snap, throw, catch and flag pull. Add the down, the play name and the result.
2. **Field.** Click a cone or corner in the video, then the same spot on the small field. Do at least 4. You do this once per camera position, not once per play.
3. **Players.** Press **Find players with AI**, then say who is who. Fix mistakes with *Join*, *Split* and *Correct by clicking*. You can also press **Trace a player** and do it all by hand.
4. **Notes.** Draw on the picture and leave a comment for a player.
5. **Replay.** Watch the play in 3D: turn it with the mouse, roam freely, or pick the sideline, overhead, quarterback, defence or a player's own view. **Who was open at the throw?** compares every receiver's space, and **Show space** draws it on the field. **Save clip** makes a video for the team chat. **Smooth lines** takes small wiggles out of the drawn running lines; switch it off to see them exactly as tracked.
   - **Video side by side:** the real video and the 3D replay play together from one set of controls, at the same moment. Click a player in either one to highlight them in both. Scroll on the video to zoom in, drag to move the picture. With **What if?**, the left shows what really happened and the right shows your version. **Save clip** then saves both in one video. The demo game is made up, so there it shows a drawing instead of real footage. After reopening the app, choose the video file again first.
   - **Free roam:** drag to look around, W A S D to move, E and Q for up and down, Shift to go faster. It works while the play runs too.
   - **What if?** Pause at any moment and drag players to try something that did not happen. Their new lines are drawn in pink. Choose who gets the ball and whether the others carry on or stand still, then press **Play my version**. **Back to the real play** returns to the moment you paused. The real play is never changed, and your versions are not saved, so use **Save clip** to keep one.

Only the paths on the ground come from your video. Arms, legs, the way players face and the flight of the ball are drawn to match. In **What if?**, other players do what they really did: they do not react to your change.
6. **Players, Team and Practice plan** fill themselves in. Every finding links to the plays behind it.
7. **Share and save.** Make a report file for a player or the team, and download spreadsheets.

You get a lot from step 1 alone: success rates, tendencies and the play library need only tags. Steps 2 and 3 add yards, speeds and replays, so start with your most important plays.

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

**On one real play, filmed badly for this purpose** (5.4 seconds, low camera that swings with the play):

- The AI took 38 seconds on 3 processor cores without a graphics card, after a one-time 31 MB download. A computer with a supported graphics card should be faster, but that has not been tested.
- For about the first 3 seconds, players on the field mostly kept their own track. The three nearest the camera were followed correctly for as long as they were in the picture.
- When the camera swung, players bunched in the middle swapped tracks or were lost.
- It gave 27 tracks, because people on the sideline were included. Mapping the field first is meant to remove people outside it, but this clip could not be mapped.
- At least one player was put on the wrong team.

So expect to spend time correcting the AI on every play. A still, high camera should do better, but it has not been tried on real footage yet.

### Other limits

- The ball is not tracked. Its path is drawn from the throw and catch you mark.
- Room and "who was open" need at least as many defenders followed as receivers.
- Body technique, such as throwing motion or footwork, is not analysed.
- Tested in Chrome's engine on Linux only. Not tested: Safari, Firefox, Windows, Mac, graphics card mode, iPhone HEVC video, or a full-length game file.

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

Uses RF-DETR (Apache 2.0) for finding people, onnxruntime-web, Three.js, Preact and Vite (MIT), and the Barlow typeface (OFL).
