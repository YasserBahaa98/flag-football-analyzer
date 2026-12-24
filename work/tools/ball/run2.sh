#!/bin/bash
# after v0's pass over the plays: mine the crops, then RF-DETR on the hand-marked pictures
cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/ball; P="d1 d2 d3 d4 d5 s1"; export OMP_NUM_THREADS=2
while ! grep -q "v0 s1" out/infer_v0.log; do sleep 1; done
../../tools/slot.sh ../../py/bin/python mine.py models/v0.pt > out/mine.log 2>&1
../../tools/slot.sh ../../py/bin/python det.py ../../../models/small_model.onnx sixm six 0 2 $P > out/sixm.log 2>&1
../../tools/slot.sh ../../py/bin/python det.py ../../../models/small_model.onnx halfm half 0 2 $P > out/halfm.log 2>&1
echo done > out/eval.done
