# RF-DETR on every picture with several ways of cutting the picture; keeps every 'sports ball' (37) box above 0.02 and people above 0.3.
# det.py model tag mode every threads plays...   mode: half | six | crop256 (2x enlarged) | whole
import sys, json, time, onnxruntime as ort; from lib import *; from marks import marks
M,D=np.array([.485,.456,.406],np.float32),np.array([.229,.224,.225],np.float32)
def tiles(mode):
    if mode=='half': return [(0,0,717,720),(563,0,717,720)]
    if mode=='six': return [(x,y,512,432) for y in (0,288) for x in (0,384,768)]
    if mode=='four': return [(x,y,512,512) for y in (60,208) for x in (0,384,768)]
    if mode=='whole': return [(0,0,1280,720)]
    if mode=='t320': return [(x,y,320,320) for y in (60,230,400) for x in (0,240,480,720,960)]
def main():
    path,tag,mode,ev,th=sys.argv[1],sys.argv[2],sys.argv[3],int(sys.argv[4]),int(sys.argv[5]); so=ort.SessionOptions(); so.log_severity_level=3; so.intra_op_num_threads=th
    net=ort.InferenceSession(path,so,providers=['CPUExecutionProvider']); sz=net.get_inputs()[0].shape[-1]; S=int(sys.argv[7]) if len(sys.argv)>7 and sys.argv[7].isdigit() else (sz if isinstance(sz,int) else 512)
    pl=[a for a in sys.argv[6:] if not a.isdigit()]
    for p in pl:
        R={}; t0=time.time(); f=W+f'out/{tag}_{p}.json'
        if os.path.exists(f): continue
        for i in (sorted(marks(p))[::max(1,-ev)] if ev<=0 else range(0,nfr(p),ev)):
            im=cv2.cvtColor(img(p,i),cv2.COLOR_BGR2RGB); B=[];P=[]
            for x0,y0,w,h in tiles(mode):
                c=cv2.resize(im[y0:y0+h,x0:x0+w],(S,S),interpolation=cv2.INTER_AREA if w>=S else cv2.INTER_CUBIC).astype(np.float32); o=net.run(None,{'pixel_values':((c/255-M)/D).transpose(2,0,1)[None]}); bx=[v for v in o if v.shape[-1]==4][0][0]; lg=1/(1+np.exp(-[v for v in o if v.shape[-1]!=4][0][0]))
                for cl,L,tq in ((37,B,.02),(1,P,.3)):
                    for k in np.where(lg[:,cl]>=tq)[0]:
                        cx,cy,bw,bh=map(float,bx[k]); L.append([round(x0+cx*w,1),round(y0+cy*h,1),round(bw*w,1),round(bh*h,1),round(float(lg[k,cl]),3)])
            R[i]=dict(ball=B,people=P)
        json.dump(R,open(f,'w')); print(tag,p,len(R),round(time.time()-t0,1),'s',flush=True)
main()
