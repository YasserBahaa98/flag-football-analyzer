#!/bin/bash
# slot.sh command...: waits for one of 3 places, then runs the command with 1-2 threads. For everything that computes longer than about 10 seconds.
export OMP_NUM_THREADS=${OMP_NUM_THREADS:-1} OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
D=$(dirname "$0")/slots
while :; do for i in 1 2 3; do exec 9>"$D/$i"; if flock -n 9; then "$@"; r=$?; flock -u 9; exit $r; fi; exec 9>&-; done; sleep 1; done
