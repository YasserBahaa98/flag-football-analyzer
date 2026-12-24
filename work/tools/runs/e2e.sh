#!/bin/bash
# waits for the older jobs that were started without the queue, then runs the browser tests
S=/tmp/claude-0/s/484449096625/scratchpad; for i in $(seq 1 120); do L=$(cut -d' ' -f1 /proc/loadavg); awk "BEGIN{exit !($L<3)}" && break; sleep 5; done; echo "load $L"
cd /home/user/flag-football-analyzer; timeout 580 npm run e2e -- --trace off > $S/e2e.log 2>&1; grep -v "^ *ok " $S/e2e.log | tail -5 | cut -c1-500
