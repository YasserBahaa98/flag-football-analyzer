# contact sheet: cs.py play t0 step n cols x0,y0,x1,y1 scale out
import sys; from lib import *
p=sys.argv[1]; t0,st=float(sys.argv[2]),float(sys.argv[3]); n,c=int(sys.argv[4]),int(sys.argv[5]); b=[int(v) for v in sys.argv[6].split(',')]; k=float(sys.argv[7]); I=[]
for j in range(n):
    t=t0+j*st; i=idx(p,t)
    if i<0 or i>=nfr(p): continue
    v=cv2.resize(img(p,i)[b[1]:b[3],b[0]:b[2]],None,fx=k,fy=k,interpolation=cv2.INTER_CUBIC); cv2.putText(v,f'{tof(p,i):.2f}',(4,16),0,.5,(0,0,0),3); cv2.putText(v,f'{tof(p,i):.2f}',(4,16),0,.5,(0,255,255),1); I.append(v)
while len(I)%c: I.append(np.zeros_like(I[0]))
cv2.imwrite(sys.argv[8],np.vstack([np.hstack(I[r:r+c]) for r in range(0,len(I),c)]),[1,88])
