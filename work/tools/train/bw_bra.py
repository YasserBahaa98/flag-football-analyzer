"""ballwin.py tag model.onnx a...: the ball AI over prepared stretches, whole pictures as in the browser -> win/b_<tag>_<a>.json [{t,spots:[[x,y,s]]}]"""
import sys,json,os,time,cv2,numpy as np,onnxruntime as ort; O='/tmp/claude-0/s/484449096625/scratchpad/bra/win/'; cv2.setNumThreads(1)
tag,mod=sys.argv[1:3]; so=ort.SessionOptions(); so.intra_op_num_threads=int(os.environ.get('OMP_NUM_THREADS','1')); so.log_severity_level=3; net=ort.InferenceSession(mod,so,providers=['CPUExecutionProvider'])
def step(a,b):
    p=cv2.goodFeaturesToTrack(a,500,.005,9)
    if p is None or len(p)<12: return None
    q,s,_=cv2.calcOpticalFlowPyrLK(a,b,p,None,winSize=(21,21),maxLevel=4); r,s2,_=cv2.calcOpticalFlowPyrLK(b,a,q,None,winSize=(21,21),maxLevel=4); g=(s[:,0]==1)&(s2[:,0]==1)&(np.linalg.norm((p-r)[:,0],axis=1)<.7)
    if g.sum()<10: return None
    return cv2.findHomography(p[g],q[g],cv2.RANSAC,1.5)[0]
def warp(a,H): return a if H is None else cv2.warpPerspective(a,H,(1280,720),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def peaks(z,th=.04,n=20):
    d=cv2.dilate(z,np.ones((7,7))); ys,xs=np.where((z>=d)&(z>th)); k=np.argsort(-z[ys,xs])[:n]; o=[]
    for y,x in zip(ys[k],xs[k]):
        y0,y1,x0,x1=max(0,y-1),min(360,y+2),max(0,x-1),min(640,x+2); w=z[y0:y1,x0:x1]; s=w.sum(); yy,xx=np.mgrid[y0:y1,x0:x1]; o.append([round((float((xx*w).sum()/s)+.5)/640,5),round((float((yy*w).sum()/s)+.5)/360,5),round(float(z[y,x]),3)])
    return o
import subprocess
for a in sys.argv[3:]:
    f=O+f'b_{tag}_{a}.json'
    if os.path.exists(f): continue
    old=json.load(open(O+f'b_v0_{a}.json')); T=time.time(); a0=round(float(a)*25)/25; n=len(old); p=subprocess.run(['ffmpeg','-v','error','-threads','1','-ss',str(max(0,a0-1e-3)),'-i','/tmp/claude-0/s/484449096625/scratchpad/bra/bra.mp4','-frames:v',str(n),'-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True).stdout; im=np.frombuffer(p,np.uint8).reshape(-1,720,1280,3); assert len(im)==n
    g=[cv2.cvtColor(i,cv2.COLOR_BGR2GRAY) for i in im]; H=[None]+[step(g[i-1],g[i]) for i in range(1,n)]; R=[]
    for i in range(n):
        A=warp(im[i-1],H[i]) if i else im[i]; B=im[i]
        if i<n-1: B=im[i+1] if H[i+1] is None else warp(im[i+1],np.linalg.inv(H[i+1]))
        px=np.stack([cv2.cvtColor(q,cv2.COLOR_BGR2RGBA) for q in (A,im[i],B)]).reshape(3,-1).view(np.int32).reshape(3,720,1280); R.append(dict(t=old[i]['t'],spots=peaks(net.run(None,{'px':px})[0][0,0])))
    json.dump(R,open(f,'w')); print(tag,a,n,round(time.time()-T),'s',flush=True)
