"""evaldet.py [play..] : how many hand-marked people does each detector set-up miss? Reads truth/dev/*.json and out/det_*.json."""
import sys,json,glob,os; from common import *; from scipy.optimize import linear_sum_assignment as lsa
def boxes(L,thr): return nms([q for q in L if q[4]>=thr])
def match(P,B):
    """P: {id:(x,y)} feet, B: boxes. One box per person. Returns {id:(box index or -1, off)}"""
    if not P: return {}
    ids=list(P); C=np.full((len(ids),max(1,len(B))),9.)
    for i,n in enumerate(ids):
        x,y=P[n]
        for j,b in enumerate(B):
            w,h=b[2]-b[0],b[3]-b[1]; dx=max(0,b[0]-x,x-b[2])/h; dy=abs(b[3]-y)/h; mid=abs((b[0]+b[2])/2-x)/h
            if dx<.06 and dy<.22: C[i,j]=dy+mid*.7
    r,c=lsa(C); R={n:(-1,9) for n in ids}
    for i,j in zip(r,c):
        if C[i,j]<5: R[ids[i]]=(j,C[i,j])
    return R
if __name__=='__main__':
    plays=sys.argv[1:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(ACC+'truth/dev/*.json'))]; rows=[]
    for f in sorted(glob.glob(HERE+'out/det_*.json')):
        J=json.load(open(f)); name=os.path.basename(f)[4:-5]
        for thr in (.1,.2,.3,.42):
            n={}; miss={}; off=[]
            for p in plays:
                if p not in J: continue
                T=json.load(open(f'{ACC}truth/dev/{p}.json'))
                for m in T['moments']:
                    k=str(kof(p,m['t'])); 
                    if k not in J[p]: continue
                    P={i:(q['x'],q['y']) for i,q in m['people'].items() if q.get('x') is not None and q['how']!='out' and q['y']<712 and i[0] in 'OD'}; B=boxes(J[p][k],thr); R=match(P,B)
                    for i,(j,o) in R.items():
                        h=m['people'][i]['how']; n[h]=n.get(h,0)+1
                        if j<0: miss[h]=miss.get(h,0)+1
                        elif h=='seen': off.append(((B[j][2]+B[j][0])/2-P[i][0],B[j][3]-P[i][1]))
            if n: a=np.array(off or [(0,0)]); rows.append((name,thr,{h:f"{miss.get(h,0)}/{n[h]}" for h in sorted(n)},'feet off px median',round(float(np.median(np.hypot(*a.T))),1),'90%',round(float(np.percentile(np.hypot(*a.T),90)),1)))
    for r in rows: print(*r)
