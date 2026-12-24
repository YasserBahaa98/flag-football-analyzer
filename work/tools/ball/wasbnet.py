# WASB (HRNet, 1.5M weights) written again from the published layout (nttcom/WASB-SBDT, MIT); loads the authors' weights strictly.
import torch, torch.nn as nn
def cb(i,o,k=3,s=1,relu=True): return nn.Sequential(*([nn.Conv2d(i,o,k,s,k//2,bias=False),nn.BatchNorm2d(o)]+([nn.ReLU(True)] if relu else [])))
class Basic(nn.Module):
    def __init__(s,c):
        super().__init__(); s.conv1=nn.Conv2d(c,c,3,1,1,bias=False); s.bn1=nn.BatchNorm2d(c); s.conv2=nn.Conv2d(c,c,3,1,1,bias=False); s.bn2=nn.BatchNorm2d(c)
    def forward(s,x): return torch.relu(s.bn2(s.conv2(torch.relu(s.bn1(s.conv1(x)))))+x)
class Bott(nn.Module):
    def __init__(s,i,p):
        super().__init__(); s.conv1=nn.Conv2d(i,p,1,bias=False); s.bn1=nn.BatchNorm2d(p); s.conv2=nn.Conv2d(p,p,3,1,1,bias=False); s.bn2=nn.BatchNorm2d(p); s.conv3=nn.Conv2d(p,p*4,1,bias=False); s.bn3=nn.BatchNorm2d(p*4); s.downsample=nn.Sequential(nn.Conv2d(i,p*4,1,bias=False),nn.BatchNorm2d(p*4))
    def forward(s,x): y=torch.relu(s.bn1(s.conv1(x))); y=torch.relu(s.bn2(s.conv2(y))); return torch.relu(s.bn3(s.conv3(y))+s.downsample(x))
class Mod(nn.Module):
    def __init__(s,ch):
        super().__init__(); n=len(ch); s.branches=nn.ModuleList([nn.Sequential(Basic(c),Basic(c)) for c in ch]); F=[]
        for i in range(n):
            L=[]
            for j in range(n):
                if j>i: L.append(nn.Sequential(nn.Conv2d(ch[j],ch[i],1,bias=False),nn.BatchNorm2d(ch[i]),nn.Upsample(scale_factor=2**(j-i),mode='nearest')))
                elif j==i: L.append(None)
                else: L.append(nn.Sequential(*[cb(ch[j],ch[i] if k==i-j-1 else ch[j],3,2,k!=i-j-1) for k in range(i-j)]))
            F.append(nn.ModuleList(L))
        s.fuse_layers=nn.ModuleList(F)
    def forward(s,x):
        x=[b(v) for b,v in zip(s.branches,x)]; o=[]
        for i,f in enumerate(s.fuse_layers):
            y=None
            for j,v in enumerate(x): v=v if i==j else f[j](v); y=v if y is None else y+v
            o.append(torch.relu(y))
        return o
class Wasb(nn.Module):
    def __init__(s,cin=9,cout=3,c=(16,32,64,128)):
        super().__init__(); s.conv1=nn.Conv2d(cin,64,3,1,1,bias=False); s.bn1=nn.BatchNorm2d(64); s.conv2=nn.Conv2d(64,64,3,1,1,bias=False); s.bn2=nn.BatchNorm2d(64); s.layer1=nn.Sequential(Bott(64,32))
        s.transition1=nn.ModuleList([cb(128,c[0]),nn.Sequential(cb(128,c[1],3,2))]); s.stage2=nn.Sequential(Mod(c[:2])); s.transition2=nn.ModuleList([None,None,nn.Sequential(cb(c[1],c[2],3,2))]); s.stage3=nn.Sequential(Mod(c[:3])); s.transition3=nn.ModuleList([None,None,None,nn.Sequential(cb(c[2],c[3],3,2))]); s.stage4=nn.Sequential(Mod(c)); s.final_layers=nn.ModuleList([nn.Conv2d(c[0],cout,1)])
    def forward(s,x):
        x=torch.relu(s.bn1(s.conv1(x))); x=torch.relu(s.bn2(s.conv2(x))); x=s.layer1(x); y=s.stage2([s.transition1[0](x),s.transition1[1](x)]); y=s.stage3(y+[s.transition2[2](y[-1])]); y=s.stage4(y+[s.transition3[3](y[-1])]); return s.final_layers[0](y[0])
def load(path,**k):
    m=Wasb(**k); m.load_state_dict(torch.load(path,map_location='cpu',weights_only=True)['model_state_dict'],strict=True); return m.eval()
