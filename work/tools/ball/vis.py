from lib import *; from marks import marks
I=[]
for p in PLAYS:
    M=[(k,v) for k,v in marks(p).items() if v[0] is not None and v[2]=='air']; 
    if not M: continue
    for k,v in (M[len(M)//4],M[len(M)*3//4]):
        row=[]
        for s in (-1,0,1):
            c=cv2.copyMakeBorder(img(p,min(max(k+s,0),nfr(p)-1)),60,60,60,60,cv2.BORDER_CONSTANT); x,y=int(v[0]),int(v[1]); c=cv2.resize(c[y+10:y+110,x:x+120],None,fx=2.6,fy=2.6,interpolation=cv2.INTER_CUBIC); cv2.circle(c,(156,130),26,(0,255,255),1); cv2.putText(c,f'{p} {tof(p,k)} pic{s:+d}',(4,16),0,.5,(255,255,255),1); row.append(c)
        I.append(np.hstack(row))
cv2.imwrite('sheets/shift.jpg',np.vstack([np.hstack(I[r:r+2]) for r in range(0,len(I)//2*2,2)]))
