import { useState } from 'preact/hooks';
import { practicePlan } from '../core/coach';
import { allInfos } from '../core/export';
import { Seg } from './bits';
import { href, useStore } from './store';

export function Practice() {
  const proj = useStore(), [min, setMin] = useState('60'), [game, setGame] = useState(''), infos = allInfos(proj, game || undefined);
  if (!infos.length) return <><div class="top"><h1>Practice plan</h1></div><div class="panel empty"><h2>Your plan builds itself from your plays</h2><p>Tag some plays first. The app then picks drills for what the film shows.</p><a class="btn go" href={href('film')}>Go to the film room</a></div></>;
  const plan = practicePlan(proj, infos, Number(min)); let at = 0;
  return (
    <>
      <div class="top"><div><h1>Practice plan</h1><p class="muted">Built from {infos.length} plays. Change anything you like: you know your players best.</p></div><div class="row noprint"><Seg label="Length" value={min} options={[['45', '45 min'], ['60', '60 min'], ['90', '90 min']]} onChange={setMin} /><select class="in" style="width:auto" aria-label="Based on" value={game} onChange={(e) => setGame(e.currentTarget.value)}><option value="">Based on all games</option>{proj.games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select><button class="btn go" onClick={() => print()}>Print</button></div></div>
      <div class="panel" style="max-width:900px">{plan.map((b) => { const from = at; at += b.minutes; return (
        <div key={b.name} class="focus" style="grid-template-columns:104px minmax(0,1fr);gap:16px"><div class="num"><b style="font-family:var(--head);font-size:1.5rem">{from} to {at}</b><div class="small muted">{b.minutes} minutes</div></div>
          <div class="stack" style="gap:5px"><h3>{b.name}</h3><p>{b.how}</p><p class="small muted"><b>Why:</b> {b.reason}{b.players.length > 0 && <> <b>Especially for:</b> {b.players.join(', ')}.</>}</p></div></div>); })}</div>
    </>
  );
}
