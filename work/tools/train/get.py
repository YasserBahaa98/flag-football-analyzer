"""get.py : short stretches of CC0 games -> bg/<game>_<n>.mp4, 720p, nearly lossless. The big parts are thrown away again."""
import json,urllib.request,subprocess,os,sys,time
from concurrent.futures import ThreadPoolExecutor
G=['110423-vs-wellesley','102425-vs-reading','101725-vs-woburn','112323-vs-watertown','100623-vs-lexington','112824-vs-watertown','092123-vs-westford','102723-vs-reading','091324-vs-shawsheen','092024-vs-cambridge']; P=[.14,.27,.4,.62,.78]
def meta(g):
    d=json.load(urllib.request.urlopen(f'https://archive.org/metadata/snafuinfinityfootball_{g}',timeout=40)); assert 'publicdomain/zero' in d['metadata'].get('licenseurl',''),g
    f=[(int(q['size']),q['name']) for q in d['files'] if q['name'].lower().endswith(('.ts','.mpg','.m2t','.mov'))]; return (g,*max(f)) if f else (g,0,'')
def one(a):
    g,size,name,n,p=a; out=f'bg/{g}_{n}.mp4'
    if os.path.exists(out): return
    b=int(size*p)//188*188; raw=f'bg/{g}_{n}.ts'; u=f'https://archive.org/download/snafuinfinityfootball_{g}/'+urllib.request.quote(name)
    subprocess.run(['curl','-s','-L','--retry','4','-m','240','-r',f'{b}-{b+36_000_000}','-o',raw,u])
    subprocess.run(['ffmpeg','-v','error','-y','-threads','1','-i',raw,'-map','0:v:0','-vf','yadif=deint=interlaced,scale=1280:720:flags=area','-c:v','libx264','-threads','1','-preset','veryfast','-crf','14','-an',out]); os.path.exists(raw) and os.remove(raw); print(out,os.path.getsize(out)//1000 if os.path.exists(out) else 'none','kB',flush=True)
with ThreadPoolExecutor(5) as ex: M=list(ex.map(meta,G))
for m in M: print(m,flush=True)
J=[(*m,n,p) for n,p in enumerate(P) for m in M if m[1] and m[2].lower().endswith(('.ts','.m2t','.mpg'))]
with ThreadPoolExecutor(3) as ex: list(ex.map(one,J))
print('done')
