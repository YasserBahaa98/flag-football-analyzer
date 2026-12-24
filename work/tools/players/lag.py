"""lag.py : where does the app's line lie against the hand mark, next to the lifted box bottom of the same picture? sideways / depth, and along the way of running (minus = behind). Shares of body height."""
import json; from common import *; import evaldet,evaltrack
SP={'d1':[27.5,32.6],'d2':[108.5,117.],'d3':[193.5,201.9]}; rows=[]
for p in SP:
    J=json.load(open(f'runs/halves_{p}.json')); T=evaltrack.load(p,f'runs/halves_{p}.out.json','paths'); DJ=json.load(open('out/det_small_halves.json'))
    for m in json.load(open(f'{ACC}truth/dev/{p}.json'))['moments']:
        if not SP[p][0]-.01<=m['t']<=SP[p][1]+.01: continue
        P={i:(q['x'],q['y']) for i,q in m['people'].items() if q.get('x') is not None and q['how']=='seen' and i[0] in 'OD'}
        n=min(range(len(J['t'])),key=lambda i:abs(J['t'][i]-m['t']))
        if abs(J['t'][n]-m['t'])>.005: continue        # only marks that fall exactly on a followed picture
        B=[[q['x']*1280,q['y']*720,(q['x']+q['w'])*1280,(q['y']+q['h'])*720,q['score']] for q in J['people'][n]]
        for i,(j,_) in evaldet.match(P,B).items():
            if j<0: continue
            b=B[j]; h=b[3]-b[1]; x,y=(b[0]+b[2])/2,b[3]-.06*h; near=None
            for L in T.values():
                a=[q for q in L if abs(q[0]-m['t'])<.005]
                if a and a[0][4]=='ai' and np.hypot(a[0][1]-x,a[0][2]-y)<.35*h and (near is None or np.hypot(a[0][1]-x,a[0][2]-y)<near[0]):
                    k=[q for q in L if abs(q[0]-m['t'])<.3]; near=(np.hypot(a[0][1]-x,a[0][2]-y),a[0],k)
            if near: rows.append((p,h,P[i][0],P[i][1],x,y,near[1][1],near[1][2]))
A=np.array([r[1:] for r in rows],float); h=A[:,0]; print('people',len(A))
for n,x,y in (('lifted box of this picture',A[:,3],A[:,4]),("app's line",A[:,5],A[:,6])):
    dx,dy=(x-A[:,1]),(y-A[:,2]); print(f'{n:28} distance median {np.median(np.hypot(dx,dy)):.1f} px 90% {np.percentile(np.hypot(dx,dy),90):.1f} | usual shift sideways {np.median(dx/h):+.3f} depth {np.median(dy/h):+.3f} of height | median size sideways {np.median(abs(dx)):.1f} depth {np.median(abs(dy)):.1f} px')
