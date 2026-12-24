# wasbrun.py sport scale every plays..: WASB weights as published on the picture shrunk by `scale` (0.4 = their 512x288)
import sys,time,torch,json; from lib import *; import wasbnet
torch.set_num_threads(1); sport,sc,ev=sys.argv[1],float(sys.argv[2]),int(sys.argv[3]); net=wasbnet.load(W+f'models/wasb/{sport}.pth'); M,D=np.array([.485,.456,.406],np.float32),np.array([.229,.224,.225],np.float32); w,h=int(1280*sc)//8*8,int(720*sc)//8*8
def pre(im): return ((cv2.cvtColor(cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2RGB).astype(np.float32)/255-M)/D).transpose(2,0,1)
def peaks(hm,th=.05,n=12):
    d=cv2.dilate(hm,np.ones((9,9))); ys,xs=np.where((hm>=d-1e-9)&(hm>th)); o=sorted([(float(hm[y,x]),x,y) for y,x in zip(ys,xs)],reverse=True)[:n]; return [[round((x+.5)*1280/w,1),round((y+.5)*720/h,1),0,0,round(s,3)] for s,x,y in o]
for p in sys.argv[4:]:
    R={}; t0=time.time()
    for i in range(1,nfr(p)-1,ev):
        x=torch.from_numpy(np.concatenate([pre(img(p,j)) for j in (i-1,i,i+1)])[None])
        with torch.no_grad(): y=torch.sigmoid(net(x))[0].numpy()
        R[i]=dict(ball=peaks(y[1]))
    json.dump(R,open(W+f'out/wasb-{sport}-{sc}_{p}.json','w')); print(sport,sc,p,len(R),round(time.time()-t0,1),flush=True)
