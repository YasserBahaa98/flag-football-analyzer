"""evaltrack.py play file [app|paths|masks|links] : compares followed people with the hand marks. IDF1 = how much of every real person's time is covered by one and the same line (and nobody else)."""
import sys,json; from common import *; from scipy.optimize import linear_sum_assignment as lsa
def load(play,f,kind):
    J=json.load(open(f)); T={}
    if kind=='app':
        for i,t in enumerate((J['made'] or {}).get('tracks',[])) if J.get('made') else []: T[i]=[(p['t'],p['x']*1280,p['y']*720,None,p['by']) for p in t['points']]
    elif kind=='paths':
        for i,p in enumerate(J['paths']): T[i]=[(q[0],q[1],q[2],q[3],'ai' if q[4] else 'guess') for q in p['pts']]
    else:
        for k,r in J.items():
            for i,b in r.items(): T.setdefault(i,[]).append((PLAYS[play][0]+int(k)*.04,(b[0]+b[2])/2,b[3],b[3]-b[1],'ai'))
    return T
def score(play,T,span=None,truth=None,tol=.3,verbose=True):
    G=truth or json.load(open(f'{ACC}truth/dev/{play}.json')); H={}   # usual height of people near that place, for the tolerance
    J=json.load(open(HERE+'out/det_small_halves.json')).get(play,{}) if span is None or True else {}
    moments=[m for m in G['moments'] if span is None or span[0]-1e-6<=m['t']<=span[1]+1e-6]; hits=[]; n_gt=0; n_tr=0; seq={}
    for m in moments:
        P={i:(q['x'],q['y'],q['how']) for i,q in m['people'].items() if q.get('x') is not None and q['how']!='out' and i[0] in 'OD'}; A={}
        for i,L in T.items():
            near=sorted(L,key=lambda q:abs(q[0]-m['t']))[:2]
            if near and abs(near[0][0]-m['t'])<.05:
                if len(near)>1 and near[1][0]!=near[0][0] and abs(near[1][0]-m['t'])<.13: a,b=near; u=(m['t']-a[0])/(b[0]-a[0]); A[i]=(a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u)
                else: A[i]=near[0][1:3]
        n_gt+=len(P); n_tr+=len(A); ids=list(P); tr=list(A)
        if not ids or not tr: continue
        h={i:tall(J,play,m['t'],P[i]) for i in ids}; C=np.array([[min(9,max(abs(A[j][0]-P[i][0]),abs(A[j][1]-P[i][1]))/h[i]/tol) for j in tr] for i in ids]); r,c=lsa(np.where(C<=1,C,50))
        for a,b in zip(r,c):
            if C[a,b]<=1: hits.append((ids[a],tr[b],m['t'],C[a,b]*tol*h[ids[a]])); seq.setdefault(ids[a],[]).append((m['t'],tr[b]))
    ids=sorted({h[0] for h in hits}); tr=sorted({h[1] for h in hits},key=str); M=np.zeros((len(ids),len(tr)))
    for i,j,_,_ in hits: M[ids.index(i),tr.index(j)]+=1
    r,c=lsa(-M) if len(ids) else ([],[]); tp=sum(M[a,b] for a,b in zip(r,c)); sw=sum(sum(1 for a,b in zip(s,s[1:]) if a[1]!=b[1]) for s in seq.values())
    res=dict(marked=n_gt,found=len(hits),found_pct=round(100*len(hits)/max(1,n_gt),1),switches=sw,IDF1=round(200*tp/max(1,n_gt+n_tr),1),right_line_pct=round(100*tp/max(1,n_gt),1),pure_pct=round(100*M.max(0).sum()/max(1,n_gt),1) if len(ids) else 0,off_px=round(float(np.median([h[3] for h in hits])),1) if hits else None)
    if verbose:
        for i in ids:
            s=seq[i]; print('  ',i,' '.join(f'{t:.1f}:{j}' for n,(t,j) in enumerate(s) if n==0 or s[n-1][1]!=j),'seen',len(s))
    return res
def tall(J,play,t,p):
    """height of the detector box that fits this foot, else a guess from the row in the picture"""
    L=J.get(str(kof(play,t)),[]); best=None
    for b in L:
        h=b[3]-b[1]
        if b[4]>.3 and b[0]-3<=p[0]<=b[2]+3 and abs(b[3]-p[1])<.25*h and (best is None or b[4]>best[1]): best=(h,b[4])
    return best[0] if best else 75
if __name__=='__main__':
    play,f,kind=sys.argv[1:4]; print(play,f.split('/')[-1],kind,score(play,load(play,f,kind),[float(v) for v in sys.argv[4].split('-')] if len(sys.argv)>4 else None))
