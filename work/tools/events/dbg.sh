# dbg.sh w:cut ... : what the ball reading saw in these stretches
S=/tmp/claude-0/s/484449096625/scratchpad; R=/home/user/flag-football-analyzer; rm -rf $R/.dbg; mkdir -p $R/.dbg; cp -r $R/src $R/.dbg/src; cd $R/.dbg/src/auto
python3 - <<'P'
s=open('make.ts').read()
a="const b = quiet(() => readBall(flights(moving(looks), this.aspect),"
assert a in s
s=s.replace(a,"const F0 = flights(moving(looks), this.aspect); (globalThis as any).DBG = { F0, people: r.actors.map((q) => ({ line: q.line, offence: q.team === r.offence, lost: undefined })), r, height: shot.height, looks: moving(looks), aspect: this.aspect }; const b = quiet(() => readBall(F0,")
open('make.ts','w').write(s)
P
sed 's#/home/user/flag-football-analyzer/src#/home/user/flag-football-analyzer/.dbg/src#g' $S/ends/dbg.ts > $S/ends/dbg_.ts; node $S/acc/bench/bundle.mjs $S/ends/dbg_.ts $S/ends/dbg.mjs; rm -rf $R/.dbg; for a in "$@"; do node $S/ends/dbg.mjs $a & done; wait
