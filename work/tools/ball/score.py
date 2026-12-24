# score.py tags..: how often the ball is found and how many false spots, on the hand-marked pictures; found = a spot within R pixels of the mark
import sys,collections; from lib import *; from marks import marks
R=12
def logo(x,y): return x<140 and 575<y<690   # the football drawn into the bottom left corner of this video never moves; the app would drop it as fixed to the picture
def load(tag,p):
    f=W+f'out/{tag}_{p}.json'; return {int(k):v for k,v in json.load(open(f)).items()} if os.path.exists(f) else None
def spots(v):
    o=[]
    for x,y,w,h,s in sorted(v['ball'],key=lambda q:-q[4]):
        cx,cy=x+w/2,y+h/2
        if cy<118 or logo(cx,cy) or max(w,h)>70 or any(np.hypot(cx-a,cy-b)<10 for a,b,_ in o): continue
        o.append((cx,cy,s))
    return o
def main(tags):
    for tag in tags:
        X=[]; 
        for p in PLAYS:
            J=load(tag,p); M=marks(p)
            if J is None: continue
            for k,(x,y,st,by) in M.items():
                if k not in J: continue
                o=spots(J[k]); X.append((p,k,st if x is not None else 'unseen',x,y,o))
        if not X: continue
        print(f'== {tag}: {len(X)} marked pictures, plays',sorted({q[0] for q in X})); vis=[q for q in X if q[3] is not None]
        for th in (.05,.1,.2,.3,.4,.5,.6):
            r=collections.defaultdict(list); fp=[]
            for p,k,st,x,y,o in X:
                g=[q for q in o if q[2]>=th]; hit=[q for q in g if x is not None and np.hypot(q[0]-x,q[1]-y)<=R]
                if x is not None: r[st].append(bool(hit))
                fp.append(len(g)-min(1,len(hit)))
            print(f'  score>={th:.2f}  '+'  '.join(f'{s}: {np.mean(r[s])*100:3.0f}% of {len(r[s])}' for s in ('ground','held','air') if r[s])+f'  false per picture {np.mean(fp):.2f}')
        t=collections.defaultdict(list)
        for p,k,st,x,y,o in vis: t[st].append(bool(o) and np.hypot(o[0][0]-x,o[0][1]-y)<=R)
        print('  best spot is the ball: '+'  '.join(f'{s} {np.mean(t[s])*100:.0f}%' for s in t)); q=collections.defaultdict(list)
        for p,k,st,x,y,o in vis: q[p].append(any(np.hypot(a-x,b-y)<=R and s>=.3 for a,b,s in o))
        print('  found at 0.3 by play:',{p:f'{np.mean(v)*100:.0f}% of {len(v)}' for p,v in q.items()})
if __name__=='__main__': main(sys.argv[1:])
