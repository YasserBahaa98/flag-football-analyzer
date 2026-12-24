import json,sys,glob,numpy as np
# is the app's runner the marked runner at the marked end of the play?
M=[m for k in 'abc' for m in json.load(open(f'../ev/{k}/marks.json'))]
for name in sys.argv[1:]:
    O={}
    for f in glob.glob(f'{name}_p_*.json'): O.update(json.load(open(f)))
    r=[]
    for w,o in sorted(O.items(),key=lambda q:float(q[0])):
        m=[m for m in M if abs(m['start']-float(w))<1.6][0]
        if m['result']!='complete' or not m.get('carrier') or not m['catch']: continue
        k=[k for k in o['tracks'] if k.get('target')]; best=None
        t=m['end']
        def pos(k,t):
            P=[p for p in k['points'] if abs(p['t']-t)<.12 and p.get('by')!='guess']
            return min(P,key=lambda p:abs(p['t']-t)) if P else None
        d=lambda p:np.hypot((p['x']-m['carrier'][0])*1.78,p['y']-m['carrier'][1])
        q=pos(k[0],t) if k else None; near=[(d(pos(x,t)),x.get('side')) for x in o['tracks'] if pos(x,t)]
        r.append((w,None if q is None else round(float(d(q)),3),round(float(min(near)[0]),3) if near else None))
    ok=sum(1 for x in r if x[1] is not None and x[1]<.05); print(name,'runner right at the end',ok,'/',len(r),[x for x in r if x[1] is None or x[1]>=.05])
