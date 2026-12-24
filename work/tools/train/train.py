"""train.py out.pt minutes init.pt lr : goes on training BallNet; half of it real film with balls thrown through it before compression (syn/), the rest as before"""
import sys,os,time,copy,glob; sys.path.insert(0,'/tmp/claude-0/s/484449096625/scratchpad/acc/work/ball'); import torch,torch.multiprocessing as mp; from data import *; from net import *
HERE='/tmp/claude-0/s/484449096625/scratchpad/train/'
class Mix(Data):
    def __init__(s,seed):
        super().__init__(seed); s.S=[]; s.new()
    def new(s):
        """six of the prepared clips at a time are kept in memory"""
        fs=sorted(glob.glob(HERE+'syn/*.npz')); s.S=[]
        for f in s.r.choice(fs,min(6,len(fs)),replace=False):
            try: z=np.load(f); s.S.append((z['C'],z['B']))
            except Exception: pass
        s.used=0
    def syn(s):
        r=s.r; s.used+=1
        if s.used>2500: s.new()
        C,B=s.S[r.randint(len(s.S))]; j=r.randint(len(C)); c,b=C[j],B[j]; n=c.shape[1]; X,Y=r.randint(0,n-N+1,2); F=[c[t,Y:Y+N,X:X+N].copy() for t in range(3)]; P,I=[],[]
        for x,y,L in b:
            if L>0: P.append([x-X,y-Y,L])
            elif L<0: L=-L; I.append([x-X-L,y-Y-L,x-X+L,y-Y+L])
        s.soft=[] ; return F,P,I
    def one(s,pa=.42):
        if s.S and s.r.rand()<.55:
            F,P,I=s.syn()
            if s.r.rand()<.25: F,P,I=s.distract(F,P,I)
            return s.light(F,P,I)
        return super().one(.4)
    def light(s,F,P,I):
        """compressed already, so mostly only colours and mirror"""
        return s.finish(F,P,I) if s.r.rand()<.3 else s.finish2(F,P,I)
    def finish2(s,F,P,I):
        r=s.r; fl=r.rand()<.5
        if fl: F=[f[:,::-1] for f in F]; P=[[N-1-p[0],p[1],p[2]] for p in P]; I=[[N-1-q[2],q[1],N-1-q[0],q[3]] for q in I]
        if r.rand()<.5: F=F[::-1]
        g=np.exp(r.normal(0,.18)); col=np.exp(r.normal(0,.05,3)); off=r.normal(0,8); gam=np.exp(r.normal(0,.12)); o=[np.clip(255*(np.clip(np.ascontiguousarray(f).astype(np.float32)*g*col+off,0,255)/255)**gam,0,255).astype(np.uint8)[:,:,::-1] for f in F]
        n=N//2; H=np.zeros((n,n),np.float32); m=np.full((n,n),2.,np.float32); yy,xx=np.mgrid[:n,:n]
        for q in I: m[max(0,int(q[1]/2)):max(0,int(q[3]/2)+1),max(0,int(q[0]/2)):max(0,int(q[2]/2)+1)]=0
        for x,y,L in P:
            cx,cy=(x-.5)/2,(y-.5)/2; sg=max(.9,L/11)
            if -2<cx<n+1 and -2<cy<n+1: H=np.maximum(H,np.exp(-((xx-cx)**2+(yy-cy)**2)/(2*sg*sg))); w=3*sg+1; m[max(0,int(cy-w)):int(cy+w)+1,max(0,int(cx-w)):int(cx+w)+1]=1
            ix,iy=int(round(cx)),int(round(cy))
            if 0<=ix<n and 0<=iy<n: H[iy,ix]=1
        return np.concatenate(o,2).transpose(2,0,1),H,m
def feed(seed,q,B):
    torch.set_num_threads(1); D=Mix(seed)
    while True:
        o=[D.one() for _ in range(B)]; q.put((np.stack([a[0] for a in o]),np.stack([a[1] for a in o]),np.stack([a[2] for a in o])))
WEAK=.25   # a strong spot where nobody has looked is wrong nine times in ten, but not always
def loss(z,h,k):
    p=torch.sigmoid(z).clamp(1e-5,1-1e-5); k=torch.where(k==2,torch.where(p.detach()<.3,1.,WEAK),k); pos=(h==1).float()*k; neg=(h<1).float()*k; L=-(pos*(1-p)**2*torch.log(p)).sum()-(neg*(1-h)**4*p**2*torch.log(1-p)).sum(); return L/max(1,pos.sum())
if __name__=='__main__':
    out,mins,init,lr=sys.argv[1],float(sys.argv[2]),sys.argv[3],float(sys.argv[4]); torch.set_num_threads(int(os.environ.get('T','2'))); torch.manual_seed(int(time.time())%1000); B=int(os.environ.get('B','16')); q=mp.get_context('fork').Queue(12); ws=[mp.get_context('fork').Process(target=feed,args=(int(time.time())%100000+77*i,q,B),daemon=True) for i in range(int(os.environ.get('F','1')))]; [w.start() for w in ws]
    m=BallNet(); m.load_state_dict(torch.load(init,weights_only=True)); ema=copy.deepcopy(m).eval(); opt=torch.optim.AdamW(m.parameters(),lr,weight_decay=1e-3); t0=last=time.time(); n=0; run=[]; wait=0
    while (time.time()-t0)/60<mins:
        f=(time.time()-t0)/60/mins
        for g in opt.param_groups: g['lr']=lr*min(1,(n+1)/200)*(.02+.98*.5*(1+np.cos(np.pi*f)))
        w=time.time(); x,h,k=q.get(); wait+=time.time()-w; x=torch.from_numpy(x).float()/255; 
        with torch.autocast('cpu',torch.bfloat16): z=m(x)
        l=loss(z.float(),torch.from_numpy(h)[:,None],torch.from_numpy(k)[:,None]); opt.zero_grad(); l.backward(); torch.nn.utils.clip_grad_norm_(m.parameters(),5); opt.step(); n+=1; run.append(l.item())
        with torch.no_grad():
            d=min(.999,(n+1)/(n+20))
            for a,b in zip(ema.state_dict().values(),m.state_dict().values()): a.lerp_(b,1-d) if a.dtype.is_floating_point else a.copy_(b)
        if time.time()-last>240: last=time.time(); print(f'{(last-t0)/60:.1f} min, {n*B} crops, loss {np.mean(run[-600:]):.3f}, waiting {100*wait/(last-t0):.0f} %',flush=True); torch.save(ema.state_dict(),out)
    torch.save(ema.state_dict(),out); print('end',n*B,np.mean(run[-600:]),flush=True); [w.terminate() for w in ws]
