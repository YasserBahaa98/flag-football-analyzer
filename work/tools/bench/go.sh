#!/bin/bash
# go.sh name [set=h] : all six tuning plays with the app's code as it is now -> name.json, two at a time, then the score
S=/tmp/claude-0/s/484449096625/scratchpad; A=$S/acc; cd /home/user/flag-football-analyzer; n=$1; h=${2:-h}
node $A/bench/bundle.mjs $A/bench/play.ts $A/bench/play_$n.mjs; cd $A/bench
(node play_$n.mjs ${n}_a.json ${h}_d1 ${h}_d4 ${h}_s1 & node play_$n.mjs ${n}_b.json ${h}_d2 ${h}_d3 ${h}_d5 & wait) | sort
python3 - $n <<'P'
import json,sys
n=sys.argv[1]; a,b=[json.load(open(f'{n}_{k}.json')) for k in 'ab']; a['plays']+=b['plays']; json.dump(a,open(n+'.json','w'))
P
$S/bench/run.sh $A/score/score.ts $A/bench/$n.json $A/truth/dev 0 --json $A/bench/$n.score
