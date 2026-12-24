# pack.py ballnet.onnx out.onnx : the same network, but it takes the three pictures as whole colour points (int32, RGBA as the browser stores it), so the graphics card does the sorting out
import onnx,sys,numpy as np; from onnx import helper as h, TensorProto as T, numpy_helper as nh
m=onnx.load(sys.argv[1]); g=m.graph; old=g.input[0].name; print(old,[ (o.name) for o in g.output],m.opset_import[0].version,len(g.node))
C=lambda n,v,t=np.int32: nh.from_array(np.array(v,dtype=t),n); init=[C('p_top',16777216),C('p_64k',65536),C('p_256',256),C('p_255',255,np.float32),C('p_ax',[1],np.int64),C('p_sh',[1,9,0,0],np.int64)]
N=[h.make_node('Add',['px','p_top'],['p_v']),h.make_node('Div',['p_v','p_64k'],['p_b']),h.make_node('Mul',['p_b','p_64k'],['p_b1']),h.make_node('Sub',['p_v','p_b1'],['p_rg']),h.make_node('Div',['p_rg','p_256'],['p_g']),h.make_node('Mul',['p_g','p_256'],['p_g1']),h.make_node('Sub',['p_rg','p_g1'],['p_r'])]
for c in 'rgb': N+=[h.make_node('Cast',['p_'+c],['p_f'+c],to=T.FLOAT),h.make_node('Unsqueeze',['p_f'+c,'p_ax'],['p_u'+c])]
N+=[h.make_node('Concat',['p_ur','p_ug','p_ub'],['p_all'],axis=1),h.make_node('Div',['p_all','p_255'],['p_01']),h.make_node('Reshape',['p_01','p_sh'],[old])]
nodes=list(g.node); del g.node[:]; g.node.extend(N+nodes); g.initializer.extend(init); del g.input[:]; g.input.append(h.make_tensor_value_info('px',T.INT32,[3,'height','width']))
for v in list(g.value_info): g.value_info.remove(v)
del g.output[0].type.tensor_type.shape.dim[:]; 
for d in (1,1,'h2','w2'):
    x=g.output[0].type.tensor_type.shape.dim.add(); 
    if isinstance(d,int): x.dim_value=d
    else: x.dim_param=d
onnx.checker.check_model(m); onnx.save(m,sys.argv[2])
import onnxruntime as o; r=np.random.default_rng(1); H,W=128,192; rgb=r.integers(0,256,(3,H,W,3),dtype=np.uint8); a=np.concatenate([rgb,np.full((3,H,W,1),255,np.uint8)],3); px=a.reshape(3,-1).view(np.int32).reshape(3,H,W)
y=o.InferenceSession(sys.argv[2]).run(None,{'px':px})[0]; print(y.shape,float(y.min()),float(y.max()))
try:
    s=o.InferenceSession(sys.argv[1]); sh=s.get_inputs()[0].shape; H,W=[d if isinstance(d,int) else 128 for d in sh[2:]]; rgb=r.integers(0,256,(3,H,W,3),dtype=np.uint8); a=np.concatenate([rgb,np.full((3,H,W,1),255,np.uint8)],3); px=a.reshape(3,-1).view(np.int32).reshape(3,H,W); f=np.concatenate([q.transpose(2,0,1) for q in rgb])[None].astype(np.float32)/255
    d=s.run(None,{sh and s.get_inputs()[0].name:f})[0]-o.InferenceSession(sys.argv[2]).run(None,{'px':px})[0]; print('same as the original: largest difference',float(abs(d).max()))
except Exception as e: print('compare failed',e)
