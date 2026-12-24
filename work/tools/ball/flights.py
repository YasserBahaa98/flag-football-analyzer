# flights.py tag [limit]: joins the spots of one play into thrown balls: smooth curves (second degree in both directions) on the still ground picture. Prints how much of the marked flight is covered and how many false curves there are.
import sys; from lib import *; from marks import marks
from score import load,spots,R
def chain(p):
    H=np.load(W+f'out/H_{p}.npy'); G=[np.eye(3)]
    for i in range(1,len(H)): h=H[i] if np.isfinite(H[i]).all() else np.eye(3); g=h@G[-1]; G.append(g/g[2,2])
    return G
def ap(M,P): q=np.c_[P,np.ones(len(P))]@M.T; return q[:,:2]/q[:,2:]
def find(p,S,lim=.3,gate=7.,minn=6,mind=70):
    G=chain(p); n=nfr(p); out=[]; w=18
    for a0 in range(0,n,6):                                   # reference picture every 6 pictures, curves within +-w of it
        ref=a0; L=[]
        for i in range(max(0,ref-w),min(n,ref+w+1)):
            o=[q for q in S.get(i,[]) if q[2]>=lim]
            if o: xy=ap(G[ref]@np.linalg.inv(G[i]),np.array([q[:2] for q in o])); L+= [(i,*c,q[2]) for c,q in zip(xy,o)]
        if len(L)<minn: continue
        L=np.array(L); T=L[:,0]
        for g in (2,3,4):
            for j in np.where(np.abs(T-ref)<=3)[0]:
                for k in np.where(T==T[j]+g)[0]:
                    v=(L[k,1:3]-L[j,1:3])/g; sp=np.hypot(*v)
                    if not 5<=sp<=48: continue
                    c=np.zeros((3,2)); c[1]=v; c[2]=L[j,1:3]-v*T[j]; I=None
                    for it,(gt,span) in enumerate(((8,4),(8,7),(gate,11),(gate,18),(gate,18))):
                        P=np.c_[T**2,T,np.ones(len(T))]@c; e=np.hypot(*(L[:,1:3]-P).T); lo,hi=(T[j],T[k]) if I is None else (T[I].min(),T[I].max()); z=(e<gt)&(T>=lo-span)&(T<=hi+span); I=[]
                        for t in np.unique(T[z]): q=np.where(z&(T==t))[0]; I.append(q[np.argmin(e[q]-3*L[q,3])])
                        I=np.array(I)
                        if len(I)<3: break
                        # stop at the first hole of more than 5 pictures, going out from the seed
                        t=T[I]; m=np.searchsorted(t,T[j]); a=m=min(m,len(t)-1); b=m
                        while a>0 and t[a]-t[a-1]<=6: a-=1
                        while b<len(t)-1 and t[b+1]-t[b]<=6: b+=1
                        I=I[a:b+1]
                        if len(I)<3: break
                        d=2 if len(I)>=5 else 1; A=np.c_[T[I]**2,T[I],np.ones(len(I))][:,2-d:]; f=np.linalg.lstsq(A,L[I,1:3],rcond=None)[0]; c=np.zeros((3,2)); c[2-d:]=f
                    if I is None or len(I)<minn: continue
                    t=T[I]; miss=t.max()-t.min()+1-len(I); dist=np.hypot(*(L[I[-1],1:3]-L[I[0],1:3]))
                    if dist<mind or abs(c[0]).max()>1.6: continue
                    out.append(dict(s=float((L[I,3]-.15).sum()-.35*miss),a=int(t.min()),b=int(t.max()),c=c,ref=ref,n=len(I)))
    out.sort(key=lambda q:-q['s']); keep=[]
    for q in out:
        if all(q['a']>r['b'] or q['b']<r['a'] for r in keep): keep.append(q)
    return keep,G
def place(q,G,i): c=q['c']; P=np.array([[i*i,i,1.]])@c; return ap(G[i]@np.linalg.inv(G[q['ref']]),P)[0]
if __name__=='__main__':
    tag=sys.argv[1]; lim=float(sys.argv[2]) if len(sys.argv)>2 else .3; tot=[0,0,0,0]
    for p in PLAYS:
        J=load(tag,p)
        if J is None: continue
        S={k:spots(v) for k,v in J.items()}; K,G=find(p,S,lim); M=marks(p); air={k:v for k,v in M.items() if v[2]=='air' and v[0] is not None}; hit=0; first=min(M); last=max(M)
        for k,v in air.items(): hit+=any(q['a']-1<=k<=q['b']+1 and np.hypot(*(place(q,G,k)-v[:2]))<=R for q in K)
        raw=sum(any(np.hypot(a-v[0],b-v[1])<=R and s>=lim for a,b,s in S.get(k,[])) for k,v in air.items()); res=[]
        for q in sorted(K,key=lambda q:q['a']):
            on=[np.hypot(*(place(q,G,k)-air[k][:2]))<=R for k in air if q['a']<=k<=q['b']]; ok=len(on)>=3 and np.mean(on)>.6; res.append(('ball' if ok else 'false',tof(p,q['a']),tof(p,q['b']),round(q['s'],1)))
        print(p,f'marked in the air {len(air)}, spot there {raw}, curve there {hit}',res); tot[0]+=len(air); tot[1]+=raw; tot[2]+=hit; tot[3]+=sum(r[0]=='false' for r in res)
    print('all:',tot[0],'marked;',tot[1],'with a spot;',tot[2],'covered by a curve;',tot[3],'false curves')
