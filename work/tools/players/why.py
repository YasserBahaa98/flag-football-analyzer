"""why.py play runs/x.out.json dense.json : for every marked player that the app's finished lines miss: was there a box? did a raw path run through that spot? is the moment outside the finished play?"""
import sys,json; from common import *; import evaldet, evaltrack
play,f,d=sys.argv[1:4]; G=json.load(open(f'{ACC}truth/dev/{play}.json')); J=json.load(open(f)); J=J; D=json.load(open(d)); D=D.get(play,D); JH=json.load(open(HERE+'out/det_small_halves.json'))
T=evaltrack.load(play,f,'app'); R=evaltrack.load(play,f,'paths'); t0=min(q[0] for L in T.values() for q in L); t1=max(q[0] for L in T.values() for q in L); C={}; det=[]
def at(L,t):
    n=sorted(L,key=lambda q:abs(q[0]-t))[0]; return n[1:3] if abs(n[0]-t)<.09 else None
print(play,'finished lines run',t0,'to',t1,'; marks from',G['moments'][0]['t'],'to',G['moments'][-1]['t'],'; lines:',{i:(round(L[0][0],1),round(L[-1][0],1),len(L)) for i,L in T.items()})
for m in G['moments']:
    k=kof(play,m['t']); B=evaldet.boxes(D.get(str(k)) or D.get(str(k+1)) or [],.2)
    P={i:q for i,q in m['people'].items() if i[0] in 'OD' and q.get('x') is not None and q['how']!='out'}
    for i,q in P.items():
        h=evaltrack.tall(JH,play,m['t'],(q['x'],q['y'])); near=lambda S:[j for j,L in S.items() if (z:=at(L,m['t'])) and max(abs(z[0]-q['x']),abs(z[1]-q['y']))<.3*h]
        if near(T): w='on a line'
        elif not t0-.05<=m['t']<=t1+.05: w='outside the finished time'
        elif near(R): w='raw path there, not used'
        elif evaldet.match({i:(q['x'],q['y'])},B)[i][0]>=0: w='box there, no path'
        else: w='no box'
        C[w]=C.get(w,0)+1
        if w not in('on a line','outside the finished time'): det.append(f"{m['t']}{i}:{'raw' if w[0]=='r' else 'box' if w[0]=='b' else 'none'}{near(R) if w[0]=='r' else ''}")
print(C); print(' '.join(det))
