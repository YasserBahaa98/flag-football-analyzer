import json,glob,numpy as np
S='/tmp/claude-0/s/484449096625/scratchpad/'; F=[f for d in ('ends','acc','bra') for f in glob.glob(S+d+'/win/b_v2_*.json')]; P=[(json.load(open(f.replace('b_v2_','b_v0_'))),json.load(open(f)),f) for f in F]
def rank(k,n=20): 
    v=[sorted([z[2] for z in p['spots']],reverse=True)+[0]*(n-len(p['spots'])) for t in P for p in t[k]]; return np.sort(np.concatenate(v))
a,b=rank(0),rank(1); m=min(len(a),len(b)); q=np.linspace(0,1,2001); A,B=np.quantile(a,q),np.quantile(b,q); B=np.maximum.accumulate(B+np.arange(2001)*1e-9)
cal=lambda s: float(np.interp(s,B,A)); print([(s,round(cal(s),2)) for s in (.05,.1,.2,.3,.5,.7,.9)])
for o,n,f in P:
    N=[dict(t=p['t'],spots=[[x,y,round(cal(s),3)] for x,y,s in p['spots'] if cal(s)>.04]) for p in n]; json.dump(N,open(f.replace('b_v2_','b_c2_'),'w')); assert len(o)==len(N); R=[]
    for p,r in zip(o,N):
        L=[]; used=set()
        for x,y,s in p['spots']:
            k=[(np.hypot((u-x)*1280,(v-y)*720),i) for i,(u,v,w) in enumerate(r['spots']) if i not in used]; k=min(k) if k else (99,0)
            if k[0]<6: u,v,w=r['spots'][k[1]]; used.add(k[1]); L.append([round((x*s+u*w)/(s+w),5),round((y*s+v*w)/(s+w),5),round((s+w)/2,3)])
            else: L.append([x,y,round(s/2,3)])
        L+=[[u,v,round(w/2,3)] for i,(u,v,w) in enumerate(r['spots']) if i not in used]; R.append(dict(t=p['t'],spots=sorted([z for z in L if z[2]>.04],key=lambda z:-z[2])[:20]))
    json.dump(R,open(f.replace('b_v2_','b_mx_'),'w'))
