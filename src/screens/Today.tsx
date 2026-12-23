import { ReactNode, useState } from 'react';
import { put, uid, useTable, get, ids, Row } from '../lib/store';
import {
  Day, Habit, Metric, PARTS, Part, Phase, Session, Workout,
  DNY, DNY_KR, addDays, cz, currentPhase, dayOf, diffDays, endedPhase, num, partOf, plural, saveDay, startSession, stepTarget, weekday,
} from '../lib/model';
import { useRestrictions } from '../lib/health';
import { useUnlocked } from '../lib/lock';
import { useToday } from '../lib/useToday';
import { BACKUP_DAYS, backup, backupAge } from '../lib/backup';
import { Bar, Check, Icon, Num, Scale, go } from '../ui';
import { RestrictionBanner } from './Medical';

export function setMetric(metrics: Metric[], type: string, date: string, value: number | null) {
  const old = metrics.find((m) => m.type === type && m.date === date);
  if (value == null) {
    if (old) put('metrics', { ...old, deleted: true });
  } else put('metrics', { ...(old ?? { id: uid(), type, date }), value });
}

// Trénink dne. Když platí omezení od lékaře, trénink se nenabízí jako hlavní věc dne.
function Hero({ date, past }: { date: string; past: boolean }) {
  const workouts = [...useTable<Workout>('workouts')].sort((a, b) => a.weekday - b.weekday);
  const sessions = useTable<Session>('sessions');
  const restricted = useRestrictions('training', date).length > 0;
  const planned = workouts.find((w) => w.weekday === weekday(date));
  const open = sessions.find((s) => s.date === date && !s.finished_at);
  const done = sessions.find((s) => s.date === date && s.finished_at);
  const start = (w: Workout) => go('#/trenink/s/' + startSession(w, date).id);

  if (open)
    return (
      <div className="hero">
        <span className="letter">{open.code}</span>
        <h3>{workouts.find((w) => w.id === open.workout_id)?.name ?? 'Rozdělaný trénink'}</h3>
        <p>{plural(open.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0), 'série hotová', 'série hotové', 'sérií hotových')}</p>
        <button className="btn pri wide" onClick={() => go('#/trenink/s/' + open.id)}>Pokračovat v tréninku</button>
      </div>
    );
  if (done)
    return (
      <a className="hero rest" href={'#/trenink/s/' + done.id}>
        <span className="hero-ok"><Icon n="check" size={22} /></span>
        <span className="grow"><h3>Trénink {done.code} hotový</h3><p>Souhrn a zápis</p></span>
        <Icon n="next" size={20} />
      </a>
    );
  if (past)
    return planned && !restricted ? (
      <button className="btn ghost wide" onClick={() => start(planned)}>Zapsat trénink {planned.code} zpětně</button>
    ) : null;
  if (restricted)
    return (
      <div className="hero rest">
        <span className="grow">
          <h3>Dnes klid</h3>
          <p>{planned ? `V plánu je ${planned.code}, ale platí omezení od lékaře.` : 'Platí omezení od lékaře.'}</p>
        </span>
        {planned && <button className="btn sm ghost" onClick={() => start(planned)}>Přesto začít</button>}
      </div>
    );
  if (planned)
    return (
      <div className="hero">
        <span className="letter">{planned.code}</span>
        <h3>{planned.name}</h3>
        <p>{plural(planned.items.length, 'cvik', 'cviky', 'cviků')}{planned.optional ? ', volitelný' : ''}</p>
        <button className="btn pri wide" disabled={!planned.items.length} onClick={() => start(planned)}>Začít trénink</button>
      </div>
    );
  const monday = addDays(date, 1 - weekday(date));
  const left = workouts.filter((w) => w.items.length && w.weekday < weekday(date) && !sessions.some((s) => s.workout_id === w.id && s.date >= monday && s.date <= date));
  return (
    <div className="hero rest">
      <span className="grow">
        <h3>Dnes volno</h3>
        <p>{left.length ? 'Z tohoto týdne zbývá, kdybys chtěl:' : 'Stačí kroky a krátké pauzy od stolu.'}</p>
      </span>
      {left.map((w) => <button key={w.id} className="btn sm" aria-label={'Začít trénink ' + w.code} onClick={() => start(w)}>{w.code}</button>)}
    </div>
  );
}

