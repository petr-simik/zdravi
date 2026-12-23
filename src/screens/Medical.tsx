import { ReactNode, useEffect, useState } from 'react';
import { deleteFile, getFile, ids, put, putFile, remove, uid, useTable, Row } from '../lib/store';
import { Day, Metric, addDays, cz, num, plural, today } from '../lib/model';
import {
  Contact, Diagnosis, HealthProfile, Lab, Med, MED_KIND, Restriction, Visit,
  activeMeds, cardMeds, endRestriction, isActive, labValue, outOfRange, parseLabs, rangeText, useRestrictions,
} from '../lib/health';
import { SYMPTOMS, mean, symptomPoints } from '../lib/summary';
import { hasBio, unlockBio, unlockPin, useUnlocked } from '../lib/lock';
import { Chart, Icon, Sheet, go } from '../ui';

const czY = (s?: string) => (s ? `${cz(s)} ${s.slice(0, 4)}` : '');
const Back = ({ to = '#/zdravi', label = 'Zdraví' }) => (
  <a className="back" href={to}>
    <Icon n="back" size={20} />
    {label}
  </a>
);
const Top = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => (
  <header className="top">
    <div>
      <h1 className="plain">{title}</h1>
      {sub && <p className="sub">{sub}</p>}
    </div>
    {children}
  </header>
);

// ---------- omezení od lékaře ----------
// Krátký řádek s platným omezením. Detail se rozbalí klepnutím; za zámkem je jen počet, text je zdravotní údaj.
export function RestrictionBanner({ affects }: { affects?: Restriction['affects'][number] }) {
  const order = (r: Restriction) => (r.affects.includes('training') ? 0 : 1);
  const list = useRestrictions(affects).sort((a, b) => order(a) - order(b));
  const ok = useUnlocked();
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  if (!ok)
    return (
      <a className="alert" href="#/zdravi/omezeni">
        <Icon n="alert" size={22} />
        <span className="grow"><b>{plural(list.length, 'platné omezení', 'platná omezení', 'platných omezení')} od lékaře</b></span>
        <Icon n="lock" size={20} />
      </a>
    );
  return (
    <div className="alert" role="status">
      <button className="alert-h" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon n="alert" size={22} />
        <span className="grow">
          <b>{list[0].text}</b>
          {!open && list.length > 1 && <span className="small"> a ještě {list.length - 1}</span>}
        </span>
        <Icon n={open ? 'up' : 'down'} size={20} />
      </button>
      {open && list.map((r, i) => (
        <div className="alert-i" key={r.id}>
          <p className="small">
            {i > 0 && <><b>{r.text}</b><br /></>}
            {[r.source && 'Podle: ' + r.source, r.from && 'od ' + czY(r.from), r.until ? 'do ' + czY(r.until) : 'do odvolání'].filter(Boolean).join(', ')}
          </p>
          <button className="btn sm" onClick={() => {
            if (confirm(`Ukončit omezení „${r.text}“? Zruš ho, až když to lékař potvrdí. Najdeš ho pak mezi skončenými.`)) endRestriction(r);
          }}>Už neplatí</button>
        </div>
      ))}
    </div>
  );
}

// ---------- zámek ----------
export function LockGate({ children }: { children: ReactNode }) {
  const ok = useUnlocked();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!ok && hasBio()) unlockBio();
  }, [ok]);
  if (ok) return <>{children}</>;
  const tryPin = async (p: string) => {
    if (await unlockPin(p)) { setPin(''); setErr(''); }
    else { setErr('Špatný PIN. Zkus to znovu.'); setPin(''); }
  };
  return (
    <>
      <Top title="Zdraví" sub="Zdravotní záznamy jsou zamčené." />
      <div className="card">
        <label className="field" style={{ marginTop: 0 }}>
          <span>PIN</span>
          <input
            className="inp numeric"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && tryPin(pin)}
          />
        </label>
        {err && <p role="alert" style={{ color: 'var(--warn)', marginTop: 8 }}>{err}</p>}
        <div className="btns" style={{ marginTop: 12 }}>
          <button className="btn pri" style={{ flex: 1 }} disabled={pin.length < 4} onClick={() => tryPin(pin)}>Odemknout</button>
          {hasBio() && <button className="btn" onClick={() => unlockBio()}>Otisk nebo obličej</button>}
        </div>
      </div>
      <a className="btn sos wide" href="#/karta" style={{ marginTop: 14 }}>
        <Icon n="karta" size={22} /> Nouzová karta (bez zámku)
      </a>
    </>
  );
}

