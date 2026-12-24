cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/players; S=../../tools/slot.sh; P=../../py/bin/python
for p in d3; do echo "== masks $p"; $S $P masks.py $p 2 out/mask_${p}_edgetam.json edgetam 2>&1 | tail -1; $P evaltrack.py $p out/mask_${p}_edgetam.json masks; done
echo "== grid"; $S $P grid.py 2>&1 | grep -v "Loading\|Warn"
echo "== app tracker on today's halves"
for p in d4 d5 s1; do $S $P app/prep.py $p out/dense_small_halves_$p.json runs/halves_$p 2 .2 && $S node app/run.mjs runs/halves_$p runs/halves_$p.out.json | tail -3; $P evaltrack.py $p runs/halves_$p.out.json app; $P why.py $p runs/halves_$p.out.json out/dense_small_halves_$p.json; done
echo "== held out"; $S $P held.py 2>&1 | grep -v "Loading\|Warn"
for p in d2 d4 d1 d5 s1; do echo "== masks $p"; $S $P masks.py $p 2 out/mask_${p}_edgetam.json edgetam 2>&1 | tail -1; $P evaltrack.py $p out/mask_${p}_edgetam.json masks; done
echo chain5 done
