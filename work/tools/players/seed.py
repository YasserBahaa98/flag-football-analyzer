"""seed.py play time name=index,... end_time : takes seed boxes from truth/cand2 (numbers as in tools/sheet.py) into seeds.json"""
import sys,json,os; from common import *
play,t,ms,end=sys.argv[1],float(sys.argv[2]),sys.argv[3],float(sys.argv[4]); f=HERE+'seeds.json'; J=json.load(open(f)) if os.path.exists(f) else {}
r=min(json.load(open(f'{ACC}truth/cand2/{play}.json')),key=lambda q:abs(q['t']-t)); B={}
for m in ms.split(','): n,i=m.split('='); q=r['people'][int(i)]; B[n]=[q['x'],q['y'],q['x']+q['w'],q['y']+q['h']]
J[play]=dict(k=kof(play,t),end=min(kof(play,end),len(os.listdir(HERE+'frames/'+play))-1),boxes=B); json.dump(J,open(f,'w'),indent=1); print(J[play])
