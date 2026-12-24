import json,math,collections; from lib import *; from score import load,spots
R0=dict(d1=27.5,d2=107.5,d3=193.5,d4=313.0,d5=477.0,s1=236.5)
for p in PLAYS:
    d=json.load(open(W+f'../mark/ball_{p}.json')); J=load('v0',p); a=[int(round((float(t)-R0[p])*25)) for t in d]; b=[math.ceil((float(t)-PLAYS[p][0])*25-.01) for t in d]; print(p,'marker index minus mine',dict(collections.Counter(np.array(a)-np.array(b))),end=' ')
    if J:
        for s in (-1,0,1):
            e=[min([np.hypot(q[0]-v['x'],q[1]-v['y']) for q in spots(J[k+s])]+[99]) for k,v in zip(b,d.values()) if v['x'] is not None and v['state']=='air' and k+s in J]; print('shift',s,np.round(np.median([q for q in e if q<30] or [0]),1),sum(q<12 for q in e),'/',len(e),end='; ')
    print()
