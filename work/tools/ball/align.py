# align.py plays..: how each picture maps onto the one before (homography, background only) -> out/H_<play>.npy  H[i] maps pixels of picture i-1 to i
import sys; from lib import *
cv2.setNumThreads(1)
def mask(shape,people):
    m=np.full(shape[:2],255,np.uint8); m[:115]=0; m[600:700,0:150]=0
    for x,y,w,h,s in people: m[max(0,int(y-4)):int(y+h+4),max(0,int(x-4)):int(x+w+4)]=0
    return m
def step(a,b,m):
    p=cv2.goodFeaturesToTrack(a,600,.005,9,mask=m)
    if p is None or len(p)<12: return None,0
    q,s,_=cv2.calcOpticalFlowPyrLK(a,b,p,None,winSize=(21,21),maxLevel=4); r,s2,_=cv2.calcOpticalFlowPyrLK(b,a,q,None,winSize=(21,21),maxLevel=4); g=(s[:,0]==1)&(s2[:,0]==1)&(np.linalg.norm((p-r)[:,0],axis=1)<.7)
    if g.sum()<10: return None,0
    H,i=cv2.findHomography(p[g],q[g],cv2.RANSAC,1.5); return H,float(i.mean()) if i is not None else 0
if __name__=='__main__':
    for p in sys.argv[1:]:
        g=[cv2.cvtColor(img(p,i),cv2.COLOR_BGR2GRAY) for i in range(nfr(p))]; H=[np.eye(3)]; ok=[1.]; f=W+f'out/six_{p}.json'; J=json.load(open(f)) if os.path.exists(f) else {}
        for i in range(1,len(g)):
            h,s=step(g[i-1],g[i],mask(g[0].shape,J.get(str(i-1),{}).get('people',[]))); H.append(np.full((3,3),np.nan) if h is None else h); ok.append(s)
        np.save(W+f'out/H_{p}.npy',np.array(H)); np.save(W+f'out/Hok_{p}.npy',np.array(ok)); print(p,len(H),'min share',min(ok),np.round(np.percentile(ok,[1,5,50]),2),flush=True)
