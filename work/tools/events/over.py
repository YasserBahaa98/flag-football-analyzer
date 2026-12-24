"""over.py made.json w t0 t1 fps out.jpg : the app's players drawn over the video"""
import sys,json,cv2,numpy as np,subprocess
f,w,t0,t1,fps,out=sys.argv[1:]; o=json.load(open(f))[w]; t0,t1,fps=float(t0),float(t1),float(fps); I=[]
p=subprocess.run(['ffmpeg','-v','error','-ss',f'{max(0,round(t0*25)/25-1e-3):.4f}','-i','/tmp/claude-0/s/484449096625/scratchpad/user/usa.mp4','-frames:v',str(int((t1-t0)*25)+1),'-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True).stdout; G=np.frombuffer(p,np.uint8).reshape(-1,720,1280,3); F=[G[min(len(G)-1,round(i/fps*25))] for i in range(int((t1-t0)*fps))]; b=o.get('ball') or {}
for i,im in enumerate(F):
    im=im.copy(); t=t0+i/fps
    for n,k in enumerate(o['tracks']):
        q=min(k['points'],key=lambda p:abs(p['t']-t))
        if abs(q['t']-t)>.15: continue
        c=(0,140,255) if k['offence'] else (255,220,0); x,y=int(q['x']*1280),int(q['y']*720); s='PASS' if k.get('passer') else 'TGT' if k.get('target') else ''
        cv2.circle(im,(x,y),9,c,3 if q.get('by')!='guess' else 1); cv2.putText(im,f"{n}{s}{'?' if q.get('by')=='guess' else ''}",(x-14,y+34),0,.95,(0,0,0),6); cv2.putText(im,f"{n}{s}{'?' if q.get('by')=='guess' else ''}",(x-14,y+34),0,.95,c,2)
    e=' '.join(f'{k}' for k in ('throw','catch') if b.get(k) and abs(b[k]-t)<=.5/fps); cv2.putText(im,f'{t:.2f} {e}',(8,34),0,1.1,(0,0,0),7); cv2.putText(im,f'{t:.2f} {e}',(8,34),0,1.1,(0,255,255),2); I.append(cv2.resize(im[60:],(660,340),interpolation=cv2.INTER_AREA))
while len(I)%3: I.append(I[0]*0)
cv2.imwrite(out,np.vstack([np.hstack(I[i:i+3]) for i in range(0,len(I),3)]),[1,82])
