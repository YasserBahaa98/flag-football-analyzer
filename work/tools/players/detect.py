"""detect.py setup[,setup..] [plays] : runs a detector set-up on every half second of the tuning plays. Output out/det_<setup>.json : {play:{k:[[x0,y0,x1,y1,score],..]}} before joining doubles is done with common.nms."""
import sys,json,time,os; import numpy as np,cv2,onnxruntime as ort
from common import *
M,D=np.array([.485,.456,.406],np.float32),np.array([.229,.224,.225],np.float32)
W=int(round(1280*.56)); HALVES=[(0,0,W,720),(1280-W,0,W,720)]; WHOLE=[(0,0,1280,720)]
SIX=[(0,0,512,432),(384,0,512,432),(768,0,512,432),(0,288,512,432),(384,288,512,432),(768,288,512,432)]
THREE=[(0,0,560,720),(360,0,560,720),(720,0,560,720)]
SM=S+'models/small_model.onnx'; mo=lambda n:HERE+f'models/{n}/model.onnx'
#        file, size, tiles, person class, uses normalising
SET=dict(small_halves=(SM,512,HALVES,1,1),small_six=(SM,512,SIX,1,1),medium_halves=(mo('rfm'),576,HALVES,1,1),large_halves=(mo('rfl'),704,HALVES,1,1),large_whole=(mo('rfl'),704,WHOLE,1,1),large_six=(mo('rfl'),704,SIX,1,1),
 dfx_halves=(mo('dfx'),640,HALVES,0,0),dfl_halves=(mo('dfl'),640,HALVES,0,0),dfx_six=(mo('dfx'),640,SIX,0,0),seg2_halves=(mo('seg2'),768,HALVES,1,1),segl_halves=(mo('segl'),504,HALVES,1,1),medium_six=(mo('rfm'),576,SIX,1,1),small_three=(SM,512,THREE,1,1),
 small_wide=(SM,(704,1280),WHOLE,1,1),medium_wide=(mo('rfm'),(704,1280),WHOLE,1,1),small_wide2=(SM,(1024,1792),WHOLE,1,1),small_halves704=(SM,704,HALVES,1,1))
def session(f,threads=2):
    so=ort.SessionOptions(); so.log_severity_level=3; so.intra_op_num_threads=threads; return ort.InferenceSession(f,so,providers=['CPUExecutionProvider'])
def look(net,im,tile,size,cls,norm,thr=.05):
    x0,y0,w,h=tile; H,W2=(size,size) if isinstance(size,int) else size; c=cv2.resize(im[y0:y0+h,x0:x0+w],(W2,H),interpolation=cv2.INTER_AREA if W2<w else cv2.INTER_LINEAR)[...,::-1].astype(np.float32)/255
    if norm: c=(c-M)/D
    names=[o.name for o in net.get_outputs()]; o=dict(zip(names,net.run(None,{net.get_inputs()[0].name:c.transpose(2,0,1)[None].astype(np.float32)}))); bx=o['pred_boxes'][0]; s=1/(1+np.exp(-o['logits'][0][:,cls])); L=[]
    for j in np.where(s>=thr)[0]:
        cx,cy,bw,bh=map(float,bx[j]); q=[x0+(cx-bw/2)*w,y0+(cy-bh/2)*h,x0+(cx+bw/2)*w,y0+(cy+bh/2)*h]
        if (x0>0 and q[0]<x0+3) or (x0+w<1280 and q[2]>x0+w-3) or (y0>0 and q[1]<y0+3) or (y0+h<720 and q[3]>y0+h-3): continue   # cut by an inner edge: the neighbour tile shows it whole
        L.append([round(v,1) for v in q]+[round(float(s[j]),3)])
    return L
if __name__=='__main__':
    for name in sys.argv[1].split(','):
        f,size,tiles,cls,norm=SET[name]; net=session(f); out={}; ms=[]; pl=sys.argv[2].split(',') if len(sys.argv)>2 else list(PLAYS); fo=HERE+f'out/det_{name}.json'
        if os.path.exists(fo): out=json.load(open(fo))
        for p in pl:
            if p in out: continue
            a,b=PLAYS[p]; R={}
            for i in range(int((b-a)*2)+1):
                k=kof(p,a+i*.5); im=pic(p,k)
                if im is None: break
                L=[]
                for t in tiles: t0=time.time(); L+=look(net,im,t,size,cls,norm); ms.append(time.time()-t0)
                R[k]=L
            out[p]=R; json.dump(out,open(fo,'w'))
        print(name,'looks per picture',len(tiles),'ms per look',round(1000*float(np.median(ms))) if ms else '-',flush=True)
