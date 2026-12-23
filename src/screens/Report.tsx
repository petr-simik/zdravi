import { useState } from 'react';
import { useTable } from '../lib/store';
import { Day, Exercise, Habit, Metric, Phase, Session, Workout, addDays, endedPhase, today } from '../lib/model';
import { Restriction } from '../lib/health';
import { buildSummary } from '../lib/summary';
import { useUnlocked } from '../lib/lock';
import { Icon } from '../ui';

// Souhrn období jako text ke zkopírování (třeba do chatu s Claudem nebo pro trenéra).
export default function Report() {
  const phases = useTable<Phase>('phases');
  const data = {
    days: useTable<Day>('days'), sessions: useTable<Session>('sessions'), workouts: useTable<Workout>('workouts'),
    exercises: useTable<Exercise>('exercises'), metrics: useTable<Metric>('metrics'),
    habits: [...useTable<Habit>('habits')].sort((a, b) => a.order - b.order), phases,
    restrictions: useTable<Restriction>('restrictions'),
  };
  const unlocked = useUnlocked();
  // Období: posledních N dní, nebo celá fáze (i ta, co už skončila).
  const started = phases.filter((p) => p.start <= today()).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 2);
  const [len, setLen] = useState<number | string>(endedPhase(phases)?.id ?? 14);
  const [health, setHealth] = useState(false);
  const [msg, setMsg] = useState('');
  const phase = started.find((p) => p.id === len);
  const from = phase ? phase.start : addDays(today(), 1 - (Number(len) || 14));
  const to = phase && phase.end < today() ? phase.end : today();
  const text = buildSummary(data, from, to, health && unlocked);
  const opts: [number | string, string][] = [[14, '14 dní'], [28, '4 týdny'], ...started.map((p): [string, string] => [p.id, 'Celá ' + p.name.toLowerCase()])];

  return (
    <>
      <a className="back" href="#/metriky"><Icon n="back" size={20} /> Metriky</a>
      <header className="top">
        <div>
          <h1 className="plain">Souhrn</h1>
          <p className="sub">Čísla ze zápisů jako text. Zkopíruj je do chatu nebo pošli.</p>
        </div>
      </header>
      <div className="chips">
        {opts.map(([v, l]) => <button key={l} className="chip" aria-pressed={len === v} onClick={() => { setLen(v); setMsg(''); }}>{l}</button>)}
      </div>
      <button className={'row pick' + (health && unlocked ? ' is-done' : '')} role="checkbox" aria-checked={health && unlocked} disabled={!unlocked}
        onClick={() => { setHealth(!health); setMsg(''); }}>
        <span className="box"><Icon n={unlocked ? 'check' : 'lock'} size={18} /></span>
        <span className="grow">
          <span className="t">Přidat příznaky, poznámky a omezení</span>
          <span className="d">{unlocked ? 'Zdravotní údaje. Zvaž, komu je posíláš.' : 'Nejdřív odemkni záložku Zdraví.'}</span>
        </span>
      </button>
      <pre className="card report-t">{text}</pre>
      <div className="btns" style={{ marginTop: 12 }}>
        <button className="btn pri" style={{ flex: 1 }} onClick={() => navigator.clipboard.writeText(text).then(() => setMsg('Zkopírováno.'), () => setMsg('Kopírování se nepovedlo. Podrž prst na textu a zkopíruj ho ručně.'))}>Zkopírovat</button>
        {'share' in navigator && <button className="btn" onClick={() => navigator.share({ text }).catch(() => {})}>Poslat</button>}
      </div>
      {msg && <p role="status" className="small" style={{ marginTop: 10 }}>{msg}</p>}
    </>
  );
}