// ---------- rozcestník ----------
export function MedicalLinks() {
  const meds = useTable<Med>('meds');
  const diag = useTable<Diagnosis>('diagnoses');
  const visits = useTable<Visit>('visits');
  const labs = useTable<Lab>('labs');
  const restr = useTable<Restriction>('restrictions');
  const profile = useTable<HealthProfile>('health_profile')[0];
  const lastLab = [...labs].sort((a, b) => b.date.localeCompare(a.date))[0];
  const rows: [string, string, string][] = [
    ['profil', 'Profil a kontakty', profile?.blood ? `krevní skupina ${profile.blood}` : 'krevní skupina, alergie, kontakty'],
    ['leky', 'Léky', `${activeMeds(meds).length} aktuálních`],
    ['omezeni', 'Omezení od lékaře', `${restr.filter((r) => isActive(r)).length} platných`],
    ['diagnozy', 'Diagnózy a problémy', `${diag.filter((d) => d.status === 'open').length} se řeší`],
    ['priznaky', 'Příznaky v čase', 'zahlenění, bolest, svěžest z denních zápisů'],
    ['navstevy', 'Návštěvy a zprávy', visits.length ? `poslední ${czY([...visits].sort((a, b) => b.date.localeCompare(a.date))[0].date)}` : 'zatím nic'],
    ['vysledky', 'Laboratorní výsledky', lastLab ? `poslední odběr ${czY(lastLab.date)}` : 'zatím nic'],
    ['zprava', 'Zpráva pro lékaře', 'léky, alergie, diagnózy, výsledky, tisk do PDF'],
  ];
  return (
    <div className="list">
      {rows.map(([id, t, d]) => (
        <a className="row" key={id} href={'#/zdravi/' + id}>
          <span className="grow">
            <span className="t">{t}</span>
            <span className="d" style={{ display: 'block' }}>{d}</span>
          </span>
          <Icon n="next" size={20} />
        </a>
      ))}
    </div>
  );
}

// ---------- obecný editor záznamů ----------
type Field = { k: string; label: string; type?: 'text' | 'date' | 'textarea' | 'select' | 'multi'; options?: [string, string][] };

function RecordSheet<T extends Row>({ title, fields, row, onClose, onDelete, extra }: {
  title: string; fields: Field[]; row: T; onClose: (r?: T) => void; onDelete?: () => void; extra?: (r: T, set: (r: T) => void) => ReactNode;
}) {
  const [r, setR] = useState<T>(row);
  const first = fields[0].k;
  return (
    <Sheet title={title} onClose={() => onClose()}>
      {fields.map((f) => (
        <label className="field" key={f.k}>
          <span>{f.label}</span>
          {f.type === 'textarea' ? (
            <textarea className="inp" value={r[f.k] ?? ''} onChange={(e) => setR({ ...r, [f.k]: e.target.value })} />
          ) : f.type === 'select' ? (
            <div className="chips">
              {f.options!.map(([v, l]) => (
                <button type="button" key={v} className="chip" aria-pressed={r[f.k] === v} onClick={() => setR({ ...r, [f.k]: v })}>{l}</button>
              ))}
            </div>
          ) : f.type === 'multi' ? (
            <div className="chips">
              {f.options!.map(([v, l]) => {
                const on = (r[f.k] ?? []).includes(v);
                return (
                  <button type="button" key={v} className="chip" aria-pressed={on}
                    onClick={() => setR({ ...r, [f.k]: on ? r[f.k].filter((x: string) => x !== v) : [...(r[f.k] ?? []), v] })}>{l}</button>
                );
              })}
            </div>
          ) : (
            <input className="inp" type={f.type === 'date' ? 'date' : 'text'} value={r[f.k] ?? ''} onChange={(e) => setR({ ...r, [f.k]: e.target.value })} />
          )}
        </label>
      ))}
      {extra?.(r, setR)}
      <div className="btns">
        {onDelete && <button className="btn danger" onClick={() => { if (confirm('Smazat záznam? Nejde to vrátit.')) onDelete(); }}>Smazat</button>}
        <button className="btn pri" disabled={!String(r[first] ?? '').trim()} onClick={() => onClose(r)}>Uložit</button>
      </div>
    </Sheet>
  );
}

function useEditor<T extends Row>(table: string) {
  const [edit, setEdit] = useState<(T & { isNew?: boolean }) | null>(null);
  const close = (r?: T) => {
    if (r) { const { isNew, ...row } = r as any; put(table, row); }
    setEdit(null);
  };
  return { edit, setEdit, close, del: () => { remove(table, edit!.id); setEdit(null); } };
}

