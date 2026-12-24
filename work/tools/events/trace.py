P='/home/user/flag-football-analyzer/.dbg/src/auto/make.ts'; s=open(P).read()
a="const r = readPlay(paths,"; assert a in s
s=s.replace(a,"(globalThis as any).PATHS = paths; const r = readPlay(paths,"); s=s.replace("const dir: 1 | -1 = r.down","(globalThis as any).R = r; const dir: 1 | -1 = r.down"); open(P,'w').write(s)
