import { useState } from 'react';
import { useTable } from '../lib/store';
import { Day, addDays, num, plural, today } from '../lib/model';
import { SYMPTOMS, SymptomId, byTag, mean, symptomPoints } from '../lib/summary';
import { Chart, Icon } from '../ui';

// Příznaky z ranního a večerního zápisu v čase. Všechny grafy mají stejnou osu, aby šly porovnat.
export default function Symptoms() {
  const days = useTable<Day>('days');
  const [len, setLen] = useState(30);
  const [tagFor, setTagFor] = useState<SymptomId>('mucus');
  const to = today();
  const from = addDays(to, 1 - len);
  const prevFrom = addDays(from, -len);
  const tags = byTag(days, tagFor, from, to);
  const any = SYMPTOMS.some((s) => symptomPoints(days, s.id, from, to).length);
  return (
    <>
      <a className="back" href="#/zdravi"><Icon n="back" size={20} /> Zdraví</a>
      <header className="top">
        <div>
          <h1 className="plain">Příznaky</h1>
          <p className="sub">Z tvých zápisů na Dnes. Osa je všude 0 až 10.</p>
        </div>
      </header>
      <div className="chips">
        {[14, 30, 90].map((n) => <button key={n} className="chip" aria-pressed={len === n} onClick={() => setLen(n)}>{n} dní</button>)}
      </div>
      {!any && <div className="card empty" style={{ marginTop: 14 }}>V tomhle období nic zapsaného není. Příznaky se zapisují na Dnes, v části Ráno a Večer.</div>}
      {SYMPTOMS.map((s) => {
        const pts = symptomPoints(days, s.id, from, to);
        if (!pts.length) return null;
        const avg = mean(pts.map((p) => p.y));
        const before = symptomPoints(days, s.id, prevFrom, addDays(from, -1)).map((p) => p.y);
        return (
          <section className="card sym" key={s.id}>
            <div className="split">
              <h2>{s.name}</h2>
              <p className="big">{num(avg)}<small>průměr</small></p>
            </div>
            <Chart points={pts} range={[0, 10]} height={104} />
            <p className="muted small">
              {plural(pts.length, 'zápis', 'zápisy', 'zápisů')}, rozmezí {Math.min(...pts.map((p) => p.y))} až {Math.max(...pts.map((p) => p.y))}
              {before.length >= 3 ? `. Předchozích ${len} dní průměr ${num(mean(before))}.` : '.'}
            </p>
          </section>
        );
      })}
      {any && (
        <section className="sec">
          <h2>Co předcházelo</h2>
          <div className="chips">
            {SYMPTOMS.map((s) => <button key={s.id} className="chip" aria-pressed={tagFor === s.id} onClick={() => setTagFor(s.id)}>{s.name}</button>)}
          </div>
          <div className="card" style={{ marginTop: 10 }}>
            {tags.length === 0 ? (
              <p className="muted small">Průměry se ukážou, až bude značka aspoň ve třech dnech a ve třech dnech chybět.</p>
            ) : (
              <table className="cmp">
                <thead><tr><th>Značka</th><th>S ní</th><th>Bez ní</th></tr></thead>
                <tbody>
                  {tags.map((t) => (
                    <tr key={t.tag}><td>{t.tag}</td><td><b>{num(t.on)}</b> <small>({t.nOn} d.)</small></td><td><b>{num(t.off)}</b> <small>({t.nOff} d.)</small></td></tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted small" style={{ marginTop: 10 }}>Průměry za {len} dní. Rozdíl neříká, co je příčina.</p>
          </div>
        </section>
      )}
      <p className="muted small" style={{ marginTop: 16 }}>Aplikace příznaky jen zobrazuje, nevyhodnocuje je. Průměry za 30 dní jsou i ve zprávě pro lékaře.</p>
    </>
  );
}