// ---------- profil ----------
export function ProfileScreen() {
  const p = useTable<HealthProfile>('health_profile')[0] ?? ({ id: ids().user_id } as HealthProfile);
  const save = (patch: Partial<HealthProfile>) => put('health_profile', { ...p, ...patch });
  const txt = (k: keyof HealthProfile, label: string, area = false, ph = '') => (
    <label className="field" key={k}>
      <span>{label}</span>
      {area ? (
        <textarea className="inp" placeholder={ph} value={(p[k] as string) ?? ''} onChange={(e) => save({ [k]: e.target.value })} />
      ) : (
        <input className="inp" placeholder={ph} value={(p[k] as string) ?? ''} onChange={(e) => save({ [k]: e.target.value })} />
      )}
    </label>
  );
  const contacts = p.contacts ?? [];
  const setC = (i: number, c: Partial<Contact>) => save({ contacts: contacts.map((x, j) => (j === i ? { ...x, ...c } : x)) });
  return (
    <>
      <Back />
      <Top title="Profil" sub="Ukládá se při psaní. Rodné číslo a adresu sem nepiš." />
      <div className="card">
        {txt('name', 'Jméno')}
        <label className="field">
          <span>Datum narození</span>
          <input className="inp" type="date" value={p.birth ?? ''} onChange={(e) => save({ birth: e.target.value })} />
        </label>
        {txt('insurer', 'Zdravotní pojišťovna')}
        {txt('blood', 'Krevní skupina', false, 'např. A Rh+')}
        {txt('allergies', 'Alergie a nežádoucí reakce na léky', true)}
      </div>
      <section className="sec">
        <h2>Nouzové kontakty</h2>
        {contacts.map((c, i) => (
          <div className="card" key={i}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label className="field" style={{ marginTop: 0 }}><span>Jméno</span>
                <input className="inp" value={c.name} onChange={(e) => setC(i, { name: e.target.value })} /></label>
              <label className="field" style={{ marginTop: 0 }}><span>Vztah</span>
                <input className="inp" value={c.relation ?? ''} onChange={(e) => setC(i, { relation: e.target.value })} /></label>
            </div>
            <label className="field"><span>Telefon</span>
              <input className="inp" type="tel" value={c.phone ?? ''} onChange={(e) => setC(i, { phone: e.target.value })} /></label>
            <button className="btn sm danger" style={{ marginTop: 8 }} onClick={() => save({ contacts: contacts.filter((_, j) => j !== i) })}>Odebrat kontakt</button>
          </div>
        ))}
        <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => save({ contacts: [...contacts, { name: '' }] })}>
          <Icon n="plus" size={20} /> Přidat kontakt
        </button>
      </section>
      <section className="sec">
        <h2>Další údaje</h2>
        <div className="card">
          {txt('gp', 'Praktický lékař', false, 'jméno a telefon')}
          {txt('implants', 'Implantáty, kovy v těle')}
          {txt('donor', 'Dárce orgánů nebo krve')}
          {txt('tetanus', 'Tetanus naposledy')}
          {txt('surgeries', 'Operace a úrazy', true)}
          {txt('important', 'Důležité pro záchranáře (na kartu)', true)}
          {txt('history', 'Anamnéza (rodina, kouření, práce)', true)}
          {txt('doctor_notes', 'Zmínit u lékaře', true)}
        </div>
      </section>
    </>
  );
}

// ---------- léky ----------
const MED_FIELDS: Field[] = [
  { k: 'name', label: 'Název' },
  { k: 'substance', label: 'Účinná látka' },
  { k: 'dose', label: 'Dávkování' },
  { k: 'kind', label: 'Jak', type: 'select', options: Object.entries(MED_KIND) as [string, string][] },
  { k: 'from', label: 'Od', type: 'date' },
  { k: 'to', label: 'Do (prázdné = bez konce)', type: 'date' },
  { k: 'prescriber', label: 'Kdo předepsal' },
  { k: 'note', label: 'Poznámka', type: 'textarea' },
];
export function MedsScreen() {
  const meds = [...useTable<Med>('meds')].sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  const { edit, setEdit, close, del } = useEditor<Med>('meds');
  const cur = activeMeds(meds);
  const old = meds.filter((m) => !cur.includes(m));
  const item = (m: Med) => (
    <button className="row" key={m.id} onClick={() => setEdit(m)}>
      <span className="grow">
        <span className="t">{m.name}</span>
        <span className="d" style={{ display: 'block' }}>
          {[m.dose, MED_KIND[m.kind], m.from && 'od ' + czY(m.from), m.to ? 'do ' + czY(m.to) : m.kind === 'temp' && 'konec nezadaný'].filter(Boolean).join(', ')}
        </span>
      </span>
      {cardMeds([m]).length > 0 && <span className="tag">na kartě</span>}
    </button>
  );
  return (
    <>
      <Back />
      <Top title="Léky" sub="Dočasné léky po datu „do“ samy zmizí z nouzové karty." />
      {cur.length === 0 && <div className="card empty">Žádné aktuální léky.</div>}
      {cur.some((m) => m.kind === 'temp' && !m.to) && (
        <p className="note" style={{ margin: '0 0 10px' }}>Dočasný lék bez data „do“ zůstává na nouzové kartě. Až ho dobereš, otevři ho a konec doplň.</p>
      )}
      <div className="list">{cur.map(item)}</div>
      <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => setEdit({ id: uid(), name: '', kind: 'temp', from: today(), isNew: true })}>
        <Icon n="plus" size={20} /> Přidat lék
      </button>
      {old.length > 0 && (
        <section className="sec">
          <h2>Dřív užívané</h2>
          <div className="list">{old.map(item)}</div>
        </section>
      )}
      {edit && <RecordSheet title={edit.isNew ? 'Nový lék' : 'Upravit lék'} fields={MED_FIELDS} row={edit} onClose={close} onDelete={edit.isNew ? undefined : del} />}
    </>
  );
}

