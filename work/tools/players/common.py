"""Shared bits. Pictures are taken by number: picture k of a play that starts at `a` is video time a + k*0.04 (same pictures as tools/sheet.py)."""
import os, json, subprocess, numpy as np, cv2
S='/tmp/claude-0/s/484449096625/scratchpad/'; ACC=S+'acc/'; HERE=ACC+'work/players/'
PLAYS=dict(d1=(27.5,35.0),d2=(107.5,117.0),d3=(193.5,202.5),d4=(313.0,322.0),d5=(477.0,486.0),s1=(236.5,246.0))   # tuning plays only
def extract(name):
    a,b=PLAYS[name]; d=f'{HERE}frames/{name}'
    if os.path.isdir(d): return
    os.makedirs(d); n=int(round((b-a)*25))+1
    p=subprocess.Popen(['ffmpeg','-v','error','-ss',str(max(0,a-1e-4)),'-i',S+'user/usa.mp4','-frames:v',str(n),'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE)
    for k in range(n):
        buf=p.stdout.read(1280*720*3)
        if len(buf)<1280*720*3: break
        cv2.imwrite(f'{d}/{k:04d}.jpg',np.frombuffer(buf,np.uint8).reshape(720,1280,3),[cv2.IMWRITE_JPEG_QUALITY,97])
def pic(name,k): return cv2.imread(f'{HERE}frames/{name}/{k:04d}.jpg')
def kof(name,t): return int(np.ceil((t-PLAYS[name][0])/0.04-1e-3))   # like sheet.frame(t)
def iou(a,b): i=max(0,min(a[2],b[2])-max(a[0],b[0]))*max(0,min(a[3],b[3])-max(a[1],b[1])); u=(a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-i; return i/u if u>0 else 0
def nms(L,thr=.55,inside=.85):
    """L: list of [x0,y0,x1,y1,s,...]"""
    out=[]
    for q in sorted(L,key=lambda q:-q[4]):
        A=(q[2]-q[0])*(q[3]-q[1]); ok=True
        for o in out:
            i=max(0,min(q[2],o[2])-max(q[0],o[0]))*max(0,min(q[3],o[3])-max(q[1],o[1])); B=(o[2]-o[0])*(o[3]-o[1])
            if i/(A+B-i+1e-9)>thr or i/(min(A,B)+1e-9)>inside: ok=False;break
        if ok: out.append(q)
    return out
if __name__=='__main__':
    for p in PLAYS: extract(p); print(p,len(os.listdir(HERE+'frames/'+p)))
