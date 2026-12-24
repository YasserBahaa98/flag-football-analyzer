# Training pictures for BallNet. Sources: (A) American footballs in Open Images photos (CC BY), shrunk until the ball is as small as in a game; (B) real flag football video (CC0) with footballs pasted in, moving and blurred.
import json, random; from lib import *; from oilist import *
cv2.setNumThreads(1); N=128
class Data:
    def __init__(s,seed=0,clips='web/clips.npy',labels='web/clips.json'):
        s.r=np.random.RandomState(seed); B=json.load(open(W+'web/oi_boxes.json')); s.A=[]; am=set(AM); by={}
        for i,b in enumerate(B): by.setdefault(b['k'],[]).append((i,b))
        for i in AM:
            b=B[i]; im=cv2.imread(W+f"web/oiimg/{b['k']}.jpg"); L=max(b['x1']-b['x0'],b['y1']-b['y0']); k=min(1,44/L); im=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA)
            s.A.append((im,[[b[q]*k for q in ('x0','y0','x1','y1')]],[[c[q]*k for q in ('x0','y0','x1','y1')]+[j in am] for j,c in by[b['k']] if j!=i]))
        s.cut=[cv2.imread(W+'web/cut/'+f,-1) for f in sorted(os.listdir(W+'web/cut'))]
        s.r2=0; s.C=np.load(W+clips,mmap_mode='r') if os.path.exists(W+clips) else None; s.CL=json.load(open(W+labels)) if os.path.exists(W+labels) else None; s.hard=[i for i,q in enumerate(s.CL) if q.get('ball') or q.get('hard')] if s.CL else []
    def lu(s,a,b): return float(np.exp(s.r.uniform(np.log(a),np.log(b))))
    def photo(s):
        r=s.r; im,(b,),oth=s.A[r.randint(len(s.A))]; L0=max(b[2]-b[0],b[3]-b[1]); L=s.lu(6,26); k=min(1.6,L/L0); im=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_LINEAR); g=lambda q:[v*k for v in q[:4]]
        b=g(b); cx,cy=(b[0]+b[2])/2,(b[1]+b[3])/2; m=10; X=int(cx-r.randint(10,N-10)); Y=int(cy-r.randint(10,N-10)); h,w=im.shape[:2]
        bg=None
        if s.C is not None and (X<0 or Y<0 or X+N>w or Y+N>h): c=s.C[r.randint(len(s.C))]; bg=c[1,:N,:N].copy()
        X=min(max(X,min(0,w-N)),max(0,w-N)); Y=min(max(Y,min(0,h-N)),max(0,h-N)); v=(r.normal(0,1.5,2) if r.rand()<.7 else r.normal(0,5,2)); F=[]
        for t in (-1,0,1):
            o=bg.copy() if bg is not None else np.full((N,N,3),r.randint(40,140),np.uint8); d=np.float32([[1,0,-X+v[0]*t+(r.normal(0,.3) if t else 0)],[0,1,-Y+v[1]*t+(r.normal(0,.3) if t else 0)]]); F.append(cv2.warpAffine(im,d,(N,N),dst=o,flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_TRANSPARENT))
        P=[[cx-X,cy-Y,L]]; I=[]
        for q in oth:
            e=g(q); (P.append([(e[0]+e[2])/2-X,(e[1]+e[3])/2-Y,max(e[2]-e[0],e[3]-e[1])]) if q[4] else I.append([e[0]-X,e[1]-Y,e[2]-X,e[3]-Y]))
        return F,P,I
    def clip(s):
        r=s.r; j=s.hard[r.randint(len(s.hard))] if s.hard and r.rand()<.5 else r.randint(len(s.C)); c=np.array(s.C[j]); n=c.shape[1]; X,Y=r.randint(0,n-N+1,2); h=s.CL[j].get('hard') if s.CL else None
        if s.CL and s.CL[j].get('ball') and r.rand()<.8: h=s.CL[j]['ball']
        if h: q=h[r.randint(len(h))]; X,Y=[int(np.clip(q[a]-r.randint(8,N-8),0,n-N)) for a in (0,1)]
        F=[c[t,Y:Y+N,X:X+N].copy() for t in range(3)]; P,I=[],[]
        if s.CL: 
            for q in s.CL[j].get('ball',[]): P.append([q[0]-X,q[1]-Y,q[2]])
            for q in s.CL[j].get('skip',[]): I.append([q[0]-X-q[2],q[1]-Y-q[2],q[0]-X+q[2],q[1]-Y+q[2]])
        s.soft=[[q[0]-X,q[1]-Y,q[2]] for q in (s.CL[j].get('hard',[]) if s.CL else [])]
        return F,P,I
    def paste(s,F,P,I):
        r=s.r; a=s.cut[r.randint(len(s.cut))]; L=s.lu(6,24); fast=r.rand()<.75; sp=s.lu(3,32) if fast else r.uniform(0,2); th=r.uniform(0,2*np.pi); v=np.array([np.cos(th),np.sin(th)*.6])*sp; p=r.uniform(6,N-6,2); rot=r.uniform(0,360); dr=r.normal(0,8); sq=r.uniform(.72,1.15); gain=s.lu(.5,1.25); sh=r.uniform(0,.55); hide=r.rand()<.12; wy=r.normal(0,.4)
        k=L/max(a.shape[:2])*1.12; white=r.rand()<.03
        for t in (-1,0,1):
            q=p+v*t+np.array([0,wy*t*t]); S=N*2; M=cv2.getRotationMatrix2D((a.shape[1]/2,a.shape[0]/2),rot+dr*t,k*2); M[0]*=1; M[:,2]+=np.array([q[0]*2-a.shape[1]/2,q[1]*2-a.shape[0]/2]); al=a.astype(np.float32); al[...,:3]*=al[...,3:]/255; o=cv2.warpAffine(al,M,(S,S),flags=cv2.INTER_AREA if k>.5 else cv2.INTER_LINEAR)
            if k<.4: o=cv2.warpAffine(cv2.GaussianBlur(al,(0,0),.35/k),M,(S,S),flags=cv2.INTER_LINEAR)
            m=np.hypot(*v)*sh*2
            if m>1.5: K=np.zeros((int(m)*2+3,)*2,np.float32); c=K.shape[0]//2; e=v/np.hypot(*v)*m/2; cv2.line(K,(int(round(c-e[0])),int(round(c-e[1]))),(int(round(c+e[0])),int(round(c+e[1]))),1,1); o=cv2.filter2D(o,-1,K/K.sum())
            o=cv2.resize(o,(N,N),interpolation=cv2.INTER_AREA)
            if hide: o[:, :int(q[0])]=0 if r.rand()<2 else o[:, :int(q[0])]
            A=o[...,3:]/255; F[t+1]=np.clip(F[t+1]*(1-A)+o[...,:3]*gain,0,255).astype(np.uint8)
        P.append([p[0],p[1],L]); return F,P,I
    def distract(s,F,P,I):
        r=s.r; kind=r.randint(4); L=s.lu(5,24); v=r.normal(0,4,2) if kind>=2 else np.zeros(2); p=r.uniform(6,N-6,2)
        if any(abs(p[0]-q[0])+abs(p[1]-q[1])<L+q[2]+6 for q in P): return F,P,I
        if kind==0: w,h,col=L,L*r.uniform(.7,1.0),(r.randint(0,60),r.randint(130,215),r.randint(210,256))        # yellow or orange board with a dark number
        elif kind==1: w,h,col=L*r.uniform(.25,.45),L,(r.randint(0,60),r.randint(20,110),r.randint(190,256))      # orange pylon
        elif kind==2: w,h,col=L*r.uniform(.5,1),L*r.uniform(.5,1),[(180,60,240),(245,245,245),(30,30,30),(60,220,240),(230,120,40)][r.randint(5)]   # glove, shoe
        else: w,h,col=L*r.uniform(.12,.3),L,[(40,40,220),(220,90,30),(40,220,240),(30,120,240)][r.randint(4)]   # flag
        a=r.uniform(0,180) if kind>=2 else r.normal(0,4)
        for t in (-1,0,1):
            o=np.zeros((N*2,N*2,4),np.uint8); q=(p+v*t)*2; box=cv2.boxPoints(((float(q[0]),float(q[1])),(float(w*2),float(h*2)),float(a))).astype(np.int32)
            if kind==2: cv2.ellipse(o,((float(q[0]),float(q[1])),(float(w*2),float(h*2)),float(a)),(*[float(c) for c in col],255.),-1)
            else: cv2.fillConvexPoly(o,box,(*[float(c) for c in col],255.))
            if kind==0: cv2.putText(o,['10','20','25','40'][s.r2%4],(int(q[0]-w*.75),int(q[1]+h*.45)),0,float(w)/22,(20.,20.,20.,255.),max(1,int(w/8)))
            o=cv2.resize(o,(N,N),interpolation=cv2.INTER_AREA).astype(np.float32); A=o[...,3:]/255; F[t+1]=np.clip(F[t+1]*(1-A)+o[...,:3],0,255).astype(np.uint8)
        s.r2+=1; return F,P,I
    def finish(s,F,P,I):
        r=s.r; 
        fl=r.rand()<.5
        if fl: F=[f[:,::-1] for f in F]; P=[[N-1-p[0],p[1],p[2]] for p in P]; I=[[N-1-q[2],q[1],N-1-q[0],q[3]] for q in I]
        if r.rand()<.5: F=F[::-1]
        g=np.exp(r.normal(0,.18)); col=np.exp(r.normal(0,.05,3)); off=r.normal(0,8); gam=np.exp(r.normal(0,.12)); bl=r.uniform(0,1.0) if r.rand()<.7 else 0; Q=r.randint(28,92); o=[]
        for f in F:
            f=np.ascontiguousarray(f)
            if bl>.3: f=cv2.GaussianBlur(f,(0,0),bl)
            f=np.clip(255*(np.clip(f.astype(np.float32)*g*col+off,0,255)/255)**gam,0,255).astype(np.uint8)
            if r.rand()<.85: f=cv2.imdecode(cv2.imencode('.jpg',f,[1,int(np.clip(Q+r.randint(-6,7),20,95))])[1],1)
            o.append(f[:,:,::-1])
        n=N//2; H=np.zeros((n,n),np.float32); m=np.full((n,n),1. if s.soft is None else 2.,np.float32)
        for x,y,L in (s.soft or []): x=N-1-x if fl else x; m[max(0,int((y-L)/2)):max(0,int((y+L)/2)+1),max(0,int((x-L)/2)):max(0,int((x+L)/2)+1)]=1
        yy,xx=np.mgrid[:n,:n]
        for q in I: m[max(0,int(q[1]/2)):max(0,int(q[3]/2)+1),max(0,int(q[0]/2)):max(0,int(q[2]/2)+1)]=0
        for x,y,L in P:
            cx,cy=(x-.5)/2,(y-.5)/2; sg=max(.9,L/11)
            if -2<cx<n+1 and -2<cy<n+1: H=np.maximum(H,np.exp(-((xx-cx)**2+(yy-cy)**2)/(2*sg*sg))); w=3*sg+1; m[max(0,int(cy-w)):int(cy+w)+1,max(0,int(cx-w)):int(cx+w)+1]=1
            ix,iy=int(round(cx)),int(round(cy))
            if 0<=ix<n and 0<=iy<n: H[iy,ix]=1
        return np.concatenate(o,2).transpose(2,0,1),H,m
    def one(s,pa=.42):
        u=s.r.rand()
        s.soft=None
        if u<pa or s.C is None: return s.finish(*s.photo())
        F,P,I=s.clip()
        if s.r.rand()<.7: F,P,I=s.paste(F,P,I)
        if s.r.rand()<.15: F,P,I=s.paste(F,P,I)
        for _ in range(2):
            if s.r.rand()<.22: F,P,I=s.distract(F,P,I)
        return s.finish(F,P,I)
    def batch(s,n):
        import torch; o=[s.one() for _ in range(n)]; return torch.from_numpy(np.stack([q[0] for q in o])).float()/255,torch.from_numpy(np.stack([q[1] for q in o]))[:,None],torch.from_numpy(np.stack([q[2] for q in o]))[:,None]