// ---------- omezení ----------
const RESTR_FIELDS: Field[] = [
  { k: 'text', label: 'Co platí (jak to napsal lékař)', type: 'textarea' },
  { k: 'source', label: 'Podle koho' },
  { k: 'from', label: 'Od', type: 'date' },
  { k: 'until', label: 'Do (prázdné = do odvolání)', type: 'date' },
  { k: 'affects', label: 'Ukázat u', type: 'multi', options: [['training', 'Tréninku'], ['steps', 'Kroků'], ['supplements', 'Suplementů'], ['food', 'Jídla']] },
];
export function RestrictionsScreen() {
  const list = [...useTable<Restriction>('restrictions')].sort((a, b) => (b.from ?? '').localeCompare(a.from ?? ''));
  const { edit, setEdit, close, del } = useEditor<Restriction>('restrictions');
  const act = list.filter((r) => isActive(r));
  const old = list.filter((r) => !isActive(r));
  const item = (r: Restriction) => (
    <button className="row" key={r.id} onClick={() => setEdit(r)}>
      <span className="grow">
        <span className="t">{r.text}</span>
        <span className="d" style={{ display: 'block' }}>
          {[r.source, r.from && 'od ' + czY(r.from), r.until ? 'do ' + czY(r.until) : 'do odvolání'].filter(Boolean).join(', ')}
        </span>
      </span>
    </button>
  );
  return (
    <>
      <Back />
      <Top title="Omezení" sub="Ukazují se na obrazovce Dnes a u tréninku." />
      {act.length === 0 && <div className="card empty">Žádné platné omezení.</div>}
      <div className="list">{act.map(item)}</div>
      {act.length > 0 && (
        <p className="muted small" style={{ marginTop: 8 }}>Dokud platí omezení tréninku, aplikace trénink nenabízí a neradí přidávat. Až ho lékař zruší, otevři ho a nastav „Do“, nebo na Dnes klepni na „Už neplatí“.</p>
      )}
      <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => setEdit({ id: uid(), text: '', from: today(), affects: ['training'], isNew: true })}>
        <Icon n="plus" size={20} /> Přidat omezení
      </button>
      {old.length > 0 && (
        <section className="sec"><h2>Skončená</h2><div className="list">{old.map(item)}</div></section>
      )}
      {edit && <RecordSheet title={edit.isNew ? 'Nové omezení' : 'Upravit omezení'} fields={RESTR_FIELDS} row={edit} onClose={close} onDelete={edit.isNew ? undefined : del} />}
    </>
  );
}

// ---------- diagnózy ----------
const DIAG_FIELDS: Field[] = [
  { k: 'text', label: 'Popis (jak ho napsal lékař)', type: 'textarea' },
  { k: 'date', label: 'Od', type: 'date' },
  { k: 'status', label: 'Stav', type: 'select', options: [['open', 'Řeší se'], ['closed', 'Uzavřeno']] },
  { k: 'note', label: 'Poznámka', type: 'textarea' },
];
export function DiagnosesScreen() {
  const list = [...useTable<Diagnosis>('diagnoses')].sort((a, b) => +(a.status === 'closed') - +(b.status === 'closed') || (b.date ?? '').localeCompare(a.date ?? ''));
  const { edit, setEdit, close, del } = useEditor<Diagnosis>('diagnoses');
  return (
    <>
      <Back />
      <Top title="Diagnózy a problémy" />
      {list.length === 0 && <div className="card empty">Zatím nic.</div>}
      <div className="list">
        {list.map((d) => (
          <button className={'row' + (d.status === 'closed' ? ' off' : '')} key={d.id} onClick={() => setEdit(d)}>
            <span className="grow">
              <span className="t">{d.text}</span>
              <span className="d" style={{ display: 'block' }}>{[d.date && czY(d.date), d.note].filter(Boolean).join(', ')}</span>
            </span>
            <span className={'tag' + (d.status === 'open' ? ' go' : '')}>{d.status === 'open' ? 'řeší se' : 'uzavřeno'}</span>
          </button>
        ))}
      </div>
      <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => setEdit({ id: uid(), text: '', date: today(), status: 'open', isNew: true })}>
        <Icon n="plus" size={20} /> Přidat
      </button>
      {edit && <RecordSheet title={edit.isNew ? 'Nový záznam' : 'Upravit záznam'} fields={DIAG_FIELDS} row={edit} onClose={close} onDelete={edit.isNew ? undefined : del} />}
    </>
  );
}

