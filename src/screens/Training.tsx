import { useEffect, useRef, useState } from 'react';
import { get, ids, put, remove, uid, useTable } from '../lib/store';
import {
  DNY, Entry, Exercise, GAP_DAYS, Phase, PlanItem, Session, SetLog, Workout,
  advice, cz, currentPhase, diffDays, easyRpe, gapDays, lastEntry, lastLog, makeEntry, num, plural, repsLabel, setText, startSession, targetRpe, toRange, today, topSet,
} from '../lib/model';
import { useRestrictions } from '../lib/health';
import { startRest, stopRest, useWakeLock } from '../lib/timer';
import { Chart, Icon, Num, Scale, Sheet, go } from '../ui';
import { RestrictionBanner } from './Medical';

const Back = ({ to = '#/trenink', label = 'Trénink' }) => (
  <a className="back" href={to}>
    <Icon n="back" size={20} />
    {label}
  </a>
);

const ExImg = ({ ex }: { ex?: Exercise }) => (ex?.image ? <img className="ex-img" src={ex.image} alt="" loading="lazy" /> : null);
const doneSets = (e: Entry) => e.sets.filter((x) => x.done).length;
const isDone = (e: Entry) => e.sets.length > 0 && doneSets(e) === e.sets.length;

// ---------- rozsahy opakování ----------
// Jednorázová nabídka: pevný počet (3×8) změnit na rozsah (3×8-10). Nic se nemění bez potvrzení.
function RangeOffer({ workouts }: { workouts: Workout[] }) {
  const exercises = useTable<Exercise>('exercises');
  const profile = get('profiles', ids().user_id);
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState<string[]>([]);
  const rows = workouts.flatMap((w) => w.items.map((it, i) => ({ w, it, i, to: toRange(it), key: w.id + ':' + i }))).filter((r) => r.to !== r.it);
  if (!rows.length || profile?.training?.ranges === false) return null;
  const setPref = () => put('profiles', { ...profile, id: ids().user_id, training: { ...profile?.training, ranges: false } });
  const use = rows.filter((r) => !off.includes(r.key));
  const apply = () => {
    for (const w of workouts) {
      const items = w.items.map((it, i) => (use.some((r) => r.key === w.id + ':' + i) ? toRange(it) : it));
      if (items.some((x, i) => x !== w.items[i])) put('workouts', { ...w, items });
    }
    if (off.length) setPref(); // zbytek chce nechat pevný, neptat se znovu
    setOpen(false);
  };
  return (
    <>
      <button className="tip" onClick={() => setOpen(true)}>
        <span className="grow">Změnit pevná opakování na rozsahy<span className="muted small">nejdřív přidáš opakování, pak váhu</span></span>
        <Icon n="next" size={20} />
      </button>
      {open && (
        <Sheet title="Rozsahy opakování" onClose={() => setOpen(false)}>
          <p className="muted">Začneš na spodku rozsahu, postupně přidáváš opakování a váhu zvedneš, až dáš horní číslo ve všech sériích. Co chceš nechat pevné, odškrtni.</p>
          {workouts.filter((w) => rows.some((r) => r.w === w)).map((w) => (
            <div className="field" key={w.id}>
              <span>Trénink {w.code}</span>
              <div className="list">
                {rows.filter((r) => r.w === w).map((r) => (
                  <button key={r.key} className={'row pick-r' + (off.includes(r.key) ? '' : ' is-done')} role="checkbox" aria-checked={!off.includes(r.key)}
                    onClick={() => setOff(off.includes(r.key) ? off.filter((k) => k !== r.key) : [...off, r.key])}>
                    <span className="box"><Icon n="check" size={18} /></span>
                    <span className="grow t">{exercises.find((e) => e.id === r.it.exercise_id)?.name ?? r.it.exercise_id}</span>
                    <span className="small">{r.it.sets}×{r.it.reps_max} na <b>{r.to.reps_min}-{r.to.reps_max}</b></span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="btns">
            <button className="btn" onClick={() => { setPref(); setOpen(false); }}>Nechat pevné</button>
            <button className="btn pri" disabled={!use.length} onClick={apply}>Změnit {use.length < rows.length ? use.length : 'vše'}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

// ---------- přehled ----------
export function TrainingHome() {
  const workouts = [...useTable<Workout>('workouts')].sort((a, b) => a.weekday - b.weekday);
  const sessions = [...useTable<Session>('sessions')].sort((a, b) => b.date.localeCompare(a.date));
  const profile = get('profiles', ids().user_id);
  const warmup: string[] = profile?.training?.warmup ?? [];

  return (
    <>
      <header className="top">
        <h1 className="plain">Trénink</h1>
      </header>
      <RestrictionBanner affects="training" />
      {workouts.length === 0 && (
        <div className="card empty">Zatím tu není žádný plán. Nahraj ho v záložce Více nebo si založ první trénink.</div>
      )}
      <div className="list">
        {workouts.map((w) => (
          <a className="row" key={w.id} href={'#/trenink/w/' + w.id}>
            <span className="big" style={{ width: 34, color: 'var(--accent-ink)', fontSize: 40 }}>{w.code}</span>
            <span className="grow">
              <span className="t">{w.name}</span>
              <span className="d" style={{ display: 'block' }}>
                {DNY[w.weekday - 1]}, {plural(w.items.length, 'cvik', 'cviky', 'cviků')}{w.optional ? ', volitelný' : ''}
              </span>
            </span>
            <Icon n="next" size={20} />
          </a>
        ))}
      </div>
      <RangeOffer workouts={workouts} />
      <button
        className="btn ghost wide"
        style={{ marginTop: 10 }}
        onClick={() => {
          const id = uid();
          put('workouts', { id, code: String.fromCharCode(65 + workouts.length), name: 'Nový trénink', weekday: 5, items: [] });
          go('#/trenink/upravit/' + id);
        }}
      >
        <Icon n="plus" size={20} /> Přidat trénink
      </button>

      {warmup.length > 0 && (
        <section className="sec">
          <h2>Rozcvička <small>10 min před každým tréninkem</small></h2>
          <div className="card small">{warmup.join(', ')}.</div>
        </section>
      )}

      <section className="sec">
        <h2>Historie</h2>
        {sessions.length === 0 ? (
          <div className="card empty">Po prvním tréninku se tu objeví zápis.</div>
        ) : (
          <div className="list">
            {sessions.slice(0, 30).map((s) => (
              <a className="row" key={s.id} href={'#/trenink/s/' + s.id}>
                <span className="grow">
                  <span className="t">Trénink {s.code}, {cz(s.date)}</span>
                  <span className="d" style={{ display: 'block' }}>
                    {plural(s.entries.reduce((n, e) => n + doneSets(e), 0), 'série', 'série', 'sérií')}
                    {s.finished_at ? '' : ', nedokončený'}
                  </span>
                </span>
                <Icon n="next" size={20} />
              </a>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

// ---------- detail tréninku ----------
export function WorkoutDetail({ id }: { id: string }) {
  const w = useTable<Workout>('workouts').find((x) => x.id === id);
  const exercises = useTable<Exercise>('exercises');
  const phases = useTable<Phase>('phases');
  const restricted = useRestrictions('training').length > 0;
  if (!w) return <Back />;
  const rpe = targetRpe(currentPhase(phases));
  return (
    <>
      <Back />
      <header className="top">
        <div>
          <h1 className="plain">Trénink {w.code}</h1>
          <p className="sub">{w.name}, {DNY[w.weekday - 1]}, cílové RPE {rpe}</p>
        </div>
      </header>
      <RestrictionBanner affects="training" />
      <div className="list">
        {w.items.map((it, i) => {
          const ex = exercises.find((e) => e.id === it.exercise_id);
          return (
            <a className="row" key={i} href={'#/trenink/c/' + it.exercise_id}>
              <ExImg ex={ex} />
              <span className="grow">
                <span className="t">{ex?.name ?? it.exercise_id}</span>
                <span className="d" style={{ display: 'block' }}>
                  {repsLabel(it)}{it.start ? ', ' + it.start : ''}
                </span>
              </span>
              <Icon n="next" size={20} />
            </a>
          );
        })}
      </div>
      <div className="btns" style={{ marginTop: 14 }}>
        <button className={'btn ' + (restricted ? 'ghost' : 'pri')} style={{ flex: 1 }} disabled={!w.items.length} onClick={() => go('#/trenink/s/' + startSession(w).id)}>
          {restricted ? 'Přesto začít' : 'Začít trénink'}
        </button>
        <a className="btn" href={'#/trenink/upravit/' + w.id} style={{ textDecoration: 'none', color: 'inherit' }}>Upravit plán</a>
      </div>
    </>
  );
}

// ---------- zápis tréninku ----------
export function SessionScreen({ id }: { id: string }) {
  const s = useTable<Session>('sessions').find((x) => x.id === id);
  const exercises = useTable<Exercise>('exercises');
  const workouts = useTable<Workout>('workouts');
  const phases = useTable<Phase>('phases');
  const restricted = useRestrictions('training', s?.date).length > 0;
  const profile = get('profiles', ids().user_id);
  const rest: number = profile?.training?.rest_s ?? 90;
  const painOk: number = profile?.training?.pain_ok ?? 3;
  const warmup: string[] = profile?.training?.warmup ?? [];
  const live = !!s && !s.finished_at;
  // Cvičí se právě teď? U zpětného zápisu nemá smysl pauza, rozcvička, rady ani rozsvícený displej.
  const now = live && (s.date === today() || !!s.started_at);
  // Otevřený je vždy jeden cvik, ten první nedokončený. -1 = rozcvička, null = nic.
  const [cur, setCur] = useState<number | null>(() => {
    if (!s || s.finished_at) return null;
    if (now && warmup.length && !s.entries.some(doneSets) && (s.warmup?.length ?? 0) < warmup.length) return -1;
    const i = s.entries.findIndex((e) => !isDone(e));
    return i < 0 ? null : i;
  });
  const [pain, setPain] = useState<{ i: number; v: number | undefined } | null>(null);
  const [end, setEnd] = useState(false);
  const box = useRef<HTMLElement>(null);
  const moved = useRef(false);
  useWakeLock(now);
  useEffect(() => {
    // Po dokončení cviku posuň další na obrazovku.
    if (moved.current) box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    moved.current = false;
  }, [cur]);

  if (!s) return <Back />;
  const w = workouts.find((x) => x.id === s.workout_id);
  const gap = gapDays(s.date, s.id);
  const easy = now && gap != null && gap >= GAP_DAYS;
  const rpe = easy ? easyRpe() : targetRpe(currentPhase(phases, s.date), s.date);
  const exOf = (eid: string) => exercises.find((e) => e.id === eid);
  const nameOf = (eid: string) => exOf(eid)?.name ?? eid;
  const save = (entries: Entry[], extra: Partial<Session> = {}) => put<Session>('sessions', { ...s, entries, ...extra });
  const setSet = (ei: number, si: number, patch: Partial<SetLog>) =>
    save(s.entries.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((x, j) => (j === si ? { ...x, ...patch } : x)) })));
  const total = s.entries.reduce((n, e) => n + e.sets.length, 0);
  const done = s.entries.reduce((n, e) => n + doneSets(e), 0);
  const move = (i: number | null) => { moved.current = true; setCur(i); };
  const next = (entries: Entry[], from: number) => {
    const order = [...entries.keys()].map((k) => (from + k) % entries.length);
    return order.find((k) => !isDone(entries[k])) ?? null;
  };

  const tick = (ei: number, si: number) => {
    const e = s.entries[ei];
    const x = e.sets[si];
    const on = !x.done;
    // Hotová série: doplň počet a přenes váhu do dalších prázdných sérií.
    const entries = s.entries.map((y, i) => i !== ei ? y : {
      ...y,
      sets: y.sets.map((z, j) =>
        j === si ? { ...z, done: on, reps: z.reps ?? (on ? e.target.reps_min : null) }
        : on && j > si && !z.done && z.weight == null ? { ...z, weight: x.weight } : z),
    });
    save(entries);
    if (!on || !now) return;
    if (entries.every(isDone)) stopRest();
    else startRest(rest);
  };
  // Přidání váhy jedním klepnutím: všechny série na novou váhu a zpátky na spodek rozsahu. Další klepnutí to vrátí.
  const raise = (ei: number, base: number, k: number) => {
    const e = s.entries[ei];
    const back = e.sets[0].weight === base + k;
    const old = back ? makeEntry(e.target, e.exercise_id).sets : [];
    save(s.entries.map((y, i) => (i !== ei ? y : { ...y, sets: y.sets.map((z, j) => (back ? { ...(old[j] ?? { ...z, weight: base }) } : { ...z, weight: base + k, reps: e.target.reps_min })) })));
  };
  const setRpe = (ei: number, si: number, v: number) => {
    const entries = s.entries.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((x, j) => (j === si ? { ...x, rpe: v } : x)) }));
    save(entries);
    if (live && isDone(entries[ei])) move(next(entries, ei));
  };
  const cancel = () => {
    if (confirm(done ? 'Zahodit tenhle trénink i se zapsanými sériemi? Nejde to vrátit.' : 'Zrušit trénink? Nic se nezapíše.')) {
      stopRest();
      remove('sessions', s.id);
      go('#/dnes');
    }
  };
  const finish = () => {
    stopRest();
    save(s.entries, { finished_at: new Date().toISOString() });
    setEnd(false);
    setCur(null);
    scrollTo(0, 0);
  };

  return (
    <>
      <Back to={live ? '#/dnes' : '#/trenink'} label={live ? 'Dnes' : 'Trénink'} />
      <header className="top">
        <div>
          <h1 className="plain">Trénink {s.code}</h1>
          <p className="sub">{[w?.name, cz(s.date)].filter(Boolean).join(', ')}</p>
        </div>
      </header>
      {live ? (
        <div className="prog" role="status">
          <span>{done} z {plural(total, 'série', 'sérií', 'sérií')}</span>
          <span>cílové RPE {rpe}</span>
          <i style={{ transform: `scaleX(${total ? done / total : 0})` }} />
        </div>
      ) : (
        <Summary s={s} nameOf={nameOf} />
      )}
      {live && <RestrictionBanner affects="training" />}
      {now && easy && !restricted && (
        <p className="note">Poslední trénink před {gap} dny. Začni lehčeji, než je předvyplněno. Předvyplněné váhy jsou z minula.</p>
      )}

      {now && warmup.length > 0 && (
        <section className={'part' + (cur === -1 ? ' open' : '')} ref={cur === -1 ? box : undefined}>
          <button className="part-h" aria-expanded={cur === -1} onClick={() => setCur(cur === -1 ? null : -1)}>
            <span className="grow"><h2>Rozcvička</h2><span className="muted small">asi 10 minut</span></span>
            <span className={'tag' + ((s.warmup?.length ?? 0) >= warmup.length ? ' go' : '')}>{s.warmup?.length ?? 0} z {warmup.length}</span>
            <Icon n={cur === -1 ? 'up' : 'down'} size={20} />
          </button>
          {cur === -1 && (
            <div className="part-b">
              <div className="checks">
                {warmup.map((x) => {
                  const on = s.warmup?.includes(x) ?? false;
                  return (
                    <button key={x} className={'row' + (on ? ' is-done' : '')} role="checkbox" aria-checked={on} onClick={() => {
                      const list = on ? s.warmup!.filter((y) => y !== x) : [...(s.warmup ?? []), x];
                      save(s.entries, { warmup: list });
                      if (list.length === warmup.length) move(next(s.entries, 0));
                    }}>
                      <span className="box"><Icon n="check" size={18} /></span>
                      <span className="grow t">{x}</span>
                    </button>
                  );
                })}
              </div>
              <button className="btn wide" onClick={() => move(next(s.entries, 0))}>Na první cvik</button>
            </div>
          )}
        </section>
      )}

      {s.entries.map((e, ei) => {
        const ex = exOf(e.exercise_id);
        const log = lastLog(e.exercise_id, s);
        const prev = log?.entry;
        const unit = e.target.unit;
        const open = cur === ei;
        const full = isDone(e);
        const rada = now && !restricted ? advice(prev, log ? diffDays(log.session.date, s.date) : null, painOk, e.target) : undefined;
        const tip = easy && rada?.kind !== 'easy' ? undefined : rada; // pauzu už hlásí poznámka nahoře
        const base = topSet(prev)?.weight ?? null;
        const ask = e.sets.findIndex((x) => x.done && x.rpe == null);
        const first = e.sets.findIndex((x) => !x.done);
        return (
          <article className={'ex' + (open ? ' open' : '')} key={ei} ref={open ? box : undefined}>
            <button className="ex-head" aria-expanded={open} onClick={() => setCur(open ? null : ei)}>
              <span className={'ex-n' + (full ? ' ok' : '')}>{full ? <Icon n="check" size={20} /> : `${doneSets(e)}/${e.sets.length}`}</span>
              <span className="grow">
                <h3>{ex?.name ?? e.exercise_id}</h3>
                <span className="muted small">
                  {!open && doneSets(e)
                    ? e.sets.filter((x) => x.done).map((x) => setText(x, unit)).join(', ')
                    : repsLabel(e.target) + (e.original_id ? `, náhrada za ${nameOf(e.original_id)}` : e.target.start && !prev ? ', ' + e.target.start : '')}
                  {e.pain != null ? `, bolest ${e.pain}/10` : ''}
                </span>
              </span>
              <Icon n={open ? 'up' : 'down'} size={20} />
            </button>
            {open && (
              <>
                {tip && (
                  <div className={'note ' + tip.kind}>
                    <p>{tip.text}</p>
                    {tip.steps && (
                      <div className="plus">
                        {tip.steps.map((k) => (
                          <button key={k} disabled={doneSets(e) > 0} aria-pressed={base != null && e.sets[0].weight === base + k} onClick={() => raise(ei, base!, k)}>+{num(k, 2)} kg</button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {ex?.note && <p className="note">{ex.note}</p>}
                {prev && <p className="muted small prev">Minule {prev.sets.filter((x) => x.done).map((x) => setText(x, unit) + (x.rpe ? ` (${num(x.rpe)})` : '')).join(', ')}</p>}
                <div className="sets">
                  <div className="set-h">
                    <span />
                    <span>kg</span>
                    <span>{unit === 'op' ? 'opakování' : unit === 's' ? 'sekundy' : 'metry'}</span>
                    <span>RPE</span>
                    <span />
                  </div>
                  {e.sets.map((x, si) => (
                    <div className={'set' + (x.done ? ' ok' : si === first ? ' now' : '')} key={si}>
                      <span>{si + 1}</span>
                      <Num value={x.weight} label={`Série ${si + 1}, váha`} placeholder="-" range={[0, 500]} onChange={(v) => setSet(ei, si, { weight: v })} />
                      <Num value={x.reps} label={`Série ${si + 1}, počet`} placeholder={String(e.target.reps_min)} range={[0, 9999]} onChange={(v) => setSet(ei, si, { reps: v })} />
                      <Num value={x.rpe} label={`Série ${si + 1}, RPE`} placeholder="-" range={[1, 10]} onChange={(v) => setSet(ei, si, { rpe: v })} />
                      <button className="tick" aria-pressed={x.done} aria-label={`Série ${si + 1} hotová`} onClick={() => tick(ei, si)}>
                        <Icon n="check" size={22} />
                      </button>
                    </div>
                  ))}
                </div>
                {ask >= 0 && (
                  <div className="rpe" role="group" aria-label={`RPE série ${ask + 1}`}>
                    <p className="small"><b>{ask + 1}. série: {unit === 'op' ? 'kolik opakování zbývalo v zásobě?' : 'jak těžká byla? 10 je maximum'}</b></p>
                    <div>
                      {[[6, '4+'], [7, '3'], [8, '2'], [9, '1'], [10, 'nic']].map(([v, l]) => (
                        <button key={v} aria-label={unit === 'op' ? `RPE ${v}, v zásobě ${l}` : `RPE ${v}`} onClick={() => setRpe(ei, ask, v as number)}><b>{unit === 'op' ? l : v}</b><small>RPE{unit === 'op' ? ' ' + v : ''}</small></button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="btns ex-b">
                  <button className="btn sm ghost" onClick={() => setPain({ i: ei, v: e.pain })}>Bolí</button>
                  <button className="btn sm ghost" onClick={() => save(s.entries.map((y, i) => (i !== ei ? y : { ...y, sets: [...y.sets, { ...y.sets[y.sets.length - 1], rpe: null, done: false }] })))}>
                    <Icon n="plus" size={18} /> Série
                  </button>
                  {e.sets.length > 1 && !e.sets[e.sets.length - 1].done && (
                    <button className="btn sm ghost" aria-label="Ubrat poslední sérii" onClick={() => save(s.entries.map((y, i) => (i !== ei ? y : { ...y, sets: y.sets.slice(0, -1) })))}>
                      <Icon n="minus" size={18} />
                    </button>
                  )}
                  <a className="btn sm ghost" style={{ marginLeft: 'auto' }} href={'#/trenink/c/' + e.exercise_id}>Technika</a>
                </div>
              </>
            )}
          </article>
        );
      })}

      <label className="field">
        <span>Poznámka k tréninku</span>
        <textarea className="inp" rows={2} value={s.note ?? ''} onChange={(ev) => save(s.entries, { note: ev.target.value })} />
      </label>

      <div className="btns" style={{ marginTop: 16 }}>
        {live ? (
          <>
            <button className={'btn wide ' + (done === total ? 'pri' : '')} disabled={!done} onClick={() => (done < total ? setEnd(true) : finish())}>Dokončit trénink</button>
            <button className="btn danger ghost wide" onClick={cancel}>Zrušit trénink</button>
          </>
        ) : (
          <button className="btn danger ghost wide" onClick={() => { if (confirm('Smazat tenhle trénink? Nejde to vrátit.')) { remove('sessions', s.id); go('#/trenink'); } }}>Smazat zápis</button>
        )}
      </div>

      {end && (
        <Sheet title="Dokončit dřív?" onClose={() => setEnd(false)}>
          <p className="muted">Zbývá {plural(total - done, 'série', 'série', 'sérií')}. Neodškrtnuté série se do historie nepočítají.</p>
          <div className="btns">
            <button className="btn" onClick={() => setEnd(false)}>Pokračovat</button>
            <button className="btn pri" onClick={finish}>Dokončit</button>
          </div>
        </Sheet>
      )}

      {pain && (() => {
        const e = s.entries[pain.i];
        const subs = (exOf(e.original_id ?? e.exercise_id)?.substitutes ?? []).filter((x) => x !== e.exercise_id);
        const over = pain.v != null && pain.v > painOk;
        return (
          <Sheet title="Jak moc to bolí?" onClose={() => setPain(null)}>
            <p className="muted">{nameOf(e.exercise_id)}. Tvoje hranice je {painOk}/10, nad ni cvik nahraď.</p>
            <Scale label="Bolest" value={pain.v} ends={['nic', 'nejhorší možné']} onChange={(v) => setPain({ ...pain, v })} />
            {over && (
              <div className="field">
                <span>Náhrada</span>
                {subs.length ? (
                  <div className="list">
                    {subs.map((sid) => (
                      <button
                        className="row"
                        key={sid}
                        onClick={() => {
                          const orig = e.original_id ?? e.exercise_id;
                          const sub = { ...makeEntry({ ...e.target, start: undefined }, sid, orig), pain: pain.v };
                          // Už odcvičené série původního cviku zůstanou v zápisu, náhrada přijde za ně.
                          save(s.entries.flatMap((y, i) => i !== pain.i ? [y]
                            : doneSets(y) ? [{ ...y, pain: pain.v, sets: y.sets.filter((x) => x.done) }, { ...sub, pain: undefined }] : [sub]));
                          setCur(doneSets(e) ? pain.i + 1 : pain.i);
                          setPain(null);
                        }}
                      >
                        <span className="grow t">{nameOf(sid)}</span>
                        <Icon n="next" size={20} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="note">Pro tenhle cvik není předem daná náhrada. Uber váhu nebo cvik dnes vynech.</p>
                )}
              </div>
            )}
            <div className="btns">
              <button className="btn" onClick={() => setPain(null)}>Zavřít</button>
              <button className={'btn ' + (over ? '' : 'pri')} onClick={() => { save(s.entries.map((y, i) => (i !== pain.i ? y : { ...y, pain: pain.v }))); setPain(null); }}>
                {over ? 'Jen zapsat' : 'Zapsat bolest'}
              </button>
            </div>
          </Sheet>
        );
      })()}
    </>
  );
}

// Souhrn dokončeného tréninku: jen čísla a porovnání s předchozím zápisem.
function Summary({ s, nameOf }: { s: Session; nameOf: (id: string) => string }) {
  const sets = s.entries.flatMap((e) => e.sets.filter((x) => x.done));
  const rated = sets.filter((x) => x.rpe != null);
  const min = s.started_at?.slice(0, 10) === s.finished_at?.slice(0, 10) && s.started_at && s.finished_at
    ? Math.round((+new Date(s.finished_at) - +new Date(s.started_at)) / 6e4) : null;
  const moves = s.entries.flatMap((e) => {
    const a = topSet(lastEntry(e.exercise_id, s)), b = topSet(e);
    return a?.weight && b?.weight && a.weight !== b.weight ? [`${nameOf(e.exercise_id)}: ${num(a.weight)} na ${num(b.weight)} kg`] : [];
  });
  // Při stejné váze a stejném počtu sérií: rozdíl v součtu opakování.
  const reps = s.entries.flatMap((e) => {
    const p = lastEntry(e.exercise_id, s);
    if (!p || e.target.unit !== 'op' || doneSets(p) !== doneSets(e) || (topSet(p)?.weight ?? 0) !== (topSet(e)?.weight ?? 0)) return [];
    const sum = (x: Entry) => x.sets.filter((y) => y.done).reduce((n, y) => n + (y.reps ?? 0), 0);
    return sum(p) !== sum(e) ? [`${nameOf(e.exercise_id)}: ${sum(p)} na ${sum(e)}`] : [];
  });
  const pains = s.entries.filter((e) => e.pain).map((e) => `${nameOf(e.exercise_id)} ${e.pain}/10`);
  return (
    <div className="card sum">
      <dl>
        <div><dt>Série</dt><dd>{sets.length}</dd></div>
        {min != null && min > 0 && min < 300 && <div><dt>Minut</dt><dd>{min}</dd></div>}
        {rated.length > 0 && <div><dt>Průměrné RPE</dt><dd>{num(rated.reduce((n, x) => n + x.rpe!, 0) / rated.length)}</dd></div>}
      </dl>
      {moves.length > 0 && <p><b>Změna váhy proti minule</b><br />{moves.join(', ')}</p>}
      {reps.length > 0 && <p><b>Opakování celkem při stejné váze</b><br />{reps.join(', ')}</p>}
      {pains.length > 0 && <p><b>Bolest</b><br />{pains.join(', ')}</p>}
    </div>
  );
}

// ---------- cvik: technika, historie, graf ----------
export function ExerciseScreen({ id }: { id: string }) {
  const exercises = useTable<Exercise>('exercises');
  const sessions = [...useTable<Session>('sessions')].sort((a, b) => a.date.localeCompare(b.date));
  const ex = exercises.find((e) => e.id === id);
  if (!ex) return <Back />;
  const hist = sessions
    .map((s) => ({ s, e: s.entries.find((x) => x.exercise_id === id && x.sets.some((y) => y.done)) }))
    .filter((x): x is { s: Session; e: Entry } => !!x.e);
  const weighted = hist.some((h) => h.e.sets.some((x) => x.done && x.weight));
  const points = hist.map((h) => ({
    x: h.s.date,
    y: Math.max(...h.e.sets.filter((x) => x.done).map((x) => (weighted ? x.weight ?? 0 : x.reps ?? 0))),
  }));
  return (
    <>
      <a className="back" href="#/trenink" onClick={(e) => { e.preventDefault(); history.back(); }}>
        <Icon n="back" size={20} />
        Zpět
      </a>
      <header className="top">
        <h1 className="plain" style={{ fontSize: 34 }}>{ex.name}</h1>
      </header>
      {ex.image && <img src={ex.image} alt={ex.name} style={{ width: '100%', borderRadius: 16, marginBottom: 10 }} />}
      {ex.technique && <div className="card">{ex.technique}</div>}
      {ex.note && (
        <div className="card">
          <p className="muted small" style={{ fontWeight: 600 }}>Moje poznámka</p>
          {ex.note}
        </div>
      )}
      {!!ex.substitutes?.length && (
        <p className="muted small" style={{ marginTop: 10 }}>
          Náhrada při bolesti: {ex.substitutes.map((s) => exercises.find((e) => e.id === s)?.name ?? s).join(' nebo ')}.
        </p>
      )}
      <section className="sec">
        <h2>Vývoj <small>{weighted ? 'nejtěžší série, kg' : 'nejlepší série'}</small></h2>
        <div className="card">
          {hist.length === 0 ? <p className="muted">Zatím žádný zápis.</p> : <Chart points={points} unit={weighted ? 'kg' : ''} />}
        </div>
      </section>
      {hist.length > 0 && (
        <section className="sec">
          <h2>Historie</h2>
          <div className="list">
            {[...hist].reverse().map(({ s, e }) => (
              <a className="row" key={s.id} href={'#/trenink/s/' + s.id}>
                <span className="grow">
                  <span className="t">{cz(s.date)}{e.pain != null ? `, bolest ${e.pain}/10` : ''}</span>
                  <span className="d" style={{ display: 'block' }}>
                    {e.sets.filter((x) => x.done).map((x) => setText(x, e.target.unit) + (x.rpe ? ` (RPE ${num(x.rpe)})` : '')).join(', ')}
                  </span>
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// ---------- úprava plánu ----------
export function PlanEditor({ id }: { id: string }) {
  const w = useTable<Workout>('workouts').find((x) => x.id === id);
  const exercises = [...useTable<Exercise>('exercises')].sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  const [add, setAdd] = useState(false);
  const [name, setName] = useState('');
  if (!w) return <Back />;
  const save = (patch: Partial<Workout>) => put('workouts', { ...w, ...patch });
  const setItem = (i: number, patch: Partial<PlanItem>) => save({ items: w.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const move = (i: number, d: number) => {
    const items = [...w.items];
    const [x] = items.splice(i, 1);
    items.splice(i + d, 0, x);
    save({ items });
  };
  const addItem = (exercise_id: string) => {
    save({ items: [...w.items, { exercise_id, sets: 3, reps_min: 10, reps_max: 12, unit: 'op' }] });
    setAdd(false);
    setName('');
  };
  return (
    <>
      <Back to={'#/trenink/w/' + w.id} label={'Trénink ' + w.code} />
      <header className="top">
        <h1 className="plain">Upravit plán</h1>
      </header>
      <div className="card">
        <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr', gap: 8 }}>
          <label className="field" style={{ marginTop: 0 }}>
            <span>Kód</span>
            <input className="inp" value={w.code} maxLength={2} onChange={(e) => save({ code: e.target.value })} />
          </label>
          <label className="field" style={{ marginTop: 0 }}>
            <span>Název</span>
            <input className="inp" value={w.name} onChange={(e) => save({ name: e.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>Den</span>
          <select className="inp" value={w.weekday} onChange={(e) => save({ weekday: +e.target.value })}>
            {DNY.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
          </select>
        </label>
      </div>

      {w.items.map((it, i) => (
        <div className="ex" key={i}>
          <div className="ex-head">
            <h3 style={{ flex: 1 }}>{exercises.find((e) => e.id === it.exercise_id)?.name ?? it.exercise_id}</h3>
            <button className="round" aria-label="Posunout výš" disabled={i === 0} onClick={() => move(i, -1)}><Icon n="up" size={20} /></button>
            <button className="round" aria-label="Posunout níž" disabled={i === w.items.length - 1} onClick={() => move(i, 1)}><Icon n="down" size={20} /></button>
            <button className="round" aria-label="Odebrat cvik" onClick={() => save({ items: w.items.filter((_, j) => j !== i) })}><Icon n="x" size={20} /></button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1.3fr', gap: 6 }}>
            <label className="field"><span>Série</span><Num value={it.sets} label="Série" onChange={(v) => v && setItem(i, { sets: Math.max(1, Math.round(v)) })} /></label>
            <label className="field"><span>Od</span><Num value={it.reps_min} label="Opakování od" onChange={(v) => v && setItem(i, { reps_min: v, reps_max: Math.max(v, it.reps_max) })} /></label>
            <label className="field"><span>Do</span><Num value={it.reps_max} label="Opakování do" range={[it.reps_min, 9999]} onChange={(v) => v && setItem(i, { reps_max: v })} /></label>
            <label className="field">
              <span>Jednotka</span>
              <select className="inp" value={it.unit} onChange={(e) => setItem(i, { unit: e.target.value as PlanItem['unit'] })}>
                <option value="op">opak.</option>
                <option value="s">sekundy</option>
                <option value="m">metry</option>
              </select>
            </label>
          </div>
        </div>
      ))}

      <button className="btn wide" style={{ marginTop: 12 }} onClick={() => setAdd(true)}>
        <Icon n="plus" size={20} /> Přidat cvik
      </button>
      <button
        className="btn danger ghost wide"
        style={{ marginTop: 10 }}
        onClick={() => { if (confirm(`Smazat celý trénink ${w.code}? Zapsaná historie zůstane.`)) { remove('workouts', w.id); go('#/trenink'); } }}
      >
        Smazat trénink
      </button>

      {add && (
        <Sheet title="Přidat cvik" onClose={() => setAdd(false)}>
          <label className="field">
            <span>Nový cvik</span>
            <input className="inp" value={name} placeholder="Název cviku" onChange={(e) => setName(e.target.value)} />
          </label>
          {name.trim() && (
            <button
              className="btn pri wide"
              style={{ marginTop: 8 }}
              onClick={() => { const nid = uid(); put('exercises', { id: nid, name: name.trim() }); addItem(nid); }}
            >
              Založit „{name.trim()}“
            </button>
          )}
          <div className="field">
            <span>Nebo vyber ze seznamu</span>
            <div className="list">
              {exercises
                .filter((e) => e.name.toLowerCase().includes(name.trim().toLowerCase()))
                .map((e) => (
                  <button className="row" key={e.id} onClick={() => addItem(e.id)}>
                    <span className="grow t">{e.name}</span>
                  </button>
                ))}
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}

