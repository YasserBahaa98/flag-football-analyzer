# free-standing American footballs from Open Images -> small pictures with an alpha channel (GrabCut) in web/cut/
import json; from lib import *; from oilist import *
cv2.setNumThreads(1); B=json.load(open(W+'web/oi_boxes.json')); os.makedirs(W+'web/cut',exist_ok=True); I=[]
for i in FREE:
    b=B[i]; im=cv2.imread(W+f"web/oiimg/{b['k']}.jpg"); x0,y0,x1,y1=[b[k] for k in ('x0','y0','x1','y1')]; s=max(x1-x0,y1-y0); k=min(1,120/s); r=.25*s; X0,Y0=int(max(0,x0-r)),int(max(0,y0-r)); c=im[Y0:int(y1+r),X0:int(x1+r)]
    c=cv2.resize(c,None,fx=k,fy=k,interpolation=cv2.INTER_AREA); R=(int((x0-X0)*k),int((y0-Y0)*k),max(4,int((x1-x0)*k)),max(4,int((y1-y0)*k))); m=np.zeros(c.shape[:2],np.uint8)
    try: cv2.grabCut(c,m,R,np.zeros((1,65)),np.zeros((1,65)),6,cv2.GC_INIT_WITH_RECT)
    except Exception as e: print(i,e); continue
    a=((m==1)|(m==3)).astype(np.uint8); a=cv2.morphologyEx(a,cv2.MORPH_OPEN,np.ones((3,3))); n,l,st,_=cv2.connectedComponentsWithStats(a)
    if n<2: continue
    q=1+np.argmax(st[1:,4]); h=cv2.convexHull(np.argwhere(l==q)[:,::-1].astype(np.int32)); a=np.zeros_like(a); cv2.fillConvexPoly(a,h,1); fill=a.sum()/(R[2]*R[3]); 
    if fill<.45: print('skip',i,round(fill,2)); continue
    al=cv2.GaussianBlur(a.astype(np.float32),(0,0),.8); cv2.imwrite(W+f'web/cut/{i}.png',np.dstack([c,(al*255).astype(np.uint8)])); v=(c*al[...,None]+np.array([200,60,200])*(1-al[...,None])).astype(np.uint8); I.append(cv2.resize(v,(120,120)))
while len(I)%12: I.append(I[0]*0)
cv2.imwrite(W+'sheets/cut.jpg',np.vstack([np.hstack(I[r:r+12]) for r in range(0,len(I),12)])); print(len(os.listdir(W+'web/cut')))
