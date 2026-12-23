import { useMemo, useRef, useState } from 'preact/hooks';
import { allInfos, forClaude, fromBackup, playersCsv, playsCsv, toBackup } from '../core/export';
import { download } from './bits';
import { Icon, type IconName } from './icons';
import { playerReport, teamReport } from './report';
import { edit, getSaveState, go, replaceProject, useStore } from './store';

const QUESTIONS = ['What are the three most useful things for us to practise next, and why?', 'What patterns do you see in the plays that failed?', 'Suggest three new plays that build on what already works for us.', 'Which player match-ups should we look for in our next game?'];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';

const Head = ({ n, children }: { n: IconName; children: string }) => <h2 class="row" style="gap:9px;color:var(--ink)"><span style="color:var(--turf)"><Icon n={n} s={24} /></span>{children}</h2>;

export function Share({ q }: { q: URLSearchParams }) {
  const proj = useStore(), [who, setWho] = useState(q.get('player') ?? 'team'), [game, setGame] = useState(''), [note, setNote] = useState(''), [ask, setAsk] = useState(QUESTIONS[0]), [names, setNames] = useState(false), [copied, setCopied] = useState(''), [err, setErr] = useState(''), file = useRef<HTMLInputElement>(null);
  const infos = allInfos(proj, game || undefined), us = proj.players.filter((p) => p.side === 'us'), player = us.find((p) => p.id === who);
  const html = useMemo(() => (infos.length ? (player ? playerReport(proj, infos, player, note.trim()) : teamReport(proj, infos, note.trim())) : ''), [who, game, note, proj.plays.length, proj.id]);
  const text = infos.length ? forClaude(proj, infos, ask, player?.id, !names) : '';
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied('Copied. Paste it into a Claude chat.'); } catch { setCopied('Your browser blocked copying. Open "See exactly what is copied" and copy it by hand.'); } };
  const restore = async (f?: File) => { if (!f) return; try { const p = fromBackup(await f.text()); if (proj.id === 'team' && (proj.games.length || proj.players.length) && !confirm('Replace everything in your team with this backup? Download a backup first if you want to keep what is here now.')) return; replaceProject(p); go('home'); } catch (e) { setErr((e as Error).message); } };
  return (
    <>
      <div class="top"><div><h1>Share and save</h1><p class="muted">Send reports, ask for ideas and keep your work safe.</p></div></div>
      <div class="split">
        <section class="panel stack"><Head n="share">Report for a phone</Head><p>Makes one file you can send by message or email. It opens in any browser, even offline.</p>
          <div class="grid2" data-tour="report"><label class="f">For<select value={who} onChange={(e) => setWho(e.currentTarget.value)}><option value="team">The whole team</option>{us.map((p) => <option key={p.id} value={p.id}>{p.number ? `#${p.number} ` : ''}{p.name}</option>)}</select></label><label class="f">Games<select value={game} onChange={(e) => setGame(e.currentTarget.value)}><option value="">All games</option>{proj.games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label></div>
          <label class="f">Your message (optional)<textarea rows={2} value={note} onInput={(e) => setNote(e.currentTarget.value)} /></label>
          {html ? <><div class="row" data-tour="report"><button class="btn go" onClick={() => download(`${slug(player?.name ?? proj.teamName)}-report.html`, html, 'text/html')}>Download report</button></div>
            <iframe title="Report preview" srcdoc={html} sandbox="allow-scripts" style="width:390px;max-width:100%;height:640px;border:8px solid #12211c;border-radius:26px;background:#fff;justify-self:center" /></> : <p class="muted">Tag some plays first.</p>}</section>
        <div class="stack l">
          <section class="panel stack"><Head n="edit">Copy for Claude</Head><p>Copies your numbers and a question. Paste them into your own Claude chat for ideas. Nothing is sent from this app.</p>
            <label class="f">Question<select value={QUESTIONS.includes(ask) ? ask : ''} onChange={(e) => setAsk(e.currentTarget.value)}>{QUESTIONS.map((x) => <option key={x} value={x}>{x}</option>)}{!QUESTIONS.includes(ask) && <option value="">My own question</option>}</select></label><label class="f">Or write your own<input value={ask} onInput={(e) => setAsk(e.currentTarget.value)} /></label>
            <label class="check"><input type="checkbox" checked={names} onChange={(e) => setNames(e.currentTarget.checked)} />Include player names (otherwise shirt numbers only)</label>
            <div class="row"><button class="btn go" disabled={!text} onClick={copy}>Copy for Claude</button><span class="small" role="status">{copied}</span></div>{text && <details><summary>See exactly what is copied</summary><textarea class="in small" readOnly rows={10} value={text} style="margin-top:8px" /></details>}</section>
          <section class="panel stack" data-tour="backup"><Head n="shield">Backup</Head><p>Your work lives in this browser only. Download a backup after each session, and use it to move to another computer. Videos are not included.</p>
            <div class="row"><button class="btn go" onClick={() => download(`${slug(proj.teamName)}-backup-${new Date().toISOString().slice(0, 10)}.json`, toBackup(proj), 'application/json')}>Download backup</button><button class="btn" onClick={() => file.current?.click()}>Restore a backup</button><input ref={file} type="file" accept=".json,application/json" class="sr" aria-label="Choose backup file" onChange={(e) => { void restore(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></div>{err && <div class="note err" role="alert">{err}</div>}<span class="small muted">{getSaveState() === 'failed' ? 'Saving in this browser failed.' : 'Saved in this browser.'}</span></section>
          <section class="panel stack"><Head n="team">Spreadsheets</Head><div class="row"><button class="btn" disabled={!infos.length} onClick={() => download('plays.csv', `\ufeff${playsCsv(proj, infos)}`, 'text/csv')}>Plays (CSV)</button><button class="btn" disabled={!infos.length} onClick={() => download('players.csv', `\ufeff${playersCsv(proj, infos)}`, 'text/csv')}>Players (CSV)</button></div></section>
          <section class="panel stack"><Head n="tune">Team settings</Head><label class="f">Team name<input value={proj.teamName} onChange={(e) => { const v = e.currentTarget.value.trim(); if (v) edit((p) => { p.teamName = v; }); }} /></label>
            <div class="grid3">{([['length', 'Field length'], ['width', 'Width'], ['endzone', 'End zone']] as const).map(([k, l]) => <label class="f" key={k}>{l} (yd)<input type="number" min="3" max="130" value={proj.field[k]} onChange={(e) => { const v = Number(e.currentTarget.value); if (v >= 3 && v <= 130) edit((p) => { p.field[k] = v; }); }} /></label>)}</div></section>
        </div>
      </div>
    </>
  );
}
