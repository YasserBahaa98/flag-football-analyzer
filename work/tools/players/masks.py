"""masks.py play step out.json [model=edgetam|sam2t] [from_k] [to_k] : follows the people in seeds.json with a mask model (EdgeTAM or SAM 2.1 tiny) through the play, `step` pictures at a time (2 = 12.5 per second).
Output {k:{id:[x0,y0,x1,y1,area,score, footx,footy]}} ; foot = lowest part of the mask."""
import sys,json,time; import numpy as np,torch,cv2; from common import *
torch.set_num_threads(2)
from transformers import EdgeTamVideoModel,Sam2VideoModel,Sam2VideoProcessor,Sam2ImageProcessor,Sam2VideoVideoProcessor
play,step,out=sys.argv[1],int(sys.argv[2]),sys.argv[3]; kind=sys.argv[4] if len(sys.argv)>4 else 'edgetam'
sd=json.load(open(HERE+'seeds.json'))[play]; k0=int(sys.argv[5]) if len(sys.argv)>5 else sd['k']; k1=int(sys.argv[6]) if len(sys.argv)>6 else sd['end']
if kind=='edgetam': net=EdgeTamVideoModel.from_pretrained(HERE+'models/edgetam')
else: net=Sam2VideoModel.from_pretrained(HERE+'models/sam2t')
net=net.eval(); proc=Sam2VideoProcessor.from_pretrained(HERE+('models/edgetam' if kind=='edgetam' else 'models/sam2t'))
def prep(im): x=cv2.resize(im,(1024,1024),interpolation=cv2.INTER_LINEAR)[...,::-1].astype(np.float32)/255; return torch.from_numpy(((x-[.485,.456,.406])/[.229,.224,.225]).transpose(2,0,1).astype(np.float32))[None]
ses=proc.init_video_session(inference_device='cpu'); R={}; ids=list(sd['boxes']); T=[]
with torch.inference_mode():
    for n,k in enumerate(range(k0,k1+1,step)):
        im=pic(play,k); t=time.time()
        if n==0:
            proc.add_inputs_to_inference_session(inference_session=ses,frame_idx=0,obj_ids=list(range(1,len(ids)+1)),input_boxes=[[[float(v) for v in sd['boxes'][name][:4]] for name in ids]],original_size=torch.tensor([720,1280]))   # all at once: a second call forgets the first
        o=net(inference_session=ses,frame=prep(im)[0]); m=torch.nn.functional.interpolate(o.pred_masks.float(),(720,1280),mode='bilinear',align_corners=False)[:,0].numpy(); T.append(time.time()-t); r={}
        sc=o.object_score_logits.flatten().tolist() if o.object_score_logits is not None else [9]*len(ids)
        # each pixel belongs to the person with the strongest claim
        top=m.argmax(0)
        for i,name in enumerate(ids):
            b=(m[i]>0)&(top==i); a=int(b.sum())
            if a<20: continue
            ys,xs=np.where(b); lo=np.percentile(ys,99.5); f=xs[ys>lo-3]; r[name]=[int(np.percentile(xs,1)),int(np.percentile(ys,.5)),int(np.percentile(xs,99)),int(lo),a,round(sc[i],2),float(np.median(f)),float(lo)]
        R[k]=r; json.dump(R,open(out,'w'))
        if n%10==0: print(play,k,len(r),'s per picture',round(float(np.median(T)),2),flush=True)
