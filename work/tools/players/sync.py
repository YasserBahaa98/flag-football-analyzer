# Which video time do the frames of cand.py really show? Compare cand.py's own frame reading with sheet.py's frame(t).
import subprocess,numpy as np,sys
sys.path.insert(0,'/tmp/claude-0/s/484449096625/scratchpad/acc/tools'); import sheet
V=sheet.S+'user/usa.mp4'
for name,a in (('d1',27.5),('s1',236.5),('d3',193.5)):
    n=6; b=subprocess.run(['ffmpeg','-v','error','-ss',str(a),'-i',V,'-vf','fps=2:round=down','-frames:v',str(n),'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout
    F=np.frombuffer(b,np.uint8).reshape(-1,720,1280,3)
    allb=subprocess.run(['ffmpeg','-v','error','-ss',str(a),'-i',V,'-frames:v','100','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout; A=np.frombuffer(allb,np.uint8).reshape(-1,720,1280,3)
    for i in range(n):
        d=[float(np.abs(F[i,::8,::8].astype(int)-A[k,::8,::8]).mean()) for k in range(len(A))]; k=int(np.argmin(d)); s=sheet.frame(a+i/2); e=[float(np.abs(s[::8,::8].astype(int)-A[k2,::8,::8]).mean()) for k2 in range(len(A))]
        print(name,'label',a+i/2,'cand frame is really',round(a+k*.04,2),'diff',round(d[k],3),'| sheet frame is',round(a+int(np.argmin(e))*.04,2))
