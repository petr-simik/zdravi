import { useEffect, useState } from 'react';
import { Icon } from './ui';
import { get, importAll, useTable } from './lib/store';
import { addRest, stopRest, useRest } from './lib/timer';
import Today from './screens/Today';
import { TrainingHome, WorkoutDetail, SessionScreen, ExerciseScreen, PlanEditor } from './screens/Training';
import Metrics from './screens/Metrics';
import Report from './screens/Report';
import Symptoms from './screens/Symptoms';
import Health from './screens/Health';
import More, { HabitsScreen } from './screens/More';
import {
  DiagnosesScreen, DoctorReport, EmergencyCard, LabsScreen, LockGate, MedsScreen, ProfileScreen, RestrictionsScreen, VisitsScreen,
} from './screens/Medical';

const MEDICAL: Record<string, (r: string[]) => JSX.Element> = {
  profil: () => <ProfileScreen />,
  leky: () => <MedsScreen />,
  omezeni: () => <RestrictionsScreen />,
  diagnozy: () => <DiagnosesScreen />,
  navstevy: () => <VisitsScreen />,
  vysledky: (r) => <LabsScreen name={r[2] ? decodeURIComponent(r[2]) : undefined} />,
  zprava: () => <DoctorReport />,
  priznaky: () => <Symptoms />,
};

const TABS = [
  ['dnes', 'Dnes'],
  ['trenink', 'Trénink'],
  ['metriky', 'Metriky'],
  ['zdravi', 'Zdraví'],
  ['vice', 'Více'],
];

function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [r, setR] = useState(read);
  useEffect(() => {
    const h = () => {
      setR(read());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', h);
    return () => removeEventListener('hashchange', h);
  }, []);
  return r;
}

function Welcome() {
  const [err, setErr] = useState('');
  const load = async (file?: File) => {
    if (!file) return;
    try {
      const text = await file!.text();
      const dump = JSON.parse(text);
      if (!dump.tables) throw new Error();
      if (!dump.tables.profiles?.length) dump.tables.profiles = [{ id: 'me', household_id: 'home', name: '' }];
      importAll(dump);
    } catch {
      setErr('Soubor se nepodařilo načíst. Vyber soubor seed.json nebo zálohu z aplikace Zdraví.');
    }
  };
  return (
    <div className="app">
      <div className="welcome">
        <h1>
          Zdra<span>ví</span>
        </h1>
        <p className="muted">
          Trénink, návyky, metriky a suplementy na jednom místě. Data zůstávají jen v tomhle zařízení.
        </p>
        <label className="btn pri wide">
          Nahrát můj plán ze souboru
          <input type="file" accept="application/json,.json" hidden onChange={(e) => load(e.target.files?.[0])} />
        </label>
        <button className="btn ghost wide" onClick={() => importAll({ tables: { profiles: [{ id: 'me', household_id: 'home', name: '' }] } })}>
          Začít s prázdnou aplikací
        </button>
        {err && <p role="alert" style={{ color: 'var(--warn)' }}>{err}</p>}
      </div>
    </div>
  );
}

// Pauza mezi sériemi: běží nad celou aplikací, i když si mezitím otevřeš techniku cviku.
function RestTimer({ nav }: { nav: boolean }) {
  const left = useRest();
  if (!left) return null;
  return (
    <div className={'timer' + (nav ? '' : ' low')} role="timer" aria-label="Pauza">
      <div>
        <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}<small>pauza</small></b>
        <button className="btn" onClick={() => addRest(30)}>+30 s</button>
        <button className="btn" onClick={stopRest}>Přeskočit</button>
      </div>
    </div>
  );
}

function Notices() {
  const [update, setUpdate] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const u = () => setUpdate(true), f = () => setFailed(true);
    addEventListener('zdravi-nova-verze', u);
    addEventListener('zdravi-chyba-zapisu', f);
    return () => { removeEventListener('zdravi-nova-verze', u); removeEventListener('zdravi-chyba-zapisu', f); };
  }, []);
  if (failed)
    return (
      <div className="tip bad" role="alert">
        <span className="grow">Poslední zápis se do telefonu neuložil. Zkontroluj volné místo, načti aplikaci znovu a zapiš ho ještě jednou.</span>
        <button className="btn sm" onClick={() => location.reload()}>Načíst</button>
      </div>
    );
  if (update)
    return (
      <div className="tip" role="status">
        <span className="grow">Je tu nová verze aplikace.</span>
        <button className="btn sm" onClick={() => location.reload()}>Načíst</button>
      </div>
    );
  return null;
}

export default function App() {
  const r = useRoute();
  useTable('sessions');
  const profiles = useTable('profiles');
  if (!profiles.length) return <Welcome />;

  if (r[0] === 'karta')
    return <main className="app"><EmergencyCard /></main>;
  const tab = r[0] && TABS.some((t) => t[0] === r[0]) ? r[0] : 'dnes';
  let screen;
  if (tab === 'zdravi' && r[1] && MEDICAL[r[1]]) screen = <LockGate>{MEDICAL[r[1]](r)}</LockGate>;
  else if (tab === 'trenink') {
    if (r[1] === 'w' && r[2]) screen = <WorkoutDetail id={r[2]} />;
    else if (r[1] === 's' && r[2]) screen = <SessionScreen key={r[2]} id={r[2]} />;
    else if (r[1] === 'c' && r[2]) screen = <ExerciseScreen id={r[2]} />;
    else if (r[1] === 'upravit' && r[2]) screen = <PlanEditor id={r[2]} />;
    else screen = <TrainingHome />;
  } else if (tab === 'metriky') screen = r[1] === 'souhrn' ? <Report /> : <Metrics />;
  else if (tab === 'zdravi') screen = <Health />;
  else if (tab === 'vice') screen = r[1] === 'navyky' ? <HabitsScreen /> : <More />;
  else screen = <Today />;

  // Při rozdělaném tréninku spodní lišta zmizí: víc místa a žádný překlik.
  const s = tab === 'trenink' && r[1] === 's' ? get('sessions', r[2]) : undefined;
  const nav = !(s && !s.finished_at);
  return (
    <>
      <main className="app"><Notices />{screen}</main>
      <RestTimer nav={nav} />
      {nav && <nav className="nav" aria-label="Hlavní">
        <div>
          {TABS.map(([id, label]) => (
            <a key={id} href={'#/' + id} aria-current={tab === id ? 'page' : undefined}>
              <Icon n={id} />
              {label}
            </a>
          ))}
        </div>
      </nav>}
    </>
  );
}
