"""make.py k of [pass] : footballs thrown through real CC0 film, then compressed like a match video -> syn/<clip>_<pass>.npz (crops of three aligned pictures, ball places)"""
import sys,os,glob,subprocess,time,cv2,numpy as np
S='/tmp/claude-0/s/484449096625/scratchpad/'; k,of=int(sys.argv[1]),int(sys.argv[2]); ps=int(sys.argv[3]) if len(sys.argv)>3 else 0; cv2.setNumThreads(1); os.makedirs('syn',exist_ok=True); M=144
src=open(S+'ends/ballwin.py').read(); exec(src[src.index('def step'):src.index('def warp')])
CUT=[cv2.imread(f,-1) for f in sorted(glob.glob(S+'acc/work/ball/web/cut/*'))]
def read(f,k=1):
    n=subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=r_frame_rate','-of','csv=p=0',f],capture_output=True,text=True).stdout.strip().split('/'); fps=float(n[0])/float(n[1]); ev=max(1,round(fps/27)); c=cv2.VideoCapture(f); o=[]; i=0
    while True:
        ok,x=c.read()
        if not ok: break
        if i%ev==0: o.append(x if k==1 else cv2.resize(x,(int(640*k)*2,int(360*k)*2),interpolation=cv2.INTER_AREA))
        i+=1
    return o,fps/ev
def draw(F,a,q,L,rot,v,sh,gain):
    H,W=F.shape[:2]
    """one ball into picture F at q, length L, moving v pixels a picture"""
    R=int(L*1.2+np.hypot(*v)*.6+6); x0,y0=int(q[0])-R,int(q[1])-R; n=2*R+1; k=L/max(a.shape[:2])*1.12; al=a.astype(np.float32); al[...,:3]*=al[...,3:]/255
    if k*2<.8: al=cv2.GaussianBlur(al,(0,0),.35/k)
    A=cv2.getRotationMatrix2D((a.shape[1]/2,a.shape[0]/2),rot,k*2); A[:,2]+=np.array([(q[0]-x0)*2-a.shape[1]/2,(q[1]-y0)*2-a.shape[0]/2]); o=cv2.warpAffine(al,A,(2*n,2*n),flags=cv2.INTER_LINEAR); m=np.hypot(*v)*sh*2
    if m>1.5: K=np.zeros((int(m)*2+3,)*2,np.float32); c=K.shape[0]//2; e=np.array(v)/np.hypot(*v)*m/2; cv2.line(K,(int(round(c-e[0])),int(round(c-e[1]))),(int(round(c+e[0])),int(round(c+e[1]))),1,1); o=cv2.filter2D(o,-1,K/K.sum())
    o=cv2.resize(o,(n,n),interpolation=cv2.INTER_AREA); X0,Y0,X1,Y1=max(0,x0),max(0,y0),min(W,x0+n),min(H,y0+n)
    if X1<=X0 or Y1<=Y0: return
    o=o[Y0-y0:Y1-y0,X0-x0:X1-x0]; z=o[...,3:]/255; F[Y0:Y1,X0:X1]=np.clip(F[Y0:Y1,X0:X1]*(1-z)+o[...,:3]*gain,0,255).astype(np.uint8)
