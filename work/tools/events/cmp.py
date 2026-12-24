import json,sys,math,glob
M=[m for k in 'abc' for m in json.load(open(f'/tmp/claude-0/s/484449096625/scratchpad/ev/{k}/marks.json'))]; O={}
for f in sys.argv[1:]: O.update(json.load(open(f)))
def pl(k,t):
    p=k['points']; q=min(p,key=lambda p:abs(p['t']-t)); return q if abs(q['t']-t)<.6 else None
def who(o,xy,t,off=None):
    if not xy or t is None: return None
    c=[(math.hypot((q['x']-xy[0])*16/9,q['y']-xy[1]),i) for i,k in enumerate(o['tracks']) if (off is None or k['offence']==off) for q in [pl(k,t)] if q]; return min(c) if c else None
n=dict(passer=[0,0],throw=[0,0],catch=[0,0],target=[0,0],result=[0,0],all=[0,0])
for w,o in sorted(O.items(),key=lambda q:float(q[0])):
    m=[m for m in M if abs(m['start']-float(w))<1.6]
    if not m: print(w,'no marks'); continue
    m=m[0]
    if 'tracks' not in o: print(w,'NO REPLAY',o); continue
    b=o.get('ball') or {}; pa=next((i for i,k in enumerate(o['tracks']) if k.get('passer')),None); ta=next((i for i,k in enumerate(o['tracks']) if k.get('target')),None)
    d=lambda a,b:'-' if a is None and b is None else f'{a}->{b}' if a is None or b is None else f'{b-a:+.2f}'
    P=who(o,m['passer'],m['throw'] or m['snap']+1,True); T=who(o,m['catcher'],m['catch'],True if m['result']=='complete' else None);
    def tie(a,i,xy,t):
        if a is None or i is None or a[1]==i: return a
        q=pl(o['tracks'][i],t); return (a[0],i) if q and math.hypot((q['x']-xy[0])*16/9,q['y']-xy[1])<a[0]+.03 and o['tracks'][i]['offence']==o['tracks'][a[1]]['offence'] else a
    P=tie(P,pa,m['passer'],m['throw'] or m['snap']+1); T=tie(T,ta,m['catcher'],m['catch']); R={'run':'run','sack':'sack'}.get(m['result'],m['result'])
    ok=dict(passer=P and P[1]==pa,throw=(m['throw'] is None and b.get('throw') is None) or (m['throw'] and b.get('throw') and abs(m['throw']-b['throw'])<.3),catch=(m['catch'] is None and b.get('catch') is None) or (m['catch'] and b.get('catch') and abs(m['catch']-b['catch'])<.35),target=(T is None and ta is None) or (T is not None and T[1]==ta),result=R==b.get('result') or (R in('sack','run') and not b.get('result')))
    ok['all']=all(ok.values())
    for k in n: n[k][0]+=bool(ok[k]); n[k][1]+=1
    print(f"{w:>6} {'OK ' if ok['all'] else 'BAD'} throw {d(m['throw'],b.get('throw')):>14} catch {d(m['catch'],b.get('catch')):>14} result {R}/{b.get('result')} passer {'ok' if ok['passer'] else (P,pa)} target {'ok' if ok['target'] else (T and (round(T[0],3),T[1]),ta)} end {m['end']} {m['end_kind']} ours {o['end']:.1f} n {len(o['tracks'])} {o['doubts']} | {str(m.get('extra') or '')[:70]} ")
print({k:f'{a}/{b}' for k,(a,b) in n.items()})