// ---------- návštěvy a zprávy ----------
const VISIT_FIELDS: Field[] = [
  { k: 'date', label: 'Datum', type: 'date' },
  { k: 'where', label: 'Kde (lékař, oddělení)' },
  { k: 'why', label: 'Proč' },
  { k: 'conclusion', label: 'Závěr', type: 'textarea' },
];
async function openFile(id: string) {
  const f = await getFile(id);
  if (!f) return alert('Soubor v tomhle zařízení není. Přílohy se nepřenáší zálohou, nahraj ho znovu.');
  window.open(URL.createObjectURL(f.blob), '_blank');
}
export function VisitsScreen() {
  const list = [...useTable<Visit>('visits')].sort((a, b) => b.date.localeCompare(a.date));
  const { edit, setEdit, close, del } = useEditor<Visit>('visits');
  return (
    <>
      <Back />
      <Top title="Návštěvy a zprávy" sub="Přiložené soubory zůstávají jen v tomhle zařízení." />
      {list.length === 0 && <div className="card empty">Zatím nic.</div>}
      {list.map((v) => (
        <div className="card" key={v.id}>
          <div className="split" style={{ alignItems: 'flex-start' }}>
            <div>
              <p className="muted small">{czY(v.date)}{v.where ? ', ' + v.where : ''}</p>
              <p style={{ fontWeight: 600 }}>{v.why}</p>
            </div>
            <button className="round" aria-label="Upravit návštěvu" onClick={() => setEdit(v)}><Icon n="vice" size={20} /></button>
          </div>
          {v.conclusion && <p className="small" style={{ marginTop: 6 }}>{v.conclusion}</p>}
          {!!v.file_ids?.length && (
            <div className="chips" style={{ marginTop: 10 }}>
              {v.file_ids.map((f, i) => (
                <button className="chip" key={f} onClick={() => openFile(f)}><Icon n="file" size={18} /> {v.file_names?.[i] ?? 'soubor'}</button>
              ))}
            </div>
          )}
        </div>
      ))}
      <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => setEdit({ id: uid(), date: today(), isNew: true })}>
        <Icon n="plus" size={20} /> Přidat návštěvu
      </button>
      {edit && (
        <RecordSheet
          title={edit.isNew ? 'Nová návštěva' : 'Upravit návštěvu'}
          fields={VISIT_FIELDS}
          row={edit}
          onClose={close}
          onDelete={edit.isNew ? undefined : () => { edit.file_ids?.forEach(deleteFile); del(); }}
          extra={(r, set) => (
            <div className="field">
              <span>Přílohy (PDF, fotky zprávy)</span>
              <div className="chips">
                {(r.file_ids ?? []).map((f, i) => (
                  <button type="button" className="chip" key={f} onClick={() => {
                    if (!confirm('Odebrat přílohu?')) return;
                    deleteFile(f);
                    set({ ...r, file_ids: r.file_ids!.filter((x) => x !== f), file_names: r.file_names?.filter((_, j) => j !== i) });
                  }}>{r.file_names?.[i] ?? 'soubor'} <Icon n="x" size={16} /></button>
                ))}
                <label className="chip">
                  <Icon n="plus" size={18} /> Přiložit
                  <input type="file" accept="application/pdf,image/*" multiple hidden onChange={async (e) => {
                    const files = [...(e.target.files ?? [])];
                    const idsNew = await Promise.all(files.map(putFile));
                    set({ ...r, file_ids: [...(r.file_ids ?? []), ...idsNew], file_names: [...(r.file_names ?? []), ...files.map((f) => f.name)] });
                  }} />
                </label>
              </div>
            </div>
          )}
        />
      )}
    </>
  );
}

