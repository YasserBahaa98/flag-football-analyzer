# false spots per picture and share of right spots, per play and per state the ball was in, at the middle limit
from table import *
print('---- share right % (false per picture), strict / middle / loose')
G={'v0':get('v0'),'six3':get('six3'),'both':lambda p,k,l: merge(get('v0')(p,k,l),get('six3')(p,k,l))}
for n,f in G.items():
    c={}
    for p,k,(x,y,st,by) in P:
        for l in range(3):
            g=f(p,k,l); hit=x is not None and any(np.hypot(q[0]-x,q[1]-y)<=R for q in g)
            for key in (p,'when '+(st if x is not None else 'unseen')): c.setdefault((key,l),[]).append((hit,len(g)-hit))
    print(n,'; '.join(key+' '+' / '.join(f'{100*sum(a for a,_ in c[key,l])/max(1,sum(a+b for a,b in c[key,l])):.0f}% ({np.mean([b for _,b in c[key,l]]):.1f})' for l in range(3)) for key in list(PLAYS)+['when held','when air','when ground','when unseen'] if (key,0) in c))
