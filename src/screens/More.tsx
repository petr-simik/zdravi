import { useState } from 'react';
import { exportAll, get, ids, importAll, put, remove, uid, useTable, wipe } from '../lib/store';
import { Habit, PARTS, Phase, cz, currentPhase, partOf, plural, today } from '../lib/model';
import { backup, download, lastBackup } from '../lib/backup';
import { Check, Icon, Num, Sheet } from '../ui';
import { bioAvailable, disableBio, enableBio, hasBio, hasLock, removeLock, setPin, unlockPin, useUnlocked } from '../lib/lock';
import { useEffect } from 'react';

function LockSettings() {
  useUnlocked();
  const [pin, setP] = useState('');
  const [old, setOld] = useState('');
  const [msg, setMsg] = useState('');
  const [bio, setBio] = useState(false);
  useEffect(() => { bioAvailable().then(setBio); }, []);
  const locked = hasLock();
  const checkOld = async () => {
    if (!locked) return true;
    if (await unlockPin(old)) return true;
    setMsg('Současný PIN nesedí.');
    return false;
  };
  return (
    <div className="card">
      <p className="small muted">
        Zdravotní záznamy (záložka Zdraví) se schovají za PIN. Nouzová karta zůstane přístupná bez něj. Je to zámek
        obrazovky: data v telefonu šifrovaná nejsou, chrání je hlavně zámek samotného telefonu.
      </p>
      {locked && (
        <label className="field"><span>Současný PIN</span>
          <input className="inp" type="password" inputMode="numeric" value={old} onChange={(e) => setOld(e.target.value.replace(/\D/g, ''))} /></label>
      )}
      <label className="field"><span>{locked ? 'Nový PIN' : 'PIN (4 až 8 číslic)'}</span>
        <input className="inp" type="password" inputMode="numeric" value={pin} maxLength={8} onChange={(e) => setP(e.target.value.replace(/\D/g, ''))} /></label>
      <div className="btns" style={{ marginTop: 12 }}>
        <button className="btn pri" disabled={pin.length < 4} onClick={async () => {
          if (!(await checkOld())) return;
          await setPin(pin); setP(''); setOld(''); setMsg('PIN je nastavený.');
        }}>{locked ? 'Změnit PIN' : 'Nastavit PIN'}</button>
        {locked && (
          <button className="btn danger ghost" onClick={async () => {
            if (!(await checkOld())) return;
            if (confirm('Vypnout zámek zdravotní sekce?')) { removeLock(); setOld(''); setMsg('Zámek je vypnutý.'); }
          }}>Vypnout zámek</button>
        )}
      </div>
      {locked && bio && (
        <div className="btns" style={{ marginTop: 8 }}>
          {hasBio() ? (
            <button className="btn ghost" onClick={() => { disableBio(); setMsg('Odemykání otiskem je vypnuté.'); }}>Vypnout otisk nebo obličej</button>
          ) : (
            <button className="btn ghost" onClick={() => enableBio().then(() => setMsg('Odemykání otiskem nebo obličejem je zapnuté.'), (e) => setMsg('Nepovedlo se: ' + e.message))}>
              Odemykat otiskem nebo obličejem
            </button>
          )}
        </div>
      )}
      {msg && <p role="status" className="small" style={{ marginTop: 10 }}>{msg}</p>}
    </div>
  );
}

