"""view.py play file kind out.jpg t1,t2,.. [scale] : draws followed people (their line's number at the feet) on the pictures"""
import sys; from common import *; from evaltrack import load
play,f,kind,out,ts=sys.argv[1:6]; sc=float(sys.argv[6]) if len(sys.argv)>6 else 1.; T=load(play,f,kind); I=[]
for t in map(float,ts.split(',')):
    im=pic(play,kof(play,t)); A=[]
    for i,L in T.items():
        q=min(L,key=lambda q:abs(q[0]-t))
        if abs(q[0]-t)<.05: A.append((i,q))
    X=[q[1] for _,q in A]; Y=[q[2] for _,q in A]; c=[int(max(0,min(X)-60)),int(max(0,min(Y)-130)),int(min(1280,max(X)+60)),int(min(720,max(Y)+30))]; v=cv2.resize(im[c[1]:c[3],c[0]:c[2]],None,fx=sc,fy=sc)
    for n,(i,q) in enumerate(A):
        x,y=int((q[1]-c[0])*sc),int((q[2]-c[1])*sc); col=[(0,255,255),(255,255,0),(0,255,0),(255,0,255),(0,165,255),(255,255,255),(255,120,120),(120,255,180),(180,120,255),(80,80,255)][(int(i) if str(i).isdigit() else hash(i))%10]; cv2.ellipse(v,(x,y),(int(14*sc),int(5*sc)),0,0,360,col,2 if q[4]=='ai' else 1); s=str(i); cv2.putText(v,s,(x-8,y+int(16*sc)),0,.55,(0,0,0),4); cv2.putText(v,s,(x-8,y+int(16*sc)),0,.55,col,2)
    cv2.putText(v,f'{t:.2f}',(4,16),0,.55,(0,0,0),4); cv2.putText(v,f'{t:.2f}',(4,16),0,.55,(255,255,255),1); I.append(v)
W=max(i.shape[1] for i in I); cv2.imwrite(out,np.vstack([cv2.copyMakeBorder(i,0,4,0,W-i.shape[1],cv2.BORDER_CONSTANT) for i in I]),[cv2.IMWRITE_JPEG_QUALITY,85])
