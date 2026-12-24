cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/players; S=../../tools/slot.sh; P=../../py/bin/python
while pgrep -f "detect.py small_six" >/dev/null; do sleep 2; done
echo "== found"; $P evaldet.py
echo "== feet"; $S $P feet.py d1 d2 d3
echo "== app tracker on today's halves"
for p in d1 d2 d3; do $S $P app/prep.py $p out/dense_small_halves_$p.json runs/halves_$p 2 .2 && $S node app/run.mjs runs/halves_$p runs/halves_$p.out.json | tail -3; $P evaltrack.py $p runs/halves_$p.out.json app; done
for p in d3 d2 d1; do echo "== masks $p"; $S $P masks.py $p 2 out/mask_${p}_edgetam.json edgetam | tail -1; $P evaltrack.py $p out/mask_${p}_edgetam.json masks; done
for p in d3 d2 d1; do echo "== look by marks $p"; $S $P reid.py truth $p; done
for p in d3 d2; do $S $P dense.py small_six $p; done
echo "== app tracker on six"
for p in d2 d3; do $S $P app/prep.py $p out/dense_small_six_$p.json runs/six_$p 2 .2 && $S node app/run.mjs runs/six_$p runs/six_$p.out.json | tail -3; $P evaltrack.py $p runs/six_$p.out.json app; done
echo chain done