def hom(h,p): z=h@np.array([p[0],p[1],1.]); return z[:2]/z[2]
fs=[f for f in sorted(glob.glob('bg/*.mp4')) if not os.path.exists(f[:-3]+'ts')]
import zlib
for f in fs:
    n=zlib.crc32(f.encode())%100003
    out=f"syn/{os.path.basename(f)[:-4]}_{ps}.npz"
    if n%of!=k or os.path.exists(out): continue
    t0=time.time(); r=np.random.RandomState(n*97+ps*13+5); lu=lambda a,b: float(np.exp(r.uniform(np.log(a),np.log(b)))); zoom=1 if r.rand()<.25 else lu(.4,1); F,fps=read(f,zoom)
    if len(F)<40: print(f,'too short',len(F)); continue
    F=F[:420]; H,W=F[0].shape[:2]; O=list(F); g=[cv2.cvtColor(i,cv2.COLOR_BGR2GRAY) for i in F]; Hs=[None]+[step(g[i-1],g[i]) for i in range(1,len(F))]; P=[[] for _ in F]; live=[]; light=lu(.55,1.2); sharp=r.uniform(0,.5)
    for i in range(len(F)):
        for b in live:
            if i and Hs[i] is not None: q=hom(Hs[i],b['p']); q2=hom(Hs[i],b['p']+b['v']); b['p'],b['v']=q,q2-q
            elif i: b['n']=0
            b['p']=b['p']+b['v']; b['v']=b['v']+[0,b['g']]; b['rot']+=b['dr']; b['n']-=1
        live=[b for b in live if b['n']>0 and -20<b['p'][0]<W+20 and -20<b['p'][1]<H-20]
        while len(live)<max(2,round(6*W*H/921600)):
            L=lu(6,24); fly=r.rand()<.8; sp=lu(3,30) if fly else r.uniform(0,2.5); d=r.choice([-1,1]); up=r.uniform(-.75,.35) if fly else r.uniform(-1,1); v=np.array([d*np.cos(up),np.sin(up)])*sp; T=int(r.uniform(10,42)); gr=(r.uniform(.2,1)*2*max(0,-v[1])/T) if fly else 0
            p=np.array([r.uniform(30,W-30),r.uniform(60,H*.8)])
            if any(np.hypot(*(p-b['p']))<60 for b in live): continue
            a=CUT[r.randint(len(CUT))]; spiral=r.rand()<.6; live.append(dict(p=p,v=v,g=gr,n=T,L=L,a=a,rot=-np.degrees(np.arctan2(v[1],v[0]))+r.normal(0,12) if spiral else r.uniform(0,360),dr=r.normal(0,2) if spiral else r.normal(0,16),gain=light*lu(.75,1.3),sh=sharp*r.uniform(.8,1.2)))
        F[i]=F[i].copy()
        for b in live: draw(F[i],b['a'],b['p'],b['L'],b['rot'],b['v'],b['sh'],b['gain']); P[i].append((float(b['p'][0]),float(b['p'][1]),b['L']))
    # as phones, cameras and web sites compress it
    rate=lu(900,7000)*(W*H/921600)**.75; tmp=f'syn/tmp_{k}_{ps}.mp4'; cmd=['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',f'{fps:.3f}','-i','-','-c:v','libx264','-threads','1','-preset',['veryfast','fast','medium'][r.randint(3)],'-pix_fmt','yuv420p','-b:v',f'{rate:.0f}k','-maxrate',f'{rate*1.5:.0f}k','-bufsize',f'{rate*2:.0f}k','-bf',str(r.randint(4)),tmp]
    subprocess.run(cmd,input=np.stack(F).tobytes(),check=True); Q,_=read(tmp); os.remove(tmp); Q=Q[:len(F)]; g=[cv2.cvtColor(i,cv2.COLOR_BGR2GRAY) for i in Q]; Hs=[None]+[step(g[i-1],g[i]) for i in range(1,len(Q))]; C=[]; B=[]
    def seen(i,p):
        """-1 where nothing of the ball is left in the compressed picture"""
        R=int(p[2]*1.6+8); x,y=int(p[0]),int(p[1]); a,b,c,d=max(0,y-R),min(H,y+R+1),max(0,x-R),min(W,x+R+1)
        if b-a<4 or d-c<4: return -1
        e=np.abs(Q[i][a:b,c:d].astype(np.float32)-O[i][a:b,c:d]).mean(2); yy,xx=np.mgrid[a:b,c:d]; m=np.hypot(xx-p[0],yy-p[1])<max(2.2,p[2]*.33); return 1 if m.any() and e[m].mean()>1.6*np.median(e[~m])+7 else -1
    for i in range(1,len(Q)-1):
        if i%3 or Hs[i] is None or Hs[i+1] is None: continue
        T3=[cv2.warpPerspective(Q[i-1],Hs[i],(W,H),borderMode=cv2.BORDER_REPLICATE),Q[i],cv2.warpPerspective(Q[i+1],np.linalg.inv(Hs[i+1]),(W,H),borderMode=cv2.BORDER_REPLICATE)]; want=[p for p in P[i] if 6<p[0]<W-6 and 6<p[1]<H-6 and r.rand()<.6][:3]+([(r.uniform(90,W-90),r.uniform(90,H-90),0)] if r.rand()<.7 else [])
        for q in want:
            x=int(np.clip(q[0]-r.randint(16,M-16),0,W-M)); y=int(np.clip(q[1]-r.randint(16,M-16),0,H-M)); C.append(np.stack([t[y:y+M,x:x+M] for t in T3])); b=np.zeros((6,3),np.float32); l=[(p[0]-x,p[1]-y,p[2]*seen(i,p)) for p in P[i] if -15<p[0]-x<M+15 and -15<p[1]-y<M+15][:6]
            for j,p in enumerate(l): b[j]=p
            B.append(b)
    np.savez(out,C=np.stack(C),B=np.stack(B),rate=rate); print(out,len(F),'pictures',f'{fps:.1f}/s',f'{rate:.0f} kbit/s',len(C),'crops',round(time.time()-t0),'s',flush=True)
