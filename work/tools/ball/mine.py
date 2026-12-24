# mine.py weights: the strongest spots of the present network in the Taunton crops -> web/mine.json and numbered sheets (biggest score first, one per crop source) to tell real balls from false ones by eye
import sys,torch,json; from lib import *; from net import *
torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS','1'))); cv2.setNumThreads(1); m=BallNet(); m.load_state_dict(torch.load(W+sys.argv[1],weights_only=True)); m.eval(); C=np.load(W+'web/clips.npy',mmap_mode='r'); src=json.load(open(W+'web/clips_src.json')); O=[]
for a in range(0,len(src),32):
    c=np.array(C[a:min(a+32,len(src))]); x=torch.from_numpy(c[...,::-1].transpose(0,1,4,2,3).reshape(len(c),9,176,176).copy()).float()/255
    with torch.no_grad(): z=torch.sigmoid(m(x))[:,0].numpy()
    for i,h in enumerate(z):
        d=cv2.dilate(h,np.ones((9,9)))
        for y,xx in zip(*np.where((h>=d)&(h>.35))):
            s=src[a+i]; X,Y=xx*2+1,y*2+1; O.append(dict(c=a+i,x=int(X),y=int(Y),s=round(float(h[y,xx]),3),n=s['n'],u=s['cx']+(X-88)/s['k'],v=s['cy']+(Y-88)/s['k'],k=s['k']))
O.sort(key=lambda q:-q['s']); json.dump(O,open(W+'web/mine.json','w')); print(len(O),'spots',flush=True)
# spots of the same triplet at the same place in the full picture are one question
G=[]
for i,q in enumerate(O):
    for g in G:
        if g['n']==q['n'] and abs(g['u']-q['u'])<14 and abs(g['v']-q['v'])<14: g['m'].append(i); break
    else: G.append(dict(n=q['n'],u=q['u'],v=q['v'],s=q['s'],m=[i]))
json.dump(G,open(W+'web/mine_groups.json','w')); print(len(G),'places'); T=W+'web/trip/'; P=[]; full={}
for j,g in enumerate(G[:720]):
    im=cv2.imread(T+g['n']+'_1.jpg'); u,v=int(g['u']),int(g['v']); c=cv2.copyMakeBorder(im,48,48,48,48,cv2.BORDER_CONSTANT)[max(0,v):v+96,max(0,u):u+96]; c=cv2.resize(c,(80,80),interpolation=cv2.INTER_AREA); cv2.putText(c,str(j),(1,9),0,.33,(0,0,0),2); cv2.putText(c,str(j),(1,9),0,.33,(0,255,255),1); P.append(c)
for b in range(0,len(P),360):
    q=P[b:b+360]
    while len(q)%24: q.append(q[0]*0)
    cv2.imwrite(W+f'sheets/mine{b//360}.jpg',np.vstack([np.hstack(q[r:r+24]) for r in range(0,len(q),24)]),[1,90])
