cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/players; S=../../tools/slot.sh; P=../../py/bin/python
$S $P detect.py small_six
for p in d3 d2; do $S $P masks.py $p 2 out/mask_${p}_edgetam.json edgetam; done
for p in d3 d2; do $S $P dense.py small_six $p; done
$S $P masks.py d4 2 out/mask_d4_edgetam.json edgetam
$S $P masks.py d1 2 out/mask_d1_edgetam.json edgetam
$S $P dense.py small_six d4
$S $P detect.py small_wide
for p in s1 d5; do $S $P masks.py $p 2 out/mask_${p}_edgetam.json edgetam; $S $P dense.py small_six $p; done
echo chain done
