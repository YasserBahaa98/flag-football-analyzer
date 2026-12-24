"""link.py play prefix [look|nolook] [key=value..] : try-out of linking the whole play at once. Reads <prefix>.json (boxes) and the camera from <prefix>.out.json, writes <prefix>.link_<look>.json for `evaltrack.py play file paths`.
1 short sure pieces: a box joins a piece only when no other box or piece fits nearly as well. 2 every piece's end is matched with a later piece's start, all at once (assignment problem): place and speed on the ground, size, shirt, look, time unseen. 3 gaps filled on the ground."""
import sys,json; from common import *; from scipy.optimize import linear_sum_assignment as lsa
play,pre=sys.argv[1:3]; mode=sys.argv[3] if len(sys.argv)>3 else 'nolook'; A=16/9
C=dict(gate=.38,margin=.17,none=9.,look=14.,shirt=2.2,hidden=.18,outside=.02,maxgap=7.,sig=.45,acc=1.6); C.update({k:float(v) for k,v in (a.split('=') for a in sys.argv[4:])})
J=json.load(open(pre+'.json')); O=json.load(open(pre+'.out.json')); H=O['height']; PO=O['poses']; ts=J['t']; assert len(PO)==len(ts) and abs(PO[-1]['t']-ts[-1])<.01
Rm=[np.array(p['r']).reshape(3,3) for p in PO]; F=[p['f'] for p in PO]
def ground(i,x,y):
    d=Rm[i]@np.array([(x-.5)*A/F[i],(.5-y)/F[i],1.]); return np.array([-d[0]*H/d[1],-d[2]*H/d[1]]) if d[1]<-1e-3 else None
def pict(i,g):
    d=Rm[i].T@np.array([g[0],-H,g[1]]); return np.array([.5+d[0]*F[i]/d[2]/A,.5-d[1]*F[i]/d[2]]) if d[2]>.1 else np.array([9.,9.])
q=O['paths'][0]['pts'][0]; assert np.hypot(*(ground(0,q[1]/1280,q[2]/720)-q[5:7]))<.3,(ground(0,q[1]/1280,q[2]/720),q)   # same sums as the app
D=[]
for i,L in enumerate(J['people']):
    B=[[p['x']*1280,p['y']*720,(p['x']+p['w'])*1280,(p['y']+p['h'])*720,p['score'],p['color']] for p in L]; r=[]
    for b in nms(B,.7,.92):
        h=(b[3]-b[1])/720; x,y=(b[0]+b[2])/2/1280,b[3]/720-.06*h; g=ground(i,x,y)
        if h>.02 and g is not None and np.hypot(*g)<95: r.append(dict(i=i,x=x,y=y,h=h,g=g,s=b[4],c=np.array(b[5]),b=b[:4]))
    for a in r: a['near']=max([iou(a['b'],o['b']) for o in r if o is not a] or [0])
    D.append(r)
# 1 pieces
live=[];P=[]
def speed(p,end=True,n=7):
    q=p[-n:] if end else p[:n]; t=np.array([ts[d['i']] for d in q]); g=np.array([d['g'] for d in q])
    if len(q)<3: return np.zeros(2)
    v=np.polyfit(t-t.mean(),g,1)[0]*min(1,(len(q)-1)/5); s=np.hypot(*v); return v*min(1,9/max(s,1e-6))
for i,r in enumerate(D):
    live=[p for p in live if ts[i]-ts[p[-1]['i']]<=.26]; M=np.full((len(live),len(r)),9.)
    for a,p in enumerate(live):
        l=p[-1]; dt=ts[i]-ts[l['i']]; g=l['g']+speed(p)*dt; w=pict(i,g)
        for b,d in enumerate(r):
            e=np.hypot((d['x']-w[0])*A,(d['y']-w[1]))/max(d['h'],l['h']); M[a,b]=e+.5*abs(np.log(d['h']/l['h']))+.0012*np.abs(d['c']-l['c']).mean()
    used=set(); gone=set()
    if M.size:
        for a,b in zip(*lsa(np.minimum(M,2))):
            if M[a,b]>C['gate']: continue
            oa=np.delete(M[a],b).min() if len(r)>1 else 9; ob=np.delete(M[:,b],a).min() if len(live)>1 else 9
            if min(oa,ob)-M[a,b]<C['margin']: gone.add(a); continue      # two fit about equally well: cut, decide later
            live[a].append(r[b]); used.add(b)
    live=[p for a,p in enumerate(live) if a not in gone]
    for b,d in enumerate(r):
        if b not in used: p=[d]; live.append(p); P.append(p)