// ---------- laboratorní výsledky ----------
export function LabsScreen({ name }: { name?: string }) {
  const labs = [...useTable<Lab>('labs')].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'cs'));
  const [add, setAdd] = useState(false);
  const [onlyOut, setOnlyOut] = useState(false);
  if (name) {
    const rows = labs.filter((l) => l.name === name).sort((a, b) => a.date.localeCompare(b.date));
    const pts = rows.filter((l) => l.value != null).map((l) => ({ x: l.date, y: l.value! }));
    const last = rows[rows.length - 1];
    return (
      <>
        <Back to="#/zdravi/vysledky" label="Výsledky" />
        <Top title={name} sub={last ? `${last.unit ?? ''}${rangeText(last) ? ', norma ' + rangeText(last) : ''}` : ''} />
        <div className="card"><Chart points={pts} unit={last?.unit} /></div>
        <div className="list" style={{ marginTop: 10 }}>
          {[...rows].reverse().map((l) => (
            <div className="row" key={l.id}>
              <span className="grow t">{czY(l.date)}{l.note ? <span className="d" style={{ display: 'block' }}>{l.note}</span> : null}</span>
              <b className={outOfRange(l) ? 'out' : ''}>{labValue(l)} {l.unit}</b>
              <button className="round" aria-label="Smazat hodnotu" onClick={() => confirm('Smazat hodnotu?') && remove('labs', l.id)}><Icon n="x" size={18} /></button>
            </div>
          ))}
        </div>
      </>
    );
  }
  const dates = [...new Set(labs.map((l) => l.date))];
  return (
    <>
      <Back />
      <Top title="Výsledky" sub="Červeně je hodnota mimo rozmezí, které uvedla laboratoř." />
      <div className="btns">
        <button className="btn pri" style={{ flex: 1 }} onClick={() => setAdd(true)}><Icon n="plus" size={20} /> Přidat odběr</button>
        <button className="chip" aria-pressed={onlyOut} onClick={() => setOnlyOut(!onlyOut)}>Jen mimo normu</button>
      </div>
      {dates.length === 0 && <div className="card empty" style={{ marginTop: 10 }}>Zatím žádné výsledky.</div>}
      {dates.map((d) => {
        const rows = labs.filter((l) => l.date === d && (!onlyOut || outOfRange(l))).sort((a, b) => +outOfRange(b) - +outOfRange(a));
        if (!rows.length) return null;
        return (
          <section className="sec" key={d}>
            <h2>Odběr {czY(d)} <small>{rows.filter(outOfRange).length} mimo normu</small></h2>
            <div className="list">
              {rows.map((l) => (
                <a className="row lab" key={l.id} href={'#/zdravi/vysledky/' + encodeURIComponent(l.name)}>
                  <span className="grow">
                    <span className="t">{l.name}</span>
                    <span className="d" style={{ display: 'block' }}>{[rangeText(l) && 'norma ' + rangeText(l), l.note].filter(Boolean).join(', ')}</span>
                  </span>
                  <b className={outOfRange(l) ? 'out' : ''}>{labValue(l)}<small> {l.unit}</small></b>
                </a>
              ))}
            </div>
          </section>
        );
      })}
      {add && <AddLabs onClose={() => setAdd(false)} />}
    </>
  );
}

