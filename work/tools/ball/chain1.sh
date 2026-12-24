#!/bin/bash
# waits for the extraction, then crops, then a first training of 35 minutes
cd /tmp/claude-0/s/484449096625/scratchpad/acc/work/ball; while ! grep -q "t10 0.9" out/extract.log; do sleep 3; done
../../tools/slot.sh ../../py/bin/python clips.py 4 > out/clips.log 2>&1
OMP_NUM_THREADS=2 ../../tools/slot.sh ../../py/bin/python train.py models/v0.pt 35 > out/train_v0.log 2>&1
