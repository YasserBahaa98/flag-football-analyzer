"""dense.py setup play [step=2] : like detect.py but every `step` pictures; writes out/dense_<setup>_<play>.json {k:[boxes]}"""
import sys; from detect import *
name,play=sys.argv[1:3]; step=int(sys.argv[3]) if len(sys.argv)>3 else 2; f,size,tiles,cls,norm=SET[name]; net=session(f); R={}; sd=json.load(open(HERE+'seeds.json')).get(play,{}); k1=min(len(os.listdir(HERE+'frames/'+play))-1,sd.get('end',999)); T=[]
for k in range(sd.get('k',0)//step*step,k1+1,step):
    im=pic(play,k); L=[]
    for t in tiles: t0=time.time(); L+=look(net,im,t,size,cls,norm,.1); T.append(time.time()-t0)
    R[k]=L
json.dump(R,open(HERE+f'out/dense_{name}_{play}.json','w')); print(name,play,len(R),'ms per look',round(1000*float(np.median(T))),flush=True)
