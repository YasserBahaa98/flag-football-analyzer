cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/players; S=../../tools/slot.sh; P=../../py/bin/python
while pgrep -f "detect.py small_halves" >/dev/null; do sleep 1; done
$S $P masks.py d1 2 out/mask_d1_edgetam.json edgetam
for p in d1 d4; do $S $P dense.py small_halves $p; done
$S $P masks.py d4 2 out/mask_d4_edgetam.json edgetam
$S $P detect.py large_halves
$S $P dense.py small_halves s1
$S $P masks.py s1 2 out/mask_s1_edgetam.json edgetam
$S $P detect.py dfl_halves
for p in d2 d3 d5; do $S $P masks.py $p 2 out/mask_${p}_edgetam.json edgetam; $S $P dense.py small_halves $p; done
echo chain done
