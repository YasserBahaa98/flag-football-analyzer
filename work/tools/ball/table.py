# table.py tags..: found (recall) and right (precision) per state and per play at three limits, all on the SAME marked pictures; the last tag is RF-DETR and is also joined with each other tag (a spot counts when either one gives it)
import sys; from lib import *; from marks import marks; from score import load,spots,R
LIM={'rf':(.3,.2,.1)}; NET=(.6,.5,.4)
def merge(a,b): return a+[q for q in b if all(np.hypot(q[0]-r[0],q[1]-r[1])>=10 for r in a)]
def run(name,f,P):
    for l in range(3):
        c={}; T=[0,0,0]   # hits, spots that are not the ball, pictures
        for p,k,(x,y,st,by) in P:
            g=f(p,k,l); hit=x is not None and any(np.hypot(q[0]-x,q[1]-y)<=R for q in g); T[0]+=hit; T[1]+=len(g)-hit; T[2]+=1
            if x is not None:
                for key in (st,p): c.setdefault(key,[]).append(hit)
        print(f'{name:12s} {("strict","middle","loose")[l]:6s} '+' '.join(f'{k} {100*np.mean(c[k]):3.0f}%/{len(c[k])}' for k in ('held','air','ground') if k in c)+f' | right {100*T[0]/max(1,T[0]+T[1]):3.0f}% false/pic {T[1]/T[2]:.2f} | '+' '.join(f'{p} {100*np.mean(c[p]):.0f}%' for p in PLAYS if p in c))
if __name__!="__main__": sys.argv=["","v0","six3"]
tags=sys.argv[1:]; rf=tags[-1]; J={t:{p:load(t,p) for p in PLAYS} for t in tags}; P=[(p,k,m) for p in PLAYS for k,m in marks(p).items() if all(J[t][p] and k in J[t][p] for t in tags)]; C={(t,p,k):spots(J[t][p][k]) for t in tags for p,k,_ in P}
print(len(P),'pictures in all; found/how many are visible'); lim=lambda t,l: LIM['rf'][l] if t==rf else NET[l]; get=lambda t: (lambda p,k,l: [q for q in C[t,p,k] if q[2]>=lim(t,l)])
for t in tags: run(t,get(t),P)
for t in tags[:-1]: run(t+'+'+rf,lambda p,k,l: merge(get(t)(p,k,l),get(rf)(p,k,l)),P)
