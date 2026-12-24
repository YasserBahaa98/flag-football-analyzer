cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/players; S=../../tools/slot.sh; P=../../py/bin/python
$S $P detect.py small_halves
$S $P masks.py d1 2 out/mask_d1_edgetam.json edgetam
$S $P detect.py large_halves
for p in d4 s1; do $S $P masks.py $p 2 out/mask_${p}_edgetam.json edgetam; done
$S $P detect.py dfl_halves
for p in d2 d3 d5; do $S $P masks.py $p 2 out/mask_${p}_edgetam.json edgetam; done
echo chain done
