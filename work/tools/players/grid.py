"""grid.py : coarse settings for link.py, chosen on d1-d3 only (right line %), then shown on d4, d5, s1 (which had no part in the choice)."""
import runpy,sys,json,itertools,os,time; from common import *; import evaltrack,reid
SP={'d1':[27.5,32.6],'d2':[108.5,117.],'d3':[193.5,201.9]}; NET=reid.Dino()
def go(p,mode,**k):
    sys.argv=['link.py',p,f'runs/halves_{p}',mode]+[f'{a}={v}' for a,v in k.items()]; so=sys.stdout; sys.stdout=open(os.devnull,'w')
    try: runpy.run_path(HERE+'link.py',init_globals={'NET':NET})
    finally: sys.stdout=so
    return evaltrack.score(p,evaltrack.load(p,f'runs/halves_{p}.link_{mode}.json','paths'),SP.get(p) or span(p),verbose=False)
def span(p):
    t=json.load(open(f'runs/halves_{p}.json'))['t']; return [t[0],t[-1]]
def total(R): m=sum(r['marked'] for r in R); return round(sum(r['right_line_pct']*r['marked'] for r in R)/m,1),round(sum(r['found_pct']*r['marked'] for r in R)/m,1),sum(r['switches'] for r in R)
def app(p,k): return evaltrack.score(p,evaltrack.load(p,f'runs/halves_{p}.out.json',k),SP.get(p) or span(p),verbose=False)
if __name__=='__main__':
    import subprocess; os.chdir(HERE); log=open('out/grid.log','w',buffering=1); say=lambda *a:print(*a,file=log); best={}; say('started',time.strftime('%T'))
    for k in ('app','paths'): say('app',k,total([app(p,k) for p in ('d1','d2','d3')]))
    for mode,looks in (('nolook',[0]),('look',[8,20])):
        for margin,look in itertools.product((.04,.1),looks):
            K=dict(margin=margin,none=9,look=look,sig=.45); t=time.time(); R=[go(p,mode,**K) for p in ('d1','d2','d3')]; T=total(R); say(mode,K,'right line %, found %, switches',T,[float(r['right_line_pct']) for r in R],f'{time.time()-t:.0f}s')
            if mode not in best or (T[0],-T[2])>best[mode][0]: best[mode]=((T[0],-T[2]),K)
    say('best',best); json.dump({k:v[1] for k,v in best.items()},open('out/grid_best.json','w')); S={}
    for p in ('d4','d5','s1'):
        a=subprocess.run([sys.executable,'app/prep.py',p,f'out/dense_small_halves_{p}.json',f'runs/halves_{p}','2','.2'],capture_output=True,text=True); b=subprocess.run(['node','app/run.mjs',f'runs/halves_{p}',f'runs/halves_{p}.out.json'],capture_output=True,text=True); say(p,b.stdout.strip()[-120:],b.stderr.strip()[-200:])
        for n,f in (('app finished',lambda:app(p,'app')),('app raw paths',lambda:app(p,'paths')),('link nolook',lambda:go(p,'nolook',**best['nolook'][1])),('link look',lambda:go(p,'look',**best['look'][1]))):
            try: r=f()
            except Exception as e: say(p,n,'failed',repr(e)); continue
            S.setdefault(n,[]).append(r); say(p,n,{k:float(v) for k,v in r.items() if v is not None})
    for n,R in S.items(): say('all three',n,'right line %, found %, switches',total(R))
    say('end',time.strftime('%T'))
