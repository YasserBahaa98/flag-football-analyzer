# crops around every ball box of the Open Images pick, numbered -> sheets/oi_*.jpg, web/oi_boxes.json
import json; from lib import *
P=json.load(open(W+'web/oi_pick.json')); B=[]
for k,v in P.items():
    im=cv2.imread(W+f'web/oiimg/{k}.jpg')
    if im is None: continue
    h,w=im.shape[:2]
    for b in v['boxes']:
        if b['c']=='/m/07qxg_' or b['group']=='1' or b['dep']=='1': continue
        x0,x1,y0,y1=b['x0']*w,b['x1']*w,b['y0']*h,b['y1']*h; s=max(x1-x0,y1-y0)
        if s<14: continue
        cx,cy=(x0+x1)/2,(y0+y1)/2; r=s*1.1; X0,Y0=int(max(0,cx-r)),int(max(0,cy-r)); c=im[Y0:int(cy+r),X0:int(cx+r)]
        B.append(dict(k=k,c=b['c'],x0=x0,y0=y0,x1=x1,y1=y1,w=w,h=h,occ=b['occ'],trunc=b['trunc'])); c=cv2.resize(c,(96,96),interpolation=cv2.INTER_AREA); cv2.putText(c,str(len(B)-1),(2,12),0,.42,(0,0,0),3); cv2.putText(c,str(len(B)-1),(2,12),0,.42,(0,255,255),1); B[-1]['_']=c
print(len(B)); n=0
for s in range(0,len(B),260):
    I=[b['_'] for b in B[s:s+260]]
    while len(I)%20: I.append(np.zeros((96,96,3),np.uint8))
    cv2.imwrite(W+f'sheets/oi_{n}.jpg',np.vstack([np.hstack(I[r:r+20]) for r in range(0,len(I),20)]),[1,85]); n+=1
json.dump([{k:v for k,v in b.items() if k!='_'} for b in B],open(W+'web/oi_boxes.json','w'))
