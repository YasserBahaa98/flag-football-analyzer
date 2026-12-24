# crops (3 pictures each, camera-corrected, shrunk at random) from the triplets -> web/clips.npy + web/clips_src.json
import json,sys; from lib import *
cv2.setNumThreads(1); r=np.random.RandomState(3); T=W+'web/trip/'; L=sum([json.load(open(T+f)) for f in sorted(os.listdir(T)) if f.endswith('.json')],[]); per=int(sys.argv[1]); S=176; C=np.lib.format.open_memmap(W+'web/clips.npy','w+',np.uint8,(len(L)*per,3,S,S,3)); src=[]; n=0
for q in L:
    I=[cv2.imread(T+f"{q['n']}_{j}.jpg") for j in range(3)]
    if any(i is None for i in I): continue
    g=[cv2.resize(cv2.cvtColor(i,cv2.COLOR_BGR2GRAY),(480,270),interpolation=cv2.INTER_AREA).astype(np.float32) for i in I]; s=np.diag([.25,.25,1]); si=np.diag([4.,4.,1]); H0,H2=np.array(q['H0']),np.array(q['H2']); d=np.abs(g[1]-cv2.warpPerspective(g[0],s@H0@si,(480,270))); d[:60]*=.3; d[215:,80:400]=0; d=cv2.boxFilter(np.minimum(d,60),-1,(41,41))[20:250,20:460]; p=(d.clip(0)+.3).ravel()**1.5; p/=p.sum()
    for _ in range(per):
        k=float(np.exp(r.uniform(np.log(.3),np.log(.95)))); j=r.choice(len(p),p=p); cy,cx=(j//440+20)*4,(j%440+20)*4; h=S/2/k; cx=min(max(cx+r.uniform(-.5,.5)*h,h),1920-h) if 2*h<1920 else 960; cy=min(max(cy+r.uniform(-.5,.5)*h,h),1080-h) if 2*h<1080 else 540; A=np.array([[k,0,S/2-k*cx],[0,k,S/2-k*cy],[0,0,1]]); b=.45/k if k<.8 else 0
        K=np.diag([k,k,1.]); Ki=np.diag([1/k,1/k,1.])
        for t,H in ((0,H0),(1,np.eye(3)),(2,H2)):
            v=cv2.resize(I[t],None,fx=k,fy=k,interpolation=cv2.INTER_AREA); C[n,t]=cv2.warpPerspective(v,A@H@Ki,(S,S),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        src.append(dict(n=q['n'],k=k,cx=cx,cy=cy)); n+=1
C.flush(); json.dump(src,open(W+'web/clips_src.json','w')); print(n)
