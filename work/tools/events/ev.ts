import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { Shot } from '/home/user/flag-football-analyzer/src/auto/make'; import { onePerPerson } from '/home/user/flag-football-analyzer/src/auto/run';
// ev.ts out.json start:cut ... : finished replays of these stretches, kept in a file
const E = '/tmp/claude-0/s/484449096625/scratchpad/', D = [E + 'ends/win/', E + 'acc/win/'], field = { length: 70, width: 25, endzone: 10 }, [out, ...l] = process.argv.slice(2), O: any = {};
for (const a of l) { const [w, cut] = a.split(':'), d = D.find((k) => existsSync(`${k}w_${w}.json`) && existsSync(`${k}b_v0_${w}.json`)); if (!d) { console.log(w, 'not prepared'); continue; }
  const J = JSON.parse(readFileSync(`${d}w_${w}.json`, 'utf8')), sm = readFileSync(`${d}w_${w}.small`), bg = readFileSync(`${d}w_${w}.big`), ball = JSON.parse(readFileSync(`${d}b_v0_${w}.json`, 'utf8')).map((q: any) => ({ t: q.t, spots: q.spots.map(([x, y, s]: number[]) => ({ x, y, s })) })).filter((q: any) => q.t < +cut);
  const s = new Shot(16 / 9); for (let i = 0; i < J.t.length && J.t[i] < +cut; i++) s.add(J.t[i], { w: 480, h: 270, d: new Uint8Array(sm.subarray(i * 129600, (i + 1) * 129600)) }, onePerPerson(J.people[i]), i % 3 ? undefined : { w: 960, h: 540, d: new Uint8Array(bg.subarray((i / 3) * 518400, (i / 3 + 1) * 518400)) });
  const o: any = s.finish({ size: 5, field, ball }); O[w] = o.made ? { ...o.made, cut: +cut } : { why: o.why }; }
writeFileSync(out, JSON.stringify(O));
