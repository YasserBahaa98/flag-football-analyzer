#!/bin/bash
# second training (70 minutes from v0, 2 threads), then its scores: out/train_v1.log, models/v1.pt (saved every 4 minutes), models/ballnet_v1.onnx, out/score_v1.txt; last line "ALL DONE"
cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/ball; export OMP_NUM_THREADS=2; PY=../../py/bin/python; SL=../../tools/slot.sh
while pgrep -f "det.py .*six3" > /dev/null; do sleep 2; done
$SL $PY train.py models/v1.pt 70 models/v0.pt 2.5e-3 > out/train_v1.log 2>&1
$PY export.py models/v1.pt models/ballnet_v1.onnx > out/score_v1.txt 2>&1
$SL $PY infer.py models/v1.pt v1 1 d1 d2 d3 d4 d5 s1 > out/infer_v1.log 2>&1
( $PY score.py v0 v1; $PY table.py v0 v1 six3; $PY flights.py v1 .3 ) >> out/score_v1.txt 2>&1
echo "ALL DONE $(date -u)" >> out/score_v1.txt
