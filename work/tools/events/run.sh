# run.sh name listfile : these plays with the app's code as it is now, three at a time, scored
S=/tmp/claude-0/s/484449096625/scratchpad; cd $S/ends; rm -f $1_p_*.json; node $S/acc/bench/bundle.mjs ev.ts ev_$1.mjs; grep . $2 | xargs -P 3 -I{} sh -c 'node ev_'$1'.mjs '$1'_p_$(echo {} | cut -d: -f1).json {}'; python3 cmp.py $1_p_*.json | cut -c1-190