function Block({ title, info, n, of, open, toggle, children }: {
  title: string; info?: string; n: number; of: number; open: boolean; toggle: () => void; children: ReactNode;
}) {
  const full = of > 0 && n >= of;
  return (
    <section className={'part' + (open ? ' open' : '')}>
      <button className="part-h" aria-expanded={open} onClick={toggle}>
        <span className="grow">
          <h2>{title}</h2>
          {info && <span className="muted small">{info}</span>}
        </span>
        {of > 0 && <span className={'tag' + (full ? ' go' : '')}>{n} z {of}</span>}
        <Icon n={open ? 'up' : 'down'} size={20} />
      </button>
      {open && <div className="part-b">{children}</div>}
    </section>
  );
}

export default function Today() {
  const { date: now, part: partNow } = useToday();
  const [sel, setSel] = useState<string | null>(null);
  const [back, setBack] = useState(0); // o kolik týdnů zpět je lišta
  const [opened, setOpened] = useState<Partial<Record<Part, boolean>>>({});
  const [saved, setSaved] = useState(false);
  const date = sel ?? now;
  const past = date !== now;

  const days = useTable<Day>('days');
  const habits = [...useTable<Habit>('habits')].sort((a, b) => a.order - b.order);
  const workouts = useTable<Workout>('workouts');
  const sessions = useTable<Session>('sessions');
  const metrics = useTable<Metric>('metrics');
  const phases = useTable<Phase>('phases');
  const supplements = [...useTable<Row>('supplements')].filter((s) => s.status !== 'paused').sort((a, b) => a.order - b.order);
  const profile = get('profiles', ids().user_id);
  const unlocked = useUnlocked();
  const noSteps = useRestrictions('steps', date).length > 0;

  const day = dayOf(days, date);
  const monday = addDays(now, 1 - weekday(now) - 7 * back);
  const phase = currentPhase(phases, date);
  const val = (type: string, d = date) => metrics.find((m) => m.type === type && m.date === d)?.value ?? null;
  const steps = val('steps');
  const target = noSteps ? undefined : stepTarget(phase, date);
  const ev = day.evening ?? {};
  const setEv = (patch: object) => saveDay(day, { evening: { ...ev, ...patch } });

  let phaseLine = '';
  if (phase && date >= phase.start && date <= phase.end)
    phaseLine = `${phase.name}, den ${diffDays(phase.start, date) + 1} z ${diffDays(phase.start, phase.end) + 1}`;
  else if (phase && date < phase.start) phaseLine = `${phase.name} začíná za ${plural(diffDays(date, phase.start), 'den', 'dny', 'dní')}`;
  const toEnd = phase && date >= phase.start ? diffDays(now, phase.end) : 99;

  const ended = endedPhase(phases, now);

  const pickDay = (d: string) => { setSel(d === now ? null : d); setOpened({}); };
  const isOpen = (p: Part) => opened[p] ?? (past || p === partNow);
  const toggle = (p: Part) => setOpened({ ...opened, [p]: !isOpen(p) });

  const hDone = (h: Habit) => (h.kind === 'count' ? ((day.habits[h.id] as number) || 0) >= (h.target ?? 1) : !!day.habits[h.id]);
  const setHabit = (id: string, v: number | boolean) => saveDay(day, { habits: { ...day.habits, [id]: v } });
  const block = (p: Part) => {
    const hs = habits.filter((h) => partOf(h) === p);
    const ss = supplements.filter((s) => partOf(s) === p);
    return {
      n: hs.filter(hDone).length + ss.filter((s) => day.supplements[s.id]).length,
      of: hs.length + ss.length,
      list: hs.length + ss.length > 0 && (
        <div className="checks">
          {hs.map((h) => {
            if (h.kind !== 'count')
              return <Check key={h.id} title={h.name} done={hDone(h)} onToggle={() => setHabit(h.id, !day.habits[h.id])} />;
            const v = (day.habits[h.id] as number) || 0;
            return (
              <div className={'row' + (hDone(h) ? ' is-done' : '')} key={h.id}>
                <span className="grow">
                  <span className="t">{h.name}</span>
                  {h.unit && <span className="d">{h.unit}</span>}
                </span>
                <span className="counter">
                  <button className="round" aria-label={h.name + ': ubrat'} disabled={!v} onClick={() => setHabit(h.id, Math.max(0, v - 1))}><Icon n="minus" size={20} /></button>
                  <output aria-live="polite">{v}<small>/{h.target}</small></output>
                  <button className="round" aria-label={h.name + ': přidat'} onClick={() => setHabit(h.id, v + 1)}><Icon n="plus" size={20} /></button>
                </span>
              </div>
            );
          })}
          {ss.map((s) => (
            <Check key={s.id} title={s.name} desc={[s.dose, s.time].filter(Boolean).join(', ')} done={!!day.supplements[s.id]}
              onToggle={() => saveDay(day, { supplements: { ...day.supplements, [s.id]: !day.supplements[s.id] } })} />
          ))}
        </div>
      ),
    };
  };
  const [rano, den, vecer] = PARTS.map(([p]) => block(p));
  const sleep = val('sleep_h');
  const age = backupAge();
  const backupDue = !past && (age == null ? days.length >= 7 : age >= BACKUP_DAYS);

  return (
    <>
      <header className="top">
        <div>
          <h1>{DNY[weekday(date) - 1]}</h1>
          <p className="sub">{cz(date)}{phaseLine && ', ' + phaseLine}</p>
        </div>
        <a className="round sos-round" href="#/karta" aria-label="Nouzová karta"><Icon n="karta" size={22} /></a>
      </header>
      <RestrictionBanner />

      <div className="week" role="group" aria-label={back ? `Týden od ${cz(monday)}` : 'Tento týden'}>
        <button className="week-a" aria-label="Předchozí týden" onClick={() => setBack(back + 1)}><Icon n="prev" size={18} /></button>
        {DNY_KR.map((d, i) => {
          const dd = addDays(monday, i);
          const w = workouts.find((x) => x.weekday === i + 1);
          const ok = sessions.find((s) => s.date === dd && s.finished_at);
          return (
            <button key={d} disabled={dd > now} aria-pressed={dd === date} aria-label={`${DNY[i]} ${cz(dd)}${ok ? ', trénink hotový' : w ? ', trénink ' + w.code : ''}`}
              className={(dd === date ? 'now ' : '') + (ok ? 'ok ' : '') + (w || ok ? '' : 'rest')} onClick={() => pickDay(dd)}>
              <b>{ok ? <Icon n="check" size={22} /> : w ? w.code : '·'}</b>
              {back ? +dd.slice(8) + '.' : d}
            </button>
          );
        })}
        <button className="week-a" aria-label="Další týden" disabled={!back} onClick={() => setBack(back - 1)}><Icon n="next" size={18} /></button>
      </div>
      {past && (
        <div className="past">
          <span className="grow">Zapisuješ zpětně do {cz(date)}</span>
          <button className="btn sm" onClick={() => { setBack(0); pickDay(now); }}>Zpět na dnešek</button>
        </div>
      )}

      <Hero date={date} past={past} />

      <Block title="Ráno" n={rano.n} of={rano.of} open={isOpen('rano')} toggle={() => toggle('rano')}
        info={sleep != null ? `spánek ${num(sleep)} h` : isOpen('rano') ? undefined : 'spánek nezapsaný'}>
        <div className="trio" key={date}>
          <label><span>Spánek</span><Num value={sleep} label="Délka spánku v hodinách" placeholder="-" range={[0, 24]} onChange={(v) => setMetric(metrics, 'sleep_h', date, v)} /><small>hodin</small></label>
          <label><span>Probuzení</span><Num value={val('wakeups')} label="Počet probuzení" placeholder="-" range={[0, 50]} onChange={(v) => setMetric(metrics, 'wakeups', date, v)} /><small>krát</small></label>
          <label><span>Váha</span><Num value={val('weight')} label="Váha v kilogramech" placeholder="-" range={[30, 300]} onChange={(v) => setMetric(metrics, 'weight', date, v)} /><small>kg, nemusí být denně</small></label>
        </div>
        <Scale label="Ranní svěžest" min={1} value={ev.fresh} ends={['rozbitý', 'odpočatý']} onChange={(v) => setEv({ fresh: v })} />
        {rano.list}
      </Block>

      <Block title="Přes den" n={den.n} of={den.of} open={isOpen('den')} toggle={() => toggle('den')}
        info={steps != null ? `${num(steps, 0)} kroků` : isOpen('den') ? undefined : 'kroky nezapsané'}>
        <div className="steps" key={date}>
          <span className="grow">
            <span className="t">Kroky</span>
            <span className="d">{target ? `cíl ${num(target)}` : noSteps ? 'cíl je vypnutý, platí omezení od lékaře' : 'z telefonu nebo hodinek'}</span>
          </span>
          <Num value={steps} label="Kroky" placeholder="-" range={[0, 200000]} onChange={(v) => setMetric(metrics, 'steps', date, v)} />
          {target && <Bar value={steps ?? 0} max={target} />}
        </div>
        {den.list}
      </Block>

      <Block title="Večer" n={vecer.n} of={vecer.of} open={isOpen('vecer')} toggle={() => toggle('vecer')}
        info={ev.mucus != null || ev.back != null || ev.neck != null ? 'příznaky zapsané' : isOpen('vecer') ? undefined : 'příznaky nezapsané'}>
        {vecer.list}
        <Scale label="Zahlenění" value={ev.mucus} onChange={(v) => setEv({ mucus: v })} />
        <Scale label="Bolest beder" value={ev.back} onChange={(v) => setEv({ back: v })} />
        <Scale label="Bolest krku" value={ev.neck} ends={['nic', 'nejhorší možné']} onChange={(v) => setEv({ neck: v })} />
        <div className="field">
          <span>Co předcházelo</span>
          <div className="chips">
            {(profile?.evening_tags ?? ['káva', 'těžké jídlo', 'pozdní večeře', 'jiné']).map((t: string) => {
              const on = ev.tags?.includes(t) ?? false;
              return (
                <button key={t} className="chip" aria-pressed={on}
                  onClick={() => setEv({ tags: on ? ev.tags!.filter((x) => x !== t) : [...(ev.tags ?? []), t] })}>{t}</button>
              );
            })}
          </div>
        </div>
        <label className="field">
          <span>Poznámka</span>
          <textarea className="inp" rows={2} value={ev.note ?? ''} onChange={(e) => setEv({ note: e.target.value })} />
        </label>
      </Block>

      {habits.length === 0 && !past && (
        <a className="btn ghost wide" href="#/vice/navyky"><Icon n="plus" size={20} /> Přidat první návyk</a>
      )}

      {!past && ended && (
        <a className="tip" href="#/metriky/souhrn">
          <span className="grow">{ended.name} skončila {cz(ended.end)} Zkopíruj si její souhrn.</span>
          <Icon n="next" size={20} />
        </a>
      )}
      {!past && toEnd >= 0 && toEnd <= 10 && (
        <a className="tip" href="#/metriky/souhrn">
          <span className="grow">{phase!.name} končí {toEnd === 0 ? 'dnes' : `za ${plural(toEnd, 'den', 'dny', 'dní')}`}. Připrav si souhrn.</span>
          <Icon n="next" size={20} />
        </a>
      )}
      {(backupDue || saved) && (
        <div className="tip">
          <span className="grow">
            {saved ? 'Záloha je hotová.' : age == null ? 'Data jsou jen v tomhle telefonu a ještě nemají zálohu.' : `Poslední záloha před ${plural(age, 'dnem', 'dny', 'dny')}.`}
          </span>
          {!saved && (unlocked
            ? <button className="btn sm" onClick={() => backup().then(setSaved)}>Zálohovat</button>
            : <a className="btn sm" href="#/zdravi">Odemknout</a>)}
        </div>
      )}
    </>
  );
}
