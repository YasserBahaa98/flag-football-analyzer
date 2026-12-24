#!/bin/bash
# v0 on every picture, then RF-DETR on the hand-marked pictures only (ev 0): six full-size tiles, then the two halves the app uses today
cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/ball; P="d1 d2 d3 d4 d5 s1"; while ! grep -q "^s1" out/align.log; do sleep 1; done
export OMP_NUM_THREADS=2; ../../tools/slot.sh ../../py/bin/python infer.py models/v0.pt v0 1 $P > out/infer_v0.log 2>&1
../../tools/slot.sh ../../py/bin/python det.py ../../../models/small_model.onnx sixm six 0 2 $P > out/sixm.log 2>&1
../../tools/slot.sh ../../py/bin/python det.py ../../../models/small_model.onnx halfm half 0 2 $P > out/halfm.log 2>&1
echo done > out/eval.done
