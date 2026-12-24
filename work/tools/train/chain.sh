# chain.sh tag : both matches with the ball spots of this version of the ball AI
S=/tmp/claude-0/s/484449096625/scratchpad; t=$1; cd $S/ends; rm -f z${t}_p_*.json
sed "s/b_v0_/b_${t}_/g" ev.ts > evz_$t.ts; node $S/acc/bench/bundle.mjs evz_$t.ts evz_$t.mjs; grep . all46 | xargs -P 4 -I{} sh -c 'node evz_'$t'.mjs z'$t'_p_$(echo {} | cut -d: -f1).json {}'; python3 cmp.py z${t}_p_*.json | cut -c1-190 > $S/train/spain_$t.txt
cd $S/bra; sed "s/b_v0_/b_${t}_/g" ev.ts > evz_$t.ts
W=$(python3 -c "import json; d=json.load(open('now5.json')); print(' '.join(f'{float(k):g}:{v[\"cut\"]:g}' if 'cut' in v else f'{float(k):g}:999' for k,v in d.items()))"); EV=evz_$t.ts bash go.sh z$t $W | cut -c1-260 > $S/train/brazil_$t.txt; echo finished $t
