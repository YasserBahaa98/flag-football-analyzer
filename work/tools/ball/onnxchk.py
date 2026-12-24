import torch,onnxruntime as ort,onnx,sys; from lib import *; from net import *; from infer import triple,tens
torch.set_num_threads(1); f=W+(sys.argv[1] if len(sys.argv)>1 else 'models/ballnet_v0.onnx'); w=W+(sys.argv[2] if len(sys.argv)>2 else 'models/v0.pt'); m=BallNet(); m.load_state_dict(torch.load(w,weights_only=True)); m.eval()
X=[tens(triple('d2',85,np.load(W+'out/H_d2.npy'))),tens(triple('d5',110,np.load(W+'out/H_d5.npy')))]
with torch.no_grad(): Y=[torch.sigmoid(m(x)).numpy() for x in X]; Y2=[torch.sigmoid(m(x)).numpy() for x in X]
print('torch twice',max(float(np.abs(a-b).max()) for a,b in zip(Y,Y2)))
for name,lv in (('no optimising',ort.GraphOptimizationLevel.ORT_DISABLE_ALL),('basic',ort.GraphOptimizationLevel.ORT_ENABLE_BASIC),('extended',ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED),('all',ort.GraphOptimizationLevel.ORT_ENABLE_ALL)):
    o=ort.SessionOptions(); o.graph_optimization_level=lv; o.intra_op_num_threads=1; s=ort.InferenceSession(f,o,providers=['CPUExecutionProvider']); print(name,[round(float(np.abs(s.run(None,{'pictures':x.numpy()})[0]-y).max()),6) for x,y in zip(X,Y)])
with torch.backends.mkldnn.flags(enabled=False), torch.no_grad(): print('torch without mkldnn against torch',[round(float(np.abs(torch.sigmoid(m(x)).numpy()-y).max()),6) for x,y in zip(X,Y)])
import collections; g=onnx.load(f); print(collections.Counter(n.op_type for n in g.graph.node)); print([(n.op_type,[(a.name,onnx.helper.get_attribute_value(a)) for a in n.attribute]) for n in g.graph.node if n.op_type=='Resize'][:1])
