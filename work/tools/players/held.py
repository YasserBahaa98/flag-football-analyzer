"""held.py : app against link.py with the settings from grid.py, on plays that had no part in choosing them."""
import grid,json,os,evaltrack; from common import *
os.chdir(HERE); B=json.load(open('out/grid_best.json')); S={}
for p in ('d4','d5','s1'):
    for n,f in (('app finished',lambda:evaltrack.score(p,evaltrack.load(p,f'runs/halves_{p}.out.json','app'),grid.span(p),verbose=False)),('app raw paths',lambda:evaltrack.score(p,evaltrack.load(p,f'runs/halves_{p}.out.json','paths'),grid.span(p),verbose=False)),('link nolook',lambda:grid.go(p,'nolook',**B['nolook'])),('link look',lambda:grid.go(p,'look',**B['look']))):
        try: r=f()
        except Exception as e: print(p,n,'failed',repr(e)); continue
        S.setdefault(n,[]).append(r); print(p,n,{k:float(v) for k,v in r.items() if v is not None},flush=True)
for n,R in S.items(): print('all three',n,'right line %, found %, switches',grid.total(R))
