import { useState } from 'preact/hooks';
import { practicePlan } from '../core/coach';
import { allInfos } from '../core/export';
import { Seg } from './bits';
import { Icon } from './icons';
import { href, useStore } from './store';

/** The part played like a real game stands out from the drills. */
const game1 = (name: string) => name.startsWith('Live');

export function Practice() {
  const proj = useStore(), [min, setMin] = useState('60'), [game, setGame] = useState(''), infos = allInfos(proj, game || undefined);
  if (!infos.length) return <><div class="top"><h1>Practice plan</h1></div><div class="panel empty"><h2>Your plan builds itself from your plays</h2><p>Tag some plays first. The app then picks drills for what the film shows.</p><a class="btn go" href={href('film')}>Go to the film room</a></div></>;
  const plan = practicePlan(proj, infos, Number(min)); let at = 0;
  return (
    <>
      <div class="top"><div><h1>Practice plan</h1><p class="muted">Built from {infos.length} plays. Change anything you like: you know your players best.</p></div><div class="row noprint"><Seg label="Length" value={min} options={[['45', '45 min'], ['60', '60 min'], ['90', '90 min']]} onChange={setMin} /><select class="in" style="width:auto" aria-label="Based on" value={game} onChange={(e) => setGame(e.currentTarget.value)}><option value="">Based on all games</option>{proj.games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select><button class="btn go" data-tour="print" onClick={() => print()}><Icon n="print" s={18} />Print</button></div></div>
      <nav class="clockbar noprint" aria-label="Parts of the practice">{plan.map((b, i) => <a key={b.name} class={game1(b.name) ? 'game' : ''} href="#part" style={`flex:${b.minutes} 1 0`} title={`${b.name}, ${b.minutes} minutes`} onClick={(e) => { e.preventDefault(); document.getElementById(`part${i}`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }}>{b.name}</a>)}</nav>
      <div class="plan">{plan.map((b, i) => { const from = at; at += b.minutes; return (<>
        <div class="when num" key={`w${b.name}`}><b>{from}</b><span class="small muted">to {at} min</span></div>
        <div key={b.name} id={`part${i}`} class={`panel ${game1(b.name) ? 'game' : ''}`}><div class="row between"><h3>{b.name}</h3><span class="chip num">{b.minutes} minutes</span></div><p>{b.how}</p><p class="small muted"><b>Why:</b> {b.reason}</p>{b.players.length > 0 && <div class="row small"><span class="muted">Especially for</span>{b.players.map((n) => <span class="chip" key={n}>{n}</span>)}</div>}</div></>); })}</div>
    </>
  );
}
