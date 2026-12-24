# export.py weights.pt out.onnx: one file with the brightness step in front and the sigmoid behind, checked against torch
import sys,torch,onnxruntime as ort; from lib import *; from net import *; from infer import triple,tens
class X(nn.Module):
    def __init__(s,m): super().__init__(); s.m=m
    def forward(s,x): return torch.sigmoid(s.m(x))
torch.set_num_threads(1); m=BallNet(); m.load_state_dict(torch.load(W+sys.argv[1],weights_only=True)); m=X(m).eval(); H=np.load(W+'out/H_d2.npy'); x=tens(triple('d2',85,H)); torch.onnx.export(m,(x,),W+sys.argv[2],input_names=['pictures'],output_names=['heat'],opset_version=17,dynamo=False)
s=ort.InferenceSession(W+sys.argv[2],providers=['CPUExecutionProvider']); y=s.run(None,{'pictures':x.numpy()})[0]
with torch.no_grad(): print([(i.name,i.shape,i.type) for i in s.get_inputs()+s.get_outputs()],'largest difference',float(np.abs(y-m(x).numpy()).max()),os.path.getsize(W+sys.argv[2])/1e6,'MB')
