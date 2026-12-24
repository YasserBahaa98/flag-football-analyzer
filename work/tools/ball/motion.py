# motion.py plays..: small things that are in this picture but not at the same (camera-corrected) spot 2 pictures earlier or later -> out/mot_<play>.json
import sys,time; from lib import *
cv2.setNumThreads(1)
def warp(a,H): return cv2.warpPerspective(a,H,(a.shape[1],a.shape[0]),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def diffs(F,H,i,k=1):
    # F: list of float32 blurred pictures; H[i]: i-1 -> i
    A=np.eye(3); B=np.eye(3)
    for j in range(k): A=A@H[i-j]
    for j in range(k): B=B@H[i+j+1] if False else H[i+j+1]@B
    try: Bi=np.linalg.inv(B)
    except Exception: return None
    if not (np.isfinite(A).all() and np.isfinite(Bi).all()): return None
    da=np.abs(F[i]-warp(F[i-k],A)); db=np.abs(F[i]-warp(F[i+k],Bi)); return np.minimum(da,db).max(2)
def cands(d,th=16,amin=6,amax=700):
    m=(d>th).astype(np.uint8); m[:112]=0; n,l,st,c=cv2.connectedComponentsWithStats(m,connectivity=8); o=[]
    for q in range(1,n):
        x,y,w,h,a=st[q]
        if amin<=a<=amax and w<60 and h<60: o.append([round(float(c[q][0]),1),round(float(c[q][1]),1),int(w),int(h),int(a),round(float(d[l==q].mean()) if a<80 else float(d[y:y+h,x:x+w][l[y:y+h,x:x+w]==q].mean()),1)])
    return o
if __name__=='__main__':
    for p in sys.argv[1:]:
        t0=time.time(); H=np.load(W+f'out/H_{p}.npy'); F=[cv2.GaussianBlur(img(p,i),(0,0),1.0).astype(np.float32) for i in range(nfr(p))]; R={}
        for i in range(2,len(F)-2):
            d=diffs(F,H,i,2)
            if d is not None: R[i]=cands(d)
        json.dump(R,open(W+f'out/mot_{p}.json','w')); print(p,len(R),np.mean([len(v) for v in R.values()]),round(time.time()-t0,1),flush=True)
