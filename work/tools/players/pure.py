"""pure.py : ceiling. If every piece were given to the player it follows most, which share of the marked moments would be right? (perfect joining, without mending swaps inside a piece)"""
import os,sys,runpy; from common import *; import evaltrack,grid
os.chdir(HERE); S={}
def add(n,p,r): S.setdefault(n,[]).append(r)
def pieces(p,m):
    sys.argv=['link.py',p,f'runs/halves_{p}','nolook','none=0',f'margin={m}']; so=sys.stdout; sys.stdout=open(os.devnull,'w')
    try: runpy.run_path('link.py')
    finally: sys.stdout=so
    return evaltrack.load(p,f'runs/halves_{p}.link_nolook.json','paths')
for p in ('d1','d2','d3','d4','d5','s1'):
    sp=grid.SP.get(p) or grid.span(p)
    for n,T in (('app finished',evaltrack.load(p,f'runs/halves_{p}.out.json','app')),('app raw paths',evaltrack.load(p,f'runs/halves_{p}.out.json','paths')),('sure pieces .1',pieces(p,.1)),('sure pieces .17',pieces(p,.17))): add(n,p,evaltrack.score(p,T,sp,verbose=False))
for n,R in S.items():
    m=sum(r['marked'] for r in R); f=lambda k:round(sum(r[k]*r['marked'] for r in R)/m,1); print(n,'marked',m,'| right line',float(f('right_line_pct')),'| ceiling with perfect joining',float(f('pure_pct')),'| found',float(f('found_pct')),'| per play ceiling',[float(r['pure_pct']) for r in R],'right line',[float(r['right_line_pct']) for r in R])
