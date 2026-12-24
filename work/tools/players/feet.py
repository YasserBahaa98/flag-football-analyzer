"""feet.py [plays] : how far from the hand-marked spot between the feet are (a) the bottom middle of the box, (b) the ankles found by ViTPose+ small on a crop, (c) by the RF-DETR keypoint model on two halves? In picture pixels and in yards-like units (share of body height; 1 body = about 1.9 yd)."""
import sys,json,time,glob; import onnxruntime as ort; from common import *; import evaldet
M,D=np.array([.485,.456,.406],np.float32),np.array([.229,.224,.225],np.float32)
def ses(f):
    so=ort.SessionOptions(); so.log_severity_level=3; so.intra_op_num_threads=2; return ort.InferenceSession(f,so,providers=['CPUExecutionProvider'])
def vit(net,im,B):
    X=[];Ms=[]
    for b in B:
        cx,cy=(b[0]+b[2])/2,(b[1]+b[3])/2; h=(b[3]-b[1])*1.25; w=(b[2]-b[0])*1.25; h=max(h,w*256/192); w=h*192/256; A=np.float32([[192/w,0,96-cx*192/w],[0,256/h,128-cy*256/h]]); c=cv2.warpAffine(im,A,(192,256),flags=cv2.INTER_CUBIC)[...,::-1].astype(np.float32)/255; X.append(((c-M)/D).transpose(2,0,1)); Ms.append((cx,cy,w,h))
    H=net.run(None,{'pixel_values':np.stack(X).astype(np.float32)})[0]; O=[]
    for m,(cx,cy,w,h) in zip(H,Ms):
        K=[]
        for q in m:
            j,i=np.unravel_index(q.argmax(),q.shape); s=float(q[j,i]); dx=dy=0.
            if 0<i<47 and 0<j<63: dx=.25*np.sign(q[j,i+1]-q[j,i-1]); dy=.25*np.sign(q[j+1,i]-q[j-1,i])
            K.append((cx-w/2+(i+dx+.5)/48*w,cy-h/2+(j+dy+.5)/64*h,s))
        O.append(K)
    return O
if __name__=='__main__':
    plays=sys.argv[1:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(ACC+'truth/dev/*.json'))]; net=ses(HERE+'models/vitpose_s/model.onnx'); DJ=json.load(open(HERE+'out/det_small_halves.json')); rows=[]; T=[]
    for p in plays:
        for m in json.load(open(f'{ACC}truth/dev/{p}.json'))['moments']:
            k=kof(p,m['t']); P={i:(q['x'],q['y']) for i,q in m['people'].items() if q.get('x') is not None and q['how'] in('seen','part')}; B=evaldet.boxes(DJ[p].get(str(k),[]),.2); R=[(i,B[j]) for i,(j,_) in evaldet.match(P,B).items() if j>=0]
            if not R: continue
            t=time.time(); K=vit(net,pic(p,k),[b for _,b in R]); T.append((time.time()-t)/len(R))
            for (i,b),q in zip(R,K):
                h=b[3]-b[1]; a,c=q[15],q[16]; rows.append((p,m['t'],i,m['people'][i]['how'],h,*P[i],(b[0]+b[2])/2,b[3],a[0],a[1],a[2],c[0],c[1],c[2]))
    json.dump(rows,open(HERE+'out/feet.json','w')); print('people',len(rows),'ViTPose+ small ms per person',round(1000*np.median(T)))
    for how in ('seen','part'):
        A=np.array([r[4:] for r in rows if r[3]==how],float)
        if len(A)<3: continue
        h,gx,gy=A[:,0],A[:,1],A[:,2]; ank=(A[:,5]+A[:,8])/2; 
        for name,x,y in (('box bottom middle',A[:,3],A[:,4]),('ankles, middle',ank,(A[:,6]+A[:,9])/2),('ankles, middle, lower one',ank,np.maximum(A[:,6],A[:,9])),('ankle x, box bottom y',ank,A[:,4]),('x between',(ank+A[:,3])/2,A[:,4])):
            ox,oy=np.median((x-gx)/h),np.median((y-gy)/h); e=np.hypot(x-gx-ox*h,y-gy-oy*h); r=np.hypot(x-gx,y-gy); print(f'{how:5} n={len(A)} {name:28} as is: median {np.median(r):.1f} px, 90% {np.percentile(r,90):.1f} | usual shift {ox:+.3f},{oy:+.3f} of height taken off: {np.median(e):.1f}, {np.percentile(e,90):.1f} px | share of height sideways {np.median(abs(x-gx-ox*h)/h):.3f} depth {np.median(abs(y-gy-oy*h)/h):.3f}')