P=[p for p in P if len(p)>=2 or p[0]['s']>.5]; P.sort(key=lambda p:p[0]['i']); n=len(P)
# 2 look
def crops(p,end):
    q=[d for d in (p[::-1] if end else p) if abs(ts[d['i']]-ts[p[-1 if end else 0]['i']])<.8]; q=sorted(q[:9],key=lambda d:d['near']); return q[:3]
V={}
if mode=='look':
    import reid,pickle; net=globals().get('NET') or reid.Dino(); want={}; pf=HERE+f'out/look_{play}.pkl'; DISK=pickle.load(open(pf,'rb')) if os.path.exists(pf) else {}; n0=len(DISK)
    for a,p in enumerate(P):
        for e in (0,1):
            for d in crops(p,e): want.setdefault(d['i'],[]).append((a,e,d))
    raw={}; cache={}
    for i,L in sorted(want.items()):
        u={id(d):d for _,_,d in L}; kk=lambda d:(i,round(d['b'][0]),round(d['b'][1]),round(d['b'][3])); todo=[d for d in u.values() if kk(d) not in DISK]
        if todo:
            for d,v in zip(todo,net(pic(play,J['k'][i]),[d['b'] for d in todo])): DISK[kk(d)]=v.astype(np.float16)
        for z,d in u.items(): cache[z]=DISK[kk(d)].astype(np.float32)
        for a,e,d in L: raw.setdefault((a,e),[]).append(cache[id(d)])
    if len(DISK)>n0: pickle.dump(DISK,open(pf,'wb'))
    mu=np.mean(list(cache.values()),0); V={k:(lambda m:m/np.linalg.norm(m))(np.mean(v,0)-mu) for k,v in raw.items()}
def shirt(p,end): return np.median([d['c'] for d in crops(p,end)],0)
sh=[(shirt(p,0),shirt(p,1)) for p in P]; sp=[(speed(p,False),speed(p,True)) for p in P]
W=np.full((n,n),1e3)
for a in range(n):
    e=P[a][-1]; te=ts[e['i']]
    for b in range(n):
        s=P[b][0]; dt=ts[s['i']]-te
        if a==b or dt<=.01 or dt>C['maxgap']: continue
        u=s['g']-e['g']
        if np.hypot(*u)>9.5*dt+1.2: continue
        # where the two pieces meet when each keeps its speed for a while
        k=(1-np.exp(-1.2*dt))/1.2; mid=(e['g']+sp[a][1]*k/2*1.0)-(s['g']-sp[b][0]*k/2); far=max(e['g'][1],s['g'][1])/30
        sig=np.array([C['sig']+C['acc']*dt**1.3/2,C['sig']*(1+2*far)+C['acc']*dt**1.3/2]); c=((mid/sig)**2).sum()/2; c=min(c,6+.3*c)
        c+=1.5*np.log1p(dt)+2*abs(np.log(e['h']/s['h']))*(dt<.6)
        if c>C['none']+(.6*C['look'] if V else 0): continue
        for i in range(e['i']+1,s['i']):
            w=pict(i,e['g']+u*(ts[i]-te)/dt); inside=.01<w[0]<.99 and .02<w[1]<.985
            if inside: covered=any(abs(d['x']-w[0])*A<.5*d['h'] and abs(d['y']-w[1])<.45*d['h'] for d in D[i]); c+=C['hidden']*(.3 if covered else 1)
            else: c+=C['outside']
        c+=C['shirt']*max(0,np.abs(sh[a][1]-sh[b][0]).mean()-10)/20
        if V and (a,1) in V and (b,0) in V: c+=C['look']*(.45*np.exp(-dt/2.5)+.0-float(V[a,1]@V[b,0]))*(.35+.65*np.exp(-dt/2.5))
        W[a,b]=c
r,c=lsa(np.hstack([W,np.where(np.eye(n)>0,C['none'],1e3)])); nxt={a:b for a,b in zip(r,c) if b<n}; first=set(range(n))-set(nxt.values()); out=[]
for a in sorted(first):
    ch=[a]
    while ch[-1] in nxt: ch.append(nxt[ch[-1]])
    L=[d for z in ch for d in P[z]]; pts=[]
    for d,e in zip(L,L[1:]+[None]):
        pts.append([ts[d['i']],d['x']*1280,d['y']*720,d['h']*720,d['s']])
        if e:
            for i in range(d['i']+1,e['i']): w=pict(i,d['g']+(e['g']-d['g'])*(ts[i]-ts[d['i']])/(ts[e['i']]-ts[d['i']])); pts.append([ts[i],w[0]*1280,w[1]*720,d['h']*720,0])
    out.append(dict(pts=pts,pieces=len(ch)))
json.dump(dict(paths=out),open(f'{pre}.link_{mode}.json','w')); print(play,mode,'pieces',n,'lines',len(out),'joined',len(nxt))
