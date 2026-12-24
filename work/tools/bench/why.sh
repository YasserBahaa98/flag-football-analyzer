#!/bin/bash
# why.sh prefix... : prints every flight and the pairs of people it fits, without touching the app's code
A=/tmp/claude-0/s/484449096625/scratchpad/acc; cd /home/user/flag-football-analyzer; node $A/bench/bundle.mjs $A/bench/play.ts $A/bench/why_.mjs; python3 - <<'P'
p='/tmp/claude-0/s/484449096625/scratchpad/acc/bench/why_.mjs'; s=open(p).read(); i=s.index('const worth = (l) => Math.min(l.flight.score'); j=s.index('\n',s.index(';',i))
s=s[:j]+"\nfor (const f of found.slice(0,12)) { const q=legs.filter((l)=>l.flight===f).sort((a,b)=>a.cost-b.cost).slice(0,4); const e=f.dots.at(-1), b=f.dots[0]; console.log('  FL',f.from.toFixed(2),f.to.toFixed(2),'score',f.score.toFixed(1),`(${(b.img.x*1280).toFixed()},${(b.img.y*720).toFixed()})>(${(e.img.x*1280).toFixed()},${(e.img.y*720).toFixed()})`,q.map((l)=>`${l.by}>${l.to}${people[l.to].offence?'':'x'} ${l.start.toFixed(2)}-${l.land.toFixed(2)} c${l.cost.toFixed(2)} w${worth(l).toFixed(1)}`).join(' | ')); }\n"+s[j:]; open(p,'w').write(s)
P
node $A/bench/why_.mjs /tmp/why.json "$@"
