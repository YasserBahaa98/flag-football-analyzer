# feat.sh list : dumps what the app read in every prepared play, 3 at a time
S=/tmp/claude-0/s/484449096625/scratchpad; R=/home/user/flag-football-analyzer; cd $S/ends; rm -rf $R/.dbg; mkdir -p $R/.dbg; cp -r $R/src $R/.dbg/src
python3 - <<'P'
p='/home/user/flag-football-analyzer/.dbg/src/auto/make.ts'; s=open(p).read()
a="const b = quiet(() => readBall(flights(moving(looks), this.aspect),"; assert a in s
s=s.replace("const b = quiet(() => readBall(flights(moving(looks), this.aspect), ","const F0 = flights(moving(looks), this.aspect); const HP = ").replace("})), { snap: r.snap, end: r.end, height: shot.height, down: r.down, line: r.ball, passer: r.passer })) ?? { saw: false };","})); (globalThis as any).DBG = { F0, people: HP, r, height: shot.height, looks: moving(looks), aspect: this.aspect }; const b = quiet(() => readBall(F0, HP, { snap: r.snap, end: r.end, height: shot.height, down: r.down, line: r.ball, passer: r.passer })) ?? { saw: false };"); assert "const HP" in s and "DBG" in s
open(p,'w').write(s)
P
sed 's#/home/user/flag-football-analyzer/src#/home/user/flag-football-analyzer/.dbg/src#g' feat.ts > feat_.ts; node $S/acc/bench/bundle.mjs feat_.ts feat.mjs; rm -rf $R/.dbg; printf '%s\n' "$@" | xargs -P 3 -n 1 node feat.mjs
