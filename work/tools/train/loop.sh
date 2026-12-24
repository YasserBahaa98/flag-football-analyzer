cd /tmp/claude-0/s/484449096625/scratchpad/train; export OMP_NUM_THREADS=1
while :; do last=$(grep -c '^done' get.log); nice -n 12 ../acc/py/bin/python make.py $1 $2 $3; [ "$last" -ge 1 ] && break; sleep 15; done; echo "ready $1 $3"
