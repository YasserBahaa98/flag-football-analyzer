import json,glob,numpy as np
R=[]
for f in glob.glob('feat_dev/*.json')+glob.glob('feat_hid/*.json'):
    d=json.load(open(f)); b=d['ball'] or {}
    if b.get('result')!='complete' or d['target']<0 or 'catch' not in b: continue
    if d['m']['result'] not in('complete','incomplete'): continue
    c=b['catch']; P=[(np.array(k['p'])[:,:3],k['o']) for k in d['tracks']]
    at=lambda p,t: np.array([np.interp(t,p[:,0],p[:,1]),np.interp(t,p[:,0],p[:,2])]) if len(p) and p[0,0]-.1<=t<=p[-1,0]+.1 else None
    T=P[d['target']][0]; a=[at(T,c+x) for x in (-.4,0,.6,1.2,1.8)]
    sp=lambda i,j,dt: None if a[i] is None or a[j] is None else round(float(np.hypot(*(a[j]-a[i]))/dt),1)
    # everyone else: speed before and after
    oth=[]; clo=[]
    for i,(p,o) in enumerate(P):
        if i==d['target']: continue
        q=[at(p,c+x) for x in(-.5,0,.7,1.4)]
        if any(v is None for v in q): continue
        oth.append((np.hypot(*(q[1]-q[0]))/.5,np.hypot(*(q[3]-q[2]))/.7))
        if not o and a[1] is not None and a[3] is not None: clo.append(np.hypot(*(q[1]-a[1]))-np.hypot(*(q[3]-(a[3]))))
    ob=np.mean([x[0] for x in oth]) if oth else np.nan; oa=np.mean([x[1] for x in oth]) if oth else np.nan
    R.append((d['m']['result'],d['m'].get('end_kind'),d['w'],sp(0,1,.4),sp(1,2,.6),sp(2,3,.6),sp(3,4,.6),round(float(ob),1),round(float(oa),1),round(float(np.max(clo)),1) if clo else None,round(d['m']['end']-c,1)))
print('result kind play | catcher speed before, 0-.6, .6-1.2, 1.2-1.8 | others before, after | best closing | real end - catch')
for r in sorted(R,key=lambda r:(r[0],r[1])): print(*r)
