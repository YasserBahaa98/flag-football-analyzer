# BallNet: small U-shaped network. In: 3 pictures (before, this, after; the outer two moved onto this one by the camera motion), RGB 0..1 -> heat map at half size (logits), where the ball is in the middle picture.
import torch, torch.nn as nn, torch.nn.functional as F
def c(i,o,s=1): return nn.Sequential(nn.Conv2d(i,o,3,s,1,bias=False),nn.BatchNorm2d(o),nn.ReLU(True))
class R(nn.Module):
    def __init__(s,n): super().__init__(); s.a=c(n,n); s.b=nn.Sequential(nn.Conv2d(n,n,3,1,1,bias=False),nn.BatchNorm2d(n))
    def forward(s,x): return torch.relu(x+s.b(s.a(x)))
class BallNet(nn.Module):
    def __init__(s,w=(20,36,64,96)):
        super().__init__(); a,b,d,e=w; s.i=nn.Sequential(nn.Conv2d(9,a,4,2,1,bias=False),nn.BatchNorm2d(a),nn.ReLU(True)); s.e1=R(a); s.d1=c(a,b,2); s.e2=R(b); s.d2=c(b,d,2); s.e3=nn.Sequential(R(d),R(d)); s.d3=c(d,e,2); s.e4=nn.Sequential(R(e),R(e))
        s.u3=nn.Conv2d(e,d,1); s.f3=R(d); s.u2=nn.Conv2d(d,b,1); s.f2=R(b); s.u1=nn.Conv2d(b,a,1); s.f1=R(a); s.h=nn.Sequential(nn.Conv2d(a,a,3,1,1),nn.ReLU(True),nn.Conv2d(a,1,1)); s.h[-1].bias.data.fill_(-4.6)
    def forward(s,x):
        x=(x-.42)*4; a=s.e1(s.i(x)); b=s.e2(s.d1(a)); d=s.e3(s.d2(b)); e=s.e4(s.d3(d)); up=lambda v: F.interpolate(v,scale_factor=2,mode='nearest')
        d=s.f3(d+up(s.u3(e))); b=s.f2(b+up(s.u2(d))); a=s.f1(a+up(s.u1(b))); return s.h(a)
def macs(m,h,w):
    t=[0]; hs=[q.register_forward_hook(lambda q,i,o: t.__setitem__(0,t[0]+o.shape[2]*o.shape[3]*q.weight.numel())) for q in m.modules() if isinstance(q,nn.Conv2d)]
    with torch.no_grad(): m(torch.zeros(1,9,h,w))
    [q.remove() for q in hs]; return t[0]
if __name__=='__main__':
    import time; torch.set_num_threads(1); m=BallNet(); print(sum(p.numel() for p in m.parameters())/1e6,'M weights',macs(m,608,1280)/1e9,'GMAC at 1280x608')
    x=torch.rand(16,9,128,128); t=time.time(); m(x).mean().backward(); print('train 16 crops',time.time()-t)
