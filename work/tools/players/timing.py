import numpy as np,time,sys; from detect import *
for n,f,size in (('small512',SM,512),('medium576',mo('rfm'),576),('large704',mo('rfl'),704),('dfine_l640',mo('dfl'),640),('dfine_x640',mo('dfx'),640),('seg_l504',mo('segl'),504),('seg_2xl768',mo('seg2'),768),('pose576',mo('pose'),576)):
    s=session(f); x=np.random.rand(1,3,size,size).astype(np.float32); s.run(None,{s.get_inputs()[0].name:x}); T=[]
    for _ in range(5): t=time.time(); o=s.run(None,{s.get_inputs()[0].name:x}); T.append(time.time()-t)
    print(n,'median ms',round(1000*np.median(T)),'best',round(1000*min(T)),[v.shape for v in o],flush=True)
