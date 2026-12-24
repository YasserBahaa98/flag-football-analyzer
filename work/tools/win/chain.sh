#!/bin/bash
# waits for each prepared stretch, then runs the ball AI over it
A=/tmp/claude-0/s/484449096625/scratchpad/acc; cd $A/win; tag=$1; mod=$2; shift 2
for a in "$@"; do for i in $(seq 1 700); do [ -f w_$a.json ] && break; sleep 5; done; OMP_NUM_THREADS=1 $A/py/bin/python ballwin.py $tag $mod $a; done; echo CHAIN DONE
