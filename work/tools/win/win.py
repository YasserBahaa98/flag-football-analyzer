"""win.py a-b ... : prepares stretches of the video just as the app cuts them (its own windows) -> win/w_<a>.{json,small,big} and frames/<a>/. People: RF-DETR small on two halves, every second picture."""
import sys,json,os,time; P='/tmp/claude-0/s/484449096625/scratchpad/acc/work/players'; sys.path.insert(0,P); from common import *; from detect import *
import math,shutil; cv2.setNumThreads(1); O=ACC+'win/'; net=session(SM,int(os.environ.get('OMP_NUM_THREADS','1')))
def crop(im,k):  # exactly the app's halves
    x=k*.44*1280; return int(round(x)),0,int(round(.56*1280)),720
for q in sys.argv[1:]:
    a,b=map(float,q.split('-')); t0=math.ceil(a*25-1e-6)/25; pre=O+f'w_{a:g}'
    if os.path.exists(pre+'.json'): continue
    d=O+f'frames/{a:g}'; os.makedirs(d,exist_ok=True); n=int(round((b-t0)*25)); T=time.time()
    p=subprocess.Popen(['ffmpeg','-v','error','-ss',str(max(0,t0-1e-4)),'-i',S+'user/usa.mp4','-frames:v',str(n),'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE)
    R=[];ks=[];g1=open(pre+'.small','wb');g2=open(pre+'.big','wb')
    for k in range(n):
        buf=p.stdout.read(1280*720*3)
        if len(buf)<1280*720*3: break
        im=np.frombuffer(buf,np.uint8).reshape(720,1280,3); cv2.imwrite(f'{d}/{k:04d}.jpg',im,[cv2.IMWRITE_JPEG_QUALITY,96])
        if k%2: continue
        L=(im[...,::-1]@np.array([.299,.587,.114])).round().astype(np.uint8); g1.write(cv2.resize(L,(480,270),interpolation=cv2.INTER_AREA).tobytes())
        if (k//2)%3==0: g2.write(cv2.resize(L,(960,540),interpolation=cv2.INTER_AREA).tobytes())
        W=[]
        for x0,y0,x1,y1,s in nms([z for h in (0,1) for z in look(net,im,crop(im,h),512,1,1,.2)]):
            w,h=x1-x0,y1-y0; ys=np.clip((y0+h*np.arange(.2,.421,.04)).round().astype(int),0,719); xs=np.clip((x0+w*np.arange(.32,.681,.06)).round().astype(int),0,1279); c=im[np.ix_(ys,xs)].reshape(-1,3).mean(0)[::-1]
            W.append(dict(x=x0/1280,y=y0/720,w=w/1280,h=h/720,score=s,color=[float(v) for v in c]))
        R.append(W); ks.append(k)
    json.dump(dict(t=[round(t0+k*.04,3) for k in ks],k=ks,people=R,t0=t0),open(pre+'.json','w')); print(q,len(ks),'pictures',round(time.time()-T),'s',flush=True)
