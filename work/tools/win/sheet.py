"""sheet.py a out.jpg t1 t2 ... : pictures of a stretch at these times"""
import sys,json,cv2,numpy as np; O='/tmp/claude-0/s/484449096625/scratchpad/acc/win/'
a,out=sys.argv[1:3]; t0=json.load(open(O+f'w_{a}.json'))['t0']; I=[]
for t in map(float,sys.argv[3:]):
    k=round((t-t0)*25); im=cv2.imread(O+f'frames/{a}/{k:04d}.jpg')
    if im is None: continue
    im=cv2.resize(im,(800,450),interpolation=cv2.INTER_AREA); cv2.putText(im,f'{t:.2f}',(8,440),0,1,(0,255,255),2); I.append(im)
if len(I)%2: I.append(np.zeros_like(I[0]))
cv2.imwrite(out,np.vstack([np.hstack(I[i:i+2]) for i in range(0,len(I),2)]))
