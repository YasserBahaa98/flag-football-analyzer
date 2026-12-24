# infer.py weights tag every plays..: BallNet over the pictures of a play -> out/<tag>_<play>.json {k:{ball:[[x,y,0,0,score]..]}}
import sys,time,torch,json; from lib import *; from net import *
torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS','1'))); cv2.setNumThreads(1); TOP=112
def warp(a,H): return cv2.warpPerspective(a,H,(a.shape[1],a.shape[0]),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def peaks(z,th=.04,n=14):
    d=cv2.dilate(z,np.ones((7,7))); ys,xs=np.where((z>=d)&(z>th)); o=[]
    for y,x in zip(ys,xs):
        y0,y1,x0,x1=max(0,y-1),min(z.shape[0],y+2),max(0,x-1),min(z.shape[1],x+2); w=z[y0:y1,x0:x1]; s=w.sum(); yy,xx=np.mgrid[y0:y1,x0:x1]; o.append([round(float((xx*w).sum()/s)*2+.5,1),round(float((yy*w).sum()/s)*2+.5+TOP,1),0,0,round(float(z[y,x]),3)])
    return sorted(o,key=lambda q:-q[4])[:n]
def triple(p,i,H,A=None):
    c=img(p,i); a=img(p,i-1) if i else c; b=img(p,i+1) if i<nfr(p)-1 else c; Ha=H[i] if i and np.isfinite(H[i]).all() else np.eye(3)
    Hb=np.eye(3)
    if i<len(H)-1 and np.isfinite(H[i+1]).all():
        try: Hb=np.linalg.inv(H[i+1])
        except Exception: pass
    return [warp(a,Ha),c,warp(b,Hb)]
def tens(F): return torch.from_numpy(np.concatenate([f[TOP:,:,::-1] for f in F],2).transpose(2,0,1)[None].copy()).float()/255
if __name__=='__main__':
    m=BallNet(); m.load_state_dict(torch.load(W+sys.argv[1],weights_only=True)); m.eval(); tag,ev=sys.argv[2],int(sys.argv[3])
    for p in sys.argv[4:]:
        H=np.load(W+f'out/H_{p}.npy'); R={}; t0=time.time()
        for i in range(0,nfr(p),ev):
            with torch.no_grad(): z=torch.sigmoid(m(tens(triple(p,i,H))))[0,0].numpy()
            R[i]=dict(ball=peaks(z))
        json.dump(R,open(W+f'out/{tag}_{p}.json','w')); print(tag,p,len(R),round(time.time()-t0,1),flush=True)