function AddLabs({ onClose }: { onClose: () => void }) {
  const [date, setDate] = useState(today());
  const [text, setText] = useState('');
  const parsed = parseLabs(text, date);
  return (
    <Sheet title="Přidat odběr" onClose={onClose}>
      <label className="field">
        <span>Datum odběru</span>
        <input className="inp" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="field">
        <span>Hodnoty, jedna na řádek</span>
        <textarea
          className="inp"
          style={{ minHeight: 140, fontSize: 15 }}
          placeholder={'Název hodnota jednotka norma\nnapř. Sodík 140 mmol/l 136-145'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <p className="muted small" style={{ marginTop: 6 }}>Text můžeš vložit přímo ze zprávy. Co se nerozpozná, se neuloží, uvidíš to v náhledu.</p>
      {parsed.length > 0 && (
        <div className="list" style={{ marginTop: 10 }}>
          {parsed.map((l, i) => (
            <div className="row" key={i}>
              <span className="grow t">{l.name}<span className="d" style={{ display: 'block' }}>{rangeText(l as Lab) ? 'norma ' + rangeText(l as Lab) : 'bez normy'}</span></span>
              <b className={outOfRange(l as Lab) ? 'out' : ''}>{labValue(l as Lab)} {l.unit}</b>
            </div>
          ))}
        </div>
      )}
      <div className="btns">
        <button className="btn" onClick={onClose}>Zrušit</button>
        <button className="btn pri" disabled={!parsed.length} onClick={() => { parsed.forEach((l) => put('labs', { id: uid(), ...l })); onClose(); }}>
          Uložit {parsed.length || ''} hodnot
        </button>
      </div>
    </Sheet>
  );
}

// ---------- nouzová karta ----------
export function EmergencyCard() {
  const p = useTable<HealthProfile>('health_profile')[0];
  const meds = cardMeds(useTable<Med>('meds'));
  const missing = '[doplnit]';
  const age = p?.birth ? czY(p.birth) : '';
  return (
    <>
      <a className="back" href="#/dnes" onClick={(e) => { if (history.length > 1) { e.preventDefault(); history.back(); } }}>
        <Icon n="back" size={20} /> Zpět
      </a>
      <div className="sos-screen">
        <p className="sos-head"><Icon n="karta" size={22} /> Zdravotní informace</p>
        <h1>{p?.name || missing}</h1>
        <p className="sos-sub">{[age && 'narozen ' + age, p?.insurer && 'pojišťovna ' + p.insurer].filter(Boolean).join(', ')}</p>
        <dl>
          <dt>Krevní skupina</dt><dd className={p?.blood ? '' : 'todo'}>{p?.blood || missing}</dd>
          <dt>Alergie</dt><dd>{p?.allergies || 'neuvedeno'}</dd>
          <dt>Léky</dt>
          <dd>{meds.length ? meds.map((m) => <span key={m.id} style={{ display: 'block' }}>{m.name}{m.dose ? `, ${m.dose}` : ''}{m.substance ? ` (${m.substance})` : ''}</span>) : 'žádné'}</dd>
          {p?.important && <><dt>Důležité</dt><dd>{p.important}</dd></>}
          {p?.implants && <><dt>Implantáty</dt><dd>{p.implants}</dd></>}
        </dl>
        <h2>V nouzi volejte</h2>
        {(p?.contacts ?? []).filter((c) => c.name).length === 0 && <p className="todo">Nouzový kontakt {missing}</p>}
        {(p?.contacts ?? []).filter((c) => c.name).map((c, i) => (
          <a key={i} className="sos-call" href={c.phone ? 'tel:' + c.phone.replace(/\s/g, '') : undefined}>
            <span>{c.name}{c.relation ? `, ${c.relation}` : ''}</span>
            <b>{c.phone}</b>
          </a>
        ))}
        {p?.gp && <p style={{ marginTop: 10 }}>Praktický lékař: {p.gp}</p>}
      </div>
      <div className="btns no-print" style={{ marginTop: 14 }}>
        <button className="btn pri" style={{ flex: 1 }} onClick={() => print()}>Vytisknout do peněženky</button>
        <a className="btn" href="#/zdravi/profil" style={{ textDecoration: 'none', color: 'inherit' }}>Upravit</a>
      </div>
      <p className="muted small no-print" style={{ marginTop: 10 }}>
        Na kartě jsou dlouhodobé léky a dočasné, dokud neskončí. Léky „jen při potížích“ na ní nejsou.
        Nouzová karta je vidět i bez PINu. Na zamčeném telefonu ji ale neuvidí nikdo: k tomu slouží Zdravotní ID v iPhonu.
      </p>

      {/* tisk: dvě karty 85,6 × 54 mm */}
      <div className="wallet print-only">
        <div className="wcard">
          <div className="whead"><span>ZDRAVOTNÍ INFORMACE</span><small>stav k {czY(today())}</small></div>
          <div className="wrow">
            <div style={{ flex: 1 }}>
              <div className="wl">Jméno</div><p className="wbig">{p?.name || missing}</p>
              <div className="wl">Narozen</div><p>{age}{p?.insurer ? `, pojišťovna ${p.insurer}` : ''}</p>
            </div>
            <div className="wblood"><div className="wl">Krevní skupina</div><div className="wbig">{p?.blood || missing}</div></div>
          </div>
          <div className="wl">Alergie</div><p>{p?.allergies || 'neuvedeno'}</p>
          <div className="wl">Léky</div><p>{meds.map((m) => `${m.name}${m.dose ? ' ' + m.dose : ''}`).join(', ') || 'žádné'}</p>
          {p?.important && <><div className="wl">Důležité</div><p>{p.important}</p></>}
        </div>
        <div className="wcard">
          <div className="whead"><span>V NOUZI VOLEJTE</span><small>ICE</small></div>
          {(p?.contacts ?? []).filter((c) => c.name).map((c, i) => (
            <div key={i}><div className="wl">Nouzový kontakt {i + 1}</div><p>{c.name}{c.relation ? `, ${c.relation}` : ''}, {c.phone}</p></div>
          ))}
          {!(p?.contacts ?? []).some((c) => c.name) && <><div className="wl">Nouzový kontakt</div><p>{missing}</p></>}
          <div className="wl">Praktický lékař</div><p>{p?.gp || missing}</p>
          {p?.surgeries && <><div className="wl">Operace, úrazy</div><p>{p.surgeries}</p></>}
          <div className="wl">Implantáty</div><p>{p?.implants || missing}</p>
        </div>
      </div>
    </>
  );
}

// ---------- zpráva pro lékaře ----------
export function DoctorReport() {
  const p = useTable<HealthProfile>('health_profile')[0];
  const meds = activeMeds(useTable<Med>('meds'));
  const diag = useTable<Diagnosis>('diagnoses').filter((d) => d.status === 'open');
  const supps = useTable<Row>('supplements');
  const labs = useTable<Lab>('labs');
  const days = useTable<Day>('days');
  const metrics = useTable<Metric>('metrics');
  const from = addDays(today(), -29);
  const symptoms = SYMPTOMS.map((s) => ({ ...s, v: symptomPoints(days, s.id, from, today()).map((x) => x.y) })).filter((s) => s.v.length);
  const avgOf = (t: string) => mean(metrics.filter((m) => m.type === t && m.date >= from).map((m) => m.value));
  const body = ([['weight', 'váha', 'kg'], ['sleep_h', 'spánek', 'h'], ['wakeups', 'probuzení', '×'], ['rhr', 'klidový tep', '/min']] as const)
    .map(([t, l, u]) => { const v = avgOf(t); return v == null ? '' : `${l} ${num(v)} ${u}`; }).filter(Boolean);
  const limits = useRestrictions();
  const lastDate = [...labs].sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
  const last = labs.filter((l) => l.date === lastDate).sort((a, b) => +outOfRange(b) - +outOfRange(a) || a.name.localeCompare(b.name, 'cs'));
  return (
    <>
      <div className="no-print">
        <Back />
        <div className="btns" style={{ margin: '18px 0 8px' }}>
          <button className="btn pri" style={{ flex: 1 }} onClick={() => print()}>Tisk nebo uložit jako PDF</button>
        </div>
        <p className="muted small">V okně tisku zvol „Uložit jako PDF“.</p>
      </div>
      <article className="report">
        <h1>Zdravotní přehled</h1>
        <p>{p?.name}{p?.birth ? `, nar. ${czY(p.birth)}` : ''}{p?.insurer ? `, pojišťovna ${p.insurer}` : ''}. Stav k {czY(today())}.</p>
        <h2>Alergie</h2>
        <p>{p?.allergies || 'neuvedeno'}{p?.blood ? `. Krevní skupina ${p.blood}.` : ''}</p>
        <h2>Léky</h2>
        <table>
          <thead><tr><th>Lék</th><th>Dávkování</th><th>Od - do</th><th>Předepsal</th></tr></thead>
          <tbody>
            {meds.map((m) => (
              <tr key={m.id}><td>{m.name}{m.substance ? ` (${m.substance})` : ''}</td><td>{m.dose} <span className="muted">{MED_KIND[m.kind]}</span></td><td>{czY(m.from)}{m.to ? ' - ' + czY(m.to) : ''}</td><td>{m.prescriber}</td></tr>
            ))}
          </tbody>
        </table>
        {supps.length > 0 && <p className="small">Doplňky: {supps.map((s) => `${s.name}${s.dose ? ' ' + s.dose : ''}${s.status === 'paused' ? ' (pozastaveno)' : ''}`).join(', ')}.</p>}
        <h2>Řešené problémy</h2>
        <ul>{diag.map((d) => <li key={d.id}>{d.date ? czY(d.date) + ': ' : ''}{d.text}{d.note ? `. ${d.note}` : ''}</li>)}</ul>
        {limits.length > 0 && <p className="small">Platná omezení: {limits.map((r) => r.text).join('; ')}.</p>}
        {(symptoms.length > 0 || body.length > 0) && (
          <>
            <h2>Vlastní zápisy za 30 dní</h2>
            {symptoms.length > 0 && (
              <table>
                <thead><tr><th>Příznak</th><th>Průměr</th><th>Rozmezí</th><th>Zapsaných dní</th></tr></thead>
                <tbody>{symptoms.map((s) => <tr key={s.id}><td>{s.name} ({s.range[0]}-10)</td><td>{num(mean(s.v))}</td><td>{Math.min(...s.v)}-{Math.max(...s.v)}</td><td>{s.v.length}</td></tr>)}</tbody>
              </table>
            )}
            {body.length > 0 && <p className="small">Průměry: {body.join(', ')}.</p>}
          </>
        )}
        {p?.surgeries && <><h2>Operace a úrazy</h2><p>{p.surgeries}</p></>}
        {p?.history && <><h2>Anamnéza</h2><p style={{ whiteSpace: 'pre-line' }}>{p.history}</p></>}
        {last.length > 0 && (
          <>
            <h2>Poslední výsledky ({czY(lastDate)})</h2>
            <table>
              <thead><tr><th>Hodnota</th><th>Výsledek</th><th>Norma</th></tr></thead>
              <tbody>
                {last.map((l) => (
                  <tr key={l.id} className={outOfRange(l) ? 'out' : ''}><td>{l.name}</td><td>{labValue(l)} {l.unit}{l.note ? ` (${l.note})` : ''}</td><td>{rangeText(l)}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {p?.doctor_notes && <><h2>Chci zmínit</h2><p style={{ whiteSpace: 'pre-line' }}>{p.doctor_notes}</p></>}
      </article>
    </>
  );
}

export { go };
