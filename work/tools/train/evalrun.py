"""evalrun.py weights.pt tag k of : this version of the ball AI on every marked throw (pictures between throw and catch) -> ev/<tag>_<name>_<w>.json"""
import sys,json,os,time,subprocess,cv2,numpy as np,torch; S='/tmp/claude-0/s/484449096625/scratchpad/'; sys.path.insert(0,S+'acc/work/ball'); from net import *
w,tag,k,of=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); cv2.setNumThreads(1); torch.set_num_threads(1); L=json.load(open(S+'train/all.json')); os.makedirs(S+'train/ev',exist_ok=True)
src=open(S+'ends/ballwin.py').read(); exec(src[src.index('def step'):src.index('for a in sys.argv')])
m=BallNet(); m.load_state_dict(torch.load(w,weights_only=True)); m.eval(); t0=time.time(); c=0
for n,(name,win,video,T) in enumerate(L):
    f=S+f'train/ev/{tag}_{name}_{win}.json'
    if n%of!=k or os.path.exists(f): continue
    a=T[0]-.04; N=len(T)+2; p=subprocess.run(['ffmpeg','-v','error','-threads','1','-ss',f'{a-.001:.3f}','-i',S+video,'-frames:v',str(N),'-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True).stdout
    im=np.frombuffer(p,np.uint8); im=list(im[:len(im)//2764800*2764800].reshape(-1,720,1280,3)); g=[cv2.cvtColor(i,cv2.COLOR_BGR2GRAY) for i in im]; H=[None]+[step(g[i-1],g[i]) for i in range(1,len(im))]; R=[]
    for i in range(1,len(im)-1):
        tr=(warp(im[i-1],H[i]),im[i],im[i+1] if H[i+1] is None else warp(im[i+1],np.linalg.inv(H[i+1]))); x=torch.from_numpy(np.concatenate([q[:,:,::-1] for q in tr],2).transpose(2,0,1)[None].copy()).float()/255
        with torch.no_grad(): R.append(dict(t=T[min(i-1,len(T)-1)],spots=peaks(torch.sigmoid(m(x))[0,0].numpy()))); c+=1
    json.dump(R,open(f,'w'))
print(tag,k,c,'pictures',round(time.time()-t0),'s',flush=True)
