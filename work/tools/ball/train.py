# train.py out.pt minutes [init.pt] [lr] [pa]: trains BallNet on data.py; saves an averaged copy every ~5 minutes
import sys,time,copy,torch,threading,queue; from data import *; from net import *
torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS','1'))); out,mins=sys.argv[1],float(sys.argv[2]); init=sys.argv[3] if len(sys.argv)>3 and sys.argv[3]!='-' else None; lr=float(sys.argv[4]) if len(sys.argv)>4 else 2e-3; pa=float(sys.argv[5]) if len(sys.argv)>5 else .42
torch.manual_seed(0); m=BallNet(); 
if init: m.load_state_dict(torch.load(W+init,weights_only=True))
ema=copy.deepcopy(m).eval(); opt=torch.optim.AdamW(m.parameters(),lr,weight_decay=1e-3); D=Data(int(time.time())%100000); t0=time.time(); n=0; run=[]; last=t0; B=16
def loss(z,h,k):
    p=torch.sigmoid(z).clamp(1e-5,1-1e-5); k=torch.where(k==2,(p.detach()<.3).float(),k); pos=(h==1).float()*k; neg=(h<1).float()*k; L=-(pos*(1-p)**2*torch.log(p)).sum()-(neg*(1-h)**4*p**2*torch.log(1-p)).sum(); return L/max(1,pos.sum())
while True:
    f=(time.time()-t0)/60/mins
    if f>=1: break
    for g in opt.param_groups: g['lr']=lr*min(1,(n+1)/200)*(.03+.97*.5*(1+np.cos(np.pi*f)))
    x,h,k=(D.batch(B) if pa==.42 else None) or D.batch(B); l=loss(m(x),h,k); opt.zero_grad(); l.backward(); torch.nn.utils.clip_grad_norm_(m.parameters(),5); opt.step(); n+=1; run.append(l.item())
    with torch.no_grad():
        q=min(.998,(n+1)/(n+20))
        for a,b in zip(ema.state_dict().values(),m.state_dict().values()): a.lerp_(b,1-q) if a.dtype.is_floating_point else a.copy_(b)
    if time.time()-last>240: last=time.time(); print(f'{(last-t0)/60:.1f} min, {n*B} crops, loss {np.mean(run[-300:]):.3f}',flush=True); torch.save(ema.state_dict(),W+out)
torch.save(ema.state_dict(),W+out); print('end',n*B,np.mean(run[-300:]),flush=True)
