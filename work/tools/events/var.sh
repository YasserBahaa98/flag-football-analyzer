# var.sh name 'python edit of files under src/auto' : player benchmark of a changed copy, the repo itself is not touched
S=/tmp/claude-0/s/484449096625/scratchpad; A=$S/acc; R=/home/user/flag-football-analyzer; n=$1; mkdir -p $R/.v_$n; cp -r $R/src $R/.v_$n/src; (cd $R/.v_$n/src/auto && python3 -c "$2") || exit 1
sed "s#$R/src#$R/.v_$n/src#g" $A/bench/play.ts > $A/bench/play_$n.ts; node $A/bench/bundle.mjs $A/bench/play_$n.ts $A/bench/play_$n.mjs; rm -rf $R/.v_$n; cd $A/bench
(node play_$n.mjs ${n}_a.json h_d1 h_d4 h_s1 >/dev/null & node play_$n.mjs ${n}_b.json h_d2 h_d3 h_d5 >/dev/null & wait)
python3 - $n <<'P'
import json,sys
n=sys.argv[1]; a,b=[json.load(open(f'{n}_{k}.json')) for k in 'ab']; a['plays']+=b['plays']; json.dump(a,open(n+'.json','w'))
P
echo "== $n"; $S/bench/run.sh $A/score/score.ts $A/bench/$n.json $A/truth/dev 0 --json $A/bench/$n.score | grep '^[ABCE] ' | cut -c1-140; grep -o '"play":"d[24]","marks":[0-9]*,"right":[0-9]*' $A/bench/$n.score | tr '\n' ' '
