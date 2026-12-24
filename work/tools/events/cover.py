import json,sys,glob
# share of time from the snap to the marked end that each player was really seen; and the ball carrier from the catch to the end
M=[m for k in 'abc' for m in json.load(open(f'/tmp/claude-0/s/484449096625/scratchpad/ev/{k}/marks.json'))]
import math
for name in sys.argv[1:]:
    O={}
    for f in glob.glob(f'{name}_p_*.json'): O.update(json.load(open(f)))
    tot=[];car=[];bad=[]
    for w,o in sorted(O.items(),key=lambda q:float(q[0])):
        m=[m for m in M if abs(m['start']-float(w))<1.6][0]
        def cov(k,a,b):
            T=[p['t'] for p in k['points'] if p.get('by')!='guess' and a<=p['t']<=b]; n=int((b-a)/.1)
            return sum(any(abs(t-(a+i*.1))<.08 for t in T) for i in range(n))/max(1,n)
        c=[cov(k,m['snap'],m['end']) for k in o['tracks']]; tot.append(sum(c)/10)
        a=m['catch'] or m['snap']; t=[k for k in o['tracks'] if (k.get('target') if m['catch'] else k.get('passer'))]
        q=cov(t[0],a,m['end']+.5) if t else 0; car.append(q)
        if q<.8 or tot[-1]<.75: bad.append(f'{w}: all {tot[-1]:.2f} carrier {q:.2f}')
    print(name,f'players {sum(tot)/len(tot):.3f} carrier {sum(car)/len(car):.3f}',bad)
