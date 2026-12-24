# Taunton CC0 video -> triplets of pictures (one before, this, one after) every 0.2 s, 1920x1080, plus how the camera moved between them
import subprocess,sys,os,json; from lib import *; from align import step
cv2.setNumThreads(1); T=W+'web/trip/'; os.makedirs(T,exist_ok=True)
DUR={'t14':1727.74,'t10':2035.33}; PART={'t14':[.1,.3,.5,.7,.85],'t10':[.15,.35,.55,.75,.9]}; TOT={'t14':1220733159,'t10':1437613566}
def run(v,f):
    a=DUR[v]*f+2; n=40e6/(TOT[v]/DUR[v])-5; p=subprocess.Popen(['ffmpeg','-v','quiet','-ss',f'{a:.2f}','-i',W+f'web/taunton/{v}.mov','-t',f'{n:.1f}','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE); k=0; buf=[]; M=[]
    while True:
        b=p.stdout.read(1920*1080*3)
        if len(b)<1920*1080*3: break
        buf.append(np.frombuffer(b,np.uint8).reshape(1080,1920,3)); buf=buf[-3:]; k+=1
        if len(buf)==3 and k%6==0:
            g=[cv2.cvtColor(cv2.resize(q,(960,540),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY) for q in buf]; m=np.full((540,960),255,np.uint8); m[440:,150:800]=0
            H0,s0=step(g[0],g[1],m); H1,s1=step(g[2],g[1],m)
            if H0 is None or H1 is None or min(s0,s1)<.45: continue
            name=f'{v}_{int(f*100):02d}_{k:05d}'
            for j,q in enumerate(buf): cv2.imwrite(T+f'{name}_{j}.jpg',q,[1,93])
            S=np.diag([2.,2.,1.]); Si=np.diag([.5,.5,1.]); M.append(dict(n=name,H0=(S@H0@Si).tolist(),H2=(S@H1@Si).tolist(),s=[s0,s1]))
    json.dump(M,open(T+f'{v}_{int(f*100):02d}.json','w')); print(v,f,k,len(M),flush=True)
for a in sys.argv[1:]: v,f=a.split(':'); run(v,float(f))