// ---------- návyky ----------
export function HabitsScreen() {
  const habits = [...useTable<Habit>('habits')].sort((a, b) => a.order - b.order);
  const [edit, setEdit] = useState<(Habit & { isNew?: boolean }) | null>(null);
  const move = (i: number, d: number) => {
    const l = [...habits];
    const [x] = l.splice(i, 1);
    l.splice(i + d, 0, x);
    l.forEach((h, j) => h.order !== j + 1 && put('habits', { ...h, order: j + 1 }));
  };
  return (
    <>
      <a className="back" href="#/vice"><Icon n="back" size={20} /> Více</a>
      <header className="top"><h1 className="plain">Návyky</h1></header>
      {habits.length === 0 && <div className="card empty">Zatím žádný návyk. Začni jedním nebo dvěma, další přidáš později.</div>}
      <div className="list">
        {habits.map((h, i) => (
          <div className="row" key={h.id}>
            <button className="grow edit" onClick={() => setEdit(h)}>
              <span className="t">{h.name}</span>
              <span className="d">{[PARTS.find(([p]) => p === partOf(h))![1], h.kind === 'count' ? `cíl ${h.target}` : ''].filter(Boolean).join(', ')}</span>
            </button>
            <button className="round" aria-label={`${h.name}: výš`} disabled={!i} onClick={() => move(i, -1)}><Icon n="up" size={18} /></button>
            <button className="round" aria-label={`${h.name}: níž`} disabled={i === habits.length - 1} onClick={() => move(i, 1)}><Icon n="down" size={18} /></button>
          </div>
        ))}
      </div>
      <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => setEdit({ id: uid(), name: '', kind: 'check', order: habits.length + 1, isNew: true })}>
        <Icon n="plus" size={20} /> Přidat návyk
      </button>
      {edit && (
        <Sheet title={edit.isNew ? 'Nový návyk' : 'Upravit návyk'} onClose={() => setEdit(null)}>
          <label className="field"><span>Název</span>
            <input className="inp" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
          <div className="field">
            <span>Jak se plní</span>
            <div className="chips">
              <button className="chip" aria-pressed={edit.kind === 'check'} onClick={() => setEdit({ ...edit, kind: 'check' })}>Odškrtnout</button>
              <button className="chip" aria-pressed={edit.kind === 'count'} onClick={() => setEdit({ ...edit, kind: 'count', target: edit.target ?? 5 })}>Počítat</button>
            </div>
          </div>
          {edit.kind === 'count' && (
            <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', gap: 8 }}>
              <label className="field"><span>Cíl za den</span><Num value={edit.target} label="Cíl za den" range={[1, 1000]} onChange={(v) => setEdit({ ...edit, target: v ?? undefined })} /></label>
              <label className="field"><span>Popis</span><input className="inp" value={edit.unit ?? ''} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} /></label>
            </div>
          )}
          <div className="field">
            <span>Kde na obrazovce Dnes</span>
            <div className="chips">
              {PARTS.map(([p, l]) => <button key={p} className="chip" aria-pressed={partOf(edit) === p} onClick={() => setEdit({ ...edit, part: p })}>{l}</button>)}
            </div>
          </div>
          <div className="btns">
            {!edit.isNew && <button className="btn danger" onClick={() => { if (confirm(`Smazat návyk „${edit.name}“? Dřívější zápisy zůstanou v záloze, ale nebudou vidět.`)) { remove('habits', edit.id); setEdit(null); } }}>Smazat</button>}
            <button className="btn pri" disabled={!edit.name.trim() || (edit.kind === 'count' && !edit.target)} onClick={() => { const { isNew, ...row } = edit; put('habits', row as Habit); setEdit(null); }}>Uložit návyk</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

export default function More() {
  const phases = [...useTable<Phase>('phases')].sort((a, b) => a.start.localeCompare(b.start));
  useTable('profiles');
  const profile = get('profiles', ids().user_id);
  const habits = useTable<Habit>('habits').length;
  const last = lastBackup();
  const [theme, setTheme] = useState(localStorage.getItem('zdravi.theme') ?? 'auto');
  const [msg, setMsg] = useState('');
  const cur = currentPhase(phases);
  const open = useUnlocked(); // záloha obsahuje i zdravotní data, proto jen po odemčení

  const pick = (t: string) => {
    setTheme(t);
    if (t === 'auto') {
      localStorage.removeItem('zdravi.theme');
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem('zdravi.theme', t);
      document.documentElement.dataset.theme = t;
    }
  };

  const csv = () => {
    const d = exportAll().tables;
    const lines = ['typ;datum;hodnota'];
    for (const m of d.metrics ?? []) if (!m.deleted) lines.push(`${m.type};${m.date};${String(m.value).replace('.', ',')}`);
    for (const s of d.sessions ?? [])
      if (!s.deleted)
        for (const e of s.entries)
          e.sets.forEach((x: any, i: number) => x.done && lines.push(`trenink ${s.code} / ${e.exercise_id} / serie ${i + 1};${s.date};${x.weight ?? ''} kg x ${x.reps ?? ''} RPE ${x.rpe ?? ''}`));
    download(`zdravi-${today()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv');
  };

  return (
    <>
      <header className="top">
        <h1 className="plain">Více</h1>
      </header>

      {phases.map((p) => (
        <section className="sec" key={p.id} style={p === phases[0] ? { marginTop: 0 } : undefined}>
          <h2>
            {p.name} {p === cur && <span className="tag go">aktuální</span>}
            <small>{cz(p.start)} až {cz(p.end)} {p.end.slice(0, 4)}</small>
          </h2>
          <div className="list">
            {p.goals.map((g, i) => (
              <Check
                key={i}
                title={g.text}
                done={!!g.done}
                onToggle={() => put('phases', { ...p, goals: p.goals.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })}
              />
            ))}
          </div>
        </section>
      ))}

      {!!profile?.micro_break?.length && (
        <section className="sec">
          <h2>Mikro-pauza <small>2 min, každých 45-60 min</small></h2>
          <div className="card">
            <ol style={{ margin: 0, paddingLeft: 20 }}>
              {profile.micro_break.map((m: string) => <li key={m} style={{ padding: '3px 0' }}>{m}</li>)}
            </ol>
          </div>
        </section>
      )}

      <section className="sec">
        <h2>Nastavení</h2>
        <div className="list">
          <a className="row" href="#/vice/navyky">
            <span className="grow"><span className="t">Návyky</span><span className="d">{plural(habits, 'položka', 'položky', 'položek')} na obrazovce Dnes</span></span>
            <Icon n="next" size={20} />
          </a>
        </div>
        <div className="field">
          <span>Pauza mezi sériemi</span>
          <div className="chips">
            {[60, 90, 120, 180].map((n) => (
              <button key={n} className="chip" aria-pressed={(profile?.training?.rest_s ?? 90) === n}
                onClick={() => put('profiles', { ...profile, id: ids().user_id, training: { ...profile?.training, rest_s: n } })}>{n} s</button>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <h2>Vzhled</h2>
        <div className="chips">
          {[['auto', 'Podle telefonu'], ['light', 'Světlý'], ['dark', 'Tmavý']].map(([id, label]) => (
            <button key={id} className="chip" aria-pressed={theme === id} onClick={() => pick(id)}>{label}</button>
          ))}
        </div>
      </section>

      <section className="sec">
        <h2>Zámek zdravotní sekce</h2>
        <LockSettings />
      </section>

      <section className="sec">
        <h2>Moje data</h2>
        <div className="card">
          <p className="small muted">
            Data jsou uložená jen v tomhle zařízení. Stejným souborem je přeneseš i do jiného telefonu. Přiložené PDF a
            fotky v záloze nejsou. {last ? `Poslední záloha ${cz(last)} ${last.slice(0, 4)}.` : 'Zálohu zatím nemáš.'}
          </p>
          {!open && (
            <p className="small" style={{ marginTop: 10 }}>
              Zálohu stáhneš nebo nahraješ po odemčení záložky Zdraví (obsahuje zdravotní záznamy).
            </p>
          )}
          <div className="btns" style={{ marginTop: 12 }}>
            <button className="btn pri" disabled={!open} onClick={() => backup().then((ok) => ok && setMsg('Záloha je hotová.'))}>Zálohovat</button>
            <button className="btn" disabled={!open} onClick={csv}>Stáhnout CSV</button>
            <label className="btn" style={open ? undefined : { opacity: 0.45, pointerEvents: 'none' }} aria-disabled={!open}>
              Nahrát zálohu
              <input
                type="file"
                accept="application/json,.json"
                hidden
                onChange={async (e) => {
                  const input = e.target;
                  if (!input.files?.length) return;
                  try {
                    const dump = JSON.parse(await input.files[0].text());
                    if (!dump.tables) throw new Error();
                    if (!dump.merge && !confirm(`Nahrát zálohu${dump.exported_at ? ' z ' + cz(dump.exported_at.slice(0, 10)) : ''}? Stejné záznamy v telefonu se přepíšou verzí ze zálohy.`)) return;
                    const r = importAll(dump);
                    setMsg(dump.merge
                      ? `Doplněno ${r.added} záznamů, ${r.skipped} už v aplikaci bylo a zůstaly beze změny.`
                      : 'Záloha je nahraná.');
                  } catch {
                    setMsg('Soubor se nepodařilo načíst. Vyber zálohu z aplikace Zdraví.');
                  } finally {
                    input.value = '';
                  }
                }}
              />
            </label>
          </div>
          {msg && <p role="status" className="small" style={{ marginTop: 10 }}>{msg}</p>}
          <button
            className="btn danger ghost wide"
            style={{ marginTop: 14 }}
            onClick={async () => {
              if (confirm('Smazat všechna data z tohohle zařízení? Bez zálohy to nejde vrátit.')) {
                await wipe();
                location.hash = '';
                location.reload();
              }
            }}
          >
            Smazat všechna data
          </button>
        </div>
      </section>

      <p className="muted small" style={{ marginTop: 22 }}>
        Plán tréninku, výživy a suplementů je obecné doporučení, ne lékařská péče. Aplikace nic nediagnostikuje, jen
        zaznamenává a zobrazuje.
      </p>
    </>
  );
}
