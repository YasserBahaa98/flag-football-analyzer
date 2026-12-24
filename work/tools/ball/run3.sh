#!/bin/bash
cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/ball; while ! grep -q places out/mine.log; do sleep 1; done
../../tools/slot.sh ../../py/bin/python det.py ../../../models/small_model.onnx six3 six -3 2 d1 d2 d3 d4 d5 s1 > out/six3.log 2>&1
