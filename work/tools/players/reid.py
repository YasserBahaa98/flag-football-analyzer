"""reid.py tracks.json play [step_k] : how well do look-features tell people of the SAME team apart?
tracks: {k:{id:[x0,y0,x1,y1,..]}} (from masks.py) or 'truth' to use hand marks joined to detector boxes.
Prints, per kind of feature and time gap: how often the right team mate (of ~5) looks most alike (chance about 20 %), for single pictures and for groups of 5 pictures averaged."""
import sys,json,time,itertools; import numpy as np,cv2,torch,onnxruntime as ort; from common import *
torch.set_num_threads(2)
M,D=np.array([.485,.456,.406],np.float32),np.array([.229,.224,.225],np.float32)
def crop(im,b,w,h,pad=.06):
    x0,y0,x1,y1=b[:4]; p=pad*(y1-y0); cx=(x0+x1)/2; hh=(y1-y0)+2*p; ww=max(x1-x0+2*p,hh*w/h*.8); X0,X1,Y0,Y1=[int(round(v)) for v in (cx-ww/2,cx+ww/2,y0-p,y1+p)]
    q=cv2.copyMakeBorder(im,max(0,-Y0),max(0,Y1-720),max(0,-X0),max(0,X1-1280),cv2.BORDER_REPLICATE); X0+=max(0,-X0);Y0+=max(0,-Y0); c=q[Y0:Y0+int(round(hh)),X0:X0+int(round(ww))]
    return cv2.resize(c,(w,h),interpolation=cv2.INTER_CUBIC)[...,::-1]
norm=lambda F:F/np.linalg.norm(F,axis=1,keepdims=True)
def hist(im,b):
    """today's kind of measure, a bit richer: average colour of 6 bands (head, chest, belly, shorts, thighs, feet)"""
    c=crop(im,b,32,64,0).astype(np.float32); f=[]
    for a,z in ((0,.15),(.18,.32),(.32,.46),(.46,.62),(.62,.84),(.86,1)): f+=list(np.median(c[int(a*64):max(int(a*64)+1,int(z*64)),9:23].reshape(-1,3),0)/255)
    return np.array(f)
class Dino:
    def __init__(s,w=112,h=224):
        from transformers import AutoModel; s.n=AutoModel.from_pretrained(HERE+'models/dinov2s').eval(); s.w,s.h=w,h
    def __call__(s,im,B):
        x=np.stack([((crop(im,b,s.w,s.h).astype(np.float32)/255-M)/D).transpose(2,0,1) for b in B])
        with torch.inference_mode(): o=s.n(torch.from_numpy(x)).last_hidden_state.numpy()
        t=o[:,1:].reshape(len(B),s.h//14,s.w//14,-1); mid=t[:,:,1:-1]; n=mid.shape[1]
        parts=[mid[:,int(a*n):int(z*n)].mean((1,2)) for a,z in ((0,.25),(.2,.5),(.45,.7),(.7,1))]
        return norm(np.concatenate([norm(p) for p in parts],1))
class Osnet:
    def __init__(s): s.n=ort.InferenceSession(HERE+'models/osnet/osnet_ain.onnx',providers=['CPUExecutionProvider']); s.i=s.n.get_inputs()[0].name
    def __call__(s,im,B):
        x=np.stack([((crop(im,b,128,256).astype(np.float32)/255-M)/D).transpose(2,0,1) for b in B]); return norm(np.concatenate([s.n.run(None,{s.i:x[j:j+1]})[0] for j in range(len(x))]))
def load(src,play):
    if src!='truth': return {int(k):v for k,v in json.load(open(src)).items()}
    import evaldet; T=json.load(open(f'{ACC}truth/dev/{play}.json')); J=json.load(open(HERE+'out/det_large_halves.json'))[play]; R={}
    for m in T['moments']:
        k=kof(play,m['t']); P={i:(q['x'],q['y']) for i,q in m['people'].items() if q.get('x') is not None and q['how']=='seen' and i[0] in 'OD'}; B=evaldet.boxes(J.get(str(k),[]),.2); R[k]={i:B[j] for i,(j,o) in evaldet.match(P,B).items() if j>=0}
    return R
def clear(r,i):
    b=r[i]; return all(iou(b,q)<.05 for j,q in r.items() if j!=i) and (b[3]-b[1])>25
def report(F,name):
    """F: {id:[(k,vec)]}"""
    out=[]
    for lo,hi in ((.3,.7),(.8,1.4),(1.6,2.6),(3,5),(5,9)):
        for n,lab in ((1,'one'),(5,'five')):
            ok=tot=0; same=[];diff=[]
            for i in F:
                mates=[j for j in F if j[0]==i[0]]
                for a in range(0,len(F[i])-n+1,max(1,n//2)):
                    q=np.mean([v for _,v in F[i][a:a+n]],0); ka=F[i][a+n-1][0]; s={}
                    for j in mates:
                        c=[v for k,v in F[j] if lo<=(k-ka)*.04<=hi][:n]
                        if c: s[j]=float(q@np.mean(c,0)/np.linalg.norm(q)/np.linalg.norm(np.mean(c,0)))
                    if i in s and len(s)>=3: tot+=1; ok+=max(s,key=s.get)==i; same.append(s[i]); diff+= [v for j,v in s.items() if j!=i]
            if tot: out.append(f'{lab} {lo}-{hi}s: {100*ok/tot:.0f}% of {tot}')
    print(name,'|',' ; '.join(out),flush=True)
if __name__=='__main__':
    src,play=sys.argv[1:3]; st=int(sys.argv[3]) if len(sys.argv)>3 else 4; R=load(src,play); ks=sorted(R)
    if src!='truth': ks=[k for k in ks if (k-ks[0])%st==0]
    E={'colour bands':None,'osnet':Osnet(),'dinov2s 112x224':Dino(),'dinov2s 56x112':Dino(56,112)}; F={n:{} for n in E}; T={n:[] for n in E}
    for k in ks:
        ids=[i for i in R[k] if clear(R[k],i)]
        if not ids: continue
        im=pic(play,k)
        for n,e in E.items():
            t=time.time(); V=e(im,[R[k][i] for i in ids]) if e else np.stack([hist(im,R[k][i]) for i in ids]); T[n].append((time.time()-t)/len(ids))
            for i,v in zip(ids,V): F[n].setdefault(i,[]).append((k,v))
    # what is common to everybody (grass, light) is taken off first
    for n in F:
        A=np.stack([v for l in F[n].values() for _,v in l]); mu=A.mean(0); report({i:[(k,(v-mu)) for k,v in l] for i,l in F[n].items()},f'{play} {n} ({1000*np.median(T[n]):.0f} ms each)')
    np.save(HERE+f'out/reid_{play}.npy',np.array([F],dtype=object),allow_pickle=True)
