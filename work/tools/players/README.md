# work/players: finding and following the players
Python = `../../py/bin/python`. Heavy runs through `../../tools/slot.sh`. Installed into acc/py for this: transformers 5.27.1, safetensors, timm (and what they need).
- `common.py` plays, pictures (`frames/<play>/NNNN.jpg`, every 25/s picture, picture k = play start + k*0.04 s), box joining.
- `detect.py <setups> [plays]` boxes every half second -> `out/det_<setup>.json`; setups: small_halves (today), small_six, large_halves, dfl_halves, small_wide ... `dense.py <setup> <play> [step]` the same at 12.5/s -> `out/dense_*`.
- `evaldet.py [plays]` marked people missed per set-up, by how well they can be seen, at four score limits.
- `app/prep.py play boxes.json runs/x 2 .2` then `node app/run.mjs runs/x runs/x.out.json`: the app's REAL linking on any boxes (`app/build.mjs` rebuilds it from the app's source, which is only read).
- `evaltrack.py play file app|paths|masks [from-to]` right line %, IDF1, switches against the hand marks. `view.py` draws the lines on pictures.
- `masks.py play 2 out/mask_x.json edgetam|sam2t` follows the ten people of `seeds.json` with a mask model.
- `reid.py truth|tracks.json play` can look-features pick the right one among team mates? `feet.py plays` box bottom against ankles.
- `timing.py` ms per model. `sync.py` proof of the old 0.48 s box fault. `get.sh` downloads (Hugging Face). `chain4.sh` the last series, log `out/chain4.log`.
- `models/` weights; licences in ../../research/players.md. osnet is for comparison only, not to be shipped.
