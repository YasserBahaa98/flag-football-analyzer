"""exp.py weights.pt out.onnx out16.onnx: puts new weights into the live file, whose shape graphics cards handle well"""
import sys; sys.path.insert(0,'/tmp/claude-0/s/484449096625/scratchpad/acc/work/ball'); import torch,onnx,numpy as np,io,onnxruntime as ort; from onnx import numpy_helper as NH; from net import *
class X(nn.Module):
    def __init__(s,m): super().__init__(); s.m=m
    def forward(s,x): return torch.sigmoid(s.m(x))
m=BallNet(); m.load_state_dict(torch.load(sys.argv[1],weights_only=True)); m=X(m).eval(); x=torch.rand(1,9,720,1280); b=io.BytesIO(); torch.onnx.export(m,(x,),b,input_names=['pictures'],output_names=['heat'],opset_version=17,dynamo=False); new=onnx.load_from_string(b.getvalue())
def convs(g): return [n for n in g.graph.node if n.op_type=='Conv']
R='/home/user/flag-football-analyzer/src/ball/'
for f,o in ((R+'ball.onnx',sys.argv[2]),(R+'ball16.onnx',sys.argv[3])):
    old=onnx.load(f); A=convs(new); B=convs(old); I={i.name:i for i in old.graph.initializer}; J={i.name:NH.to_array(i) for i in new.graph.initializer}; print(len(A),len(B),[n.op_type for n in old.graph.node][:12],[i.name for i in old.graph.input])
    B=B[len(B)-len(A):]
    for a,b2 in zip(A,B):
        assert len(a.input)==len(b2.input)
        for p,q in zip(a.input[1:],b2.input[1:]):
            v=J[p]; w=NH.to_array(I[q])
            if v.shape!=w.shape:
                print('reshaped',v.shape,w.shape,'empty channels',[c for c in range(w.shape[1]) if not w[:,c].any()]); z=np.zeros_like(w); e=[c for c in range(w.shape[1]) if w[:,c].any()]; assert len(e)==9; z[:,e]=v; v=z
            I[q].CopyFrom(NH.from_array(v.astype(w.dtype),q))
    onnx.save(old,o)
px=np.random.default_rng(1).integers(0,256,(3,720,1280,4),np.uint8); px[...,3]=255; t=torch.from_numpy(np.concatenate([p[...,:3] for p in px],2).transpose(2,0,1)[None].astype(np.float32)/255)
with torch.no_grad(): y=m(t).numpy()
for o in sys.argv[2:4]:
    s=ort.InferenceSession(o,providers=['CPUExecutionProvider']); z=s.run(None,{'px':px.reshape(3,-1).view(np.int32).reshape(3,720,1280)})[0]; print(o[-12:],'largest difference',np.abs(z.astype(np.float32)-y).max())
