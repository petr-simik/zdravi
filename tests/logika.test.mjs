// Testy logiky bez prohlížeče. Spuštění: npm test. Data jsou smyšlená.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const dir = mkdtempSync(join(tmpdir(), 'zdravi-test-'));
const out = await build({
  stdin: {
    contents: ['store', 'model', 'health', 'summary'].map((m) => `export * as ${m} from './src/lib/${m}';`).join('\n'),
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, format: 'esm', platform: 'node', write: false, banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" },
});
let n = 0;
let store, model, health, summary;
beforeEach(async () => {
  mem.clear();
  const f = join(dir, `lib${n++}.mjs`); // čistý stav pro každý test
  writeFileSync(f, out.outputFiles[0].text);
  ({ store, model, health, summary } = await import(pathToFileURL(f).href));
});

const item = (x = {}) => ({ exercise_id: 'drep', sets: 3, reps_min: 10, reps_max: 10, unit: 'op', ...x });
const entry = (x = {}, set = {}) => ({ exercise_id: 'drep', target: item(), sets: Array.from({ length: 3 }, () => ({ weight: 40, reps: 10, rpe: 7, done: true, ...set })), ...x });

test('záloha z jiného telefonu se převede na místního uživatele', () => {
  const old = 'stary-telefon';
  const dump = { tables: {
    profiles: [{ id: old, user_id: old, name: 'Test', household_id: 'dum', training: { warmup: ['a'] } }],
    health_profile: [{ id: old, user_id: old, blood: 'X' }],
    days: [{ id: old + ':2026-01-05', user_id: old, date: '2026-01-05', habits: { voda: 3 }, supplements: {} }],
    metrics: [{ id: 'm1', user_id: old, date: '2026-01-05', type: 'weight', value: 80 }],
  } };
  store.importAll(dump);
  const me = store.ids().user_id;
  assert.notEqual(me, old);
  assert.deepEqual(store.get('profiles', me).training.warmup, ['a']);
  assert.equal(store.get('health_profile', me).blood, 'X');
  assert.equal(store.get('days', me + ':2026-01-05').habits.voda, 3);
  assert.equal(store.get('metrics', 'm1').user_id, me);
  assert.equal(store.all('profiles').length, 1);
});

test('druhé nahrání se slučováním nic nepřepíše', () => {
  const dump = { merge: true, tables: { health_tasks: [{ id: 'u1', title: 'A' }], health_profile: [{ id: 'me', user_id: 'me', blood: 'X' }] } };
  assert.deepEqual(store.importAll(dump), { added: 2, skipped: 0 });
  store.put('health_tasks', { ...store.get('health_tasks', 'u1'), done: true });
  assert.deepEqual(store.importAll(dump), { added: 0, skipped: 2 });
  assert.equal(store.get('health_tasks', 'u1').done, true);
});

test('rada k váze: přidat, chybějící RPE, bolest, dlouhá pauza', () => {
  const { advice } = model;
  assert.equal(advice(entry(), 3, 3).kind, 'up');
  assert.deepEqual(advice(entry(), 3, 3).steps, [2.5, 5]);
  assert.deepEqual(advice(entry({}, { weight: 12 }), 3, 3).steps, [1, 2, 2.5]);
  assert.equal(advice(entry({}, { rpe: 8 }), 3, 3), undefined);
  assert.equal(advice(entry({}, { rpe: null }), 3, 3).kind, 'info');
  assert.equal(advice(entry({ pain: 5 }), 3, 3).kind, 'easy');
  assert.equal(advice(entry({ pain: 3 }), 3, 3).kind, 'up');
  assert.equal(advice(entry(), 14, 3).kind, 'gap');
  assert.equal(advice(entry({ pain: 5 }), 30, 3).kind, 'easy');
  assert.equal(advice(undefined, 30, 3), undefined);
});

test('„minule“ u starého zápisu nebere novější trénink', () => {
  const mk = (id, date, weight) => store.put('sessions', { id, workout_id: 'w', code: 'A', date, finished_at: date + 'T18:00:00Z', entries: [entry({}, { weight })] });
  const a = mk('a', '2026-01-01', 30), b = mk('b', '2026-01-08', 35);
  mk('c', '2026-01-15', 40);
  assert.equal(model.lastEntry('drep', a), undefined);
  assert.equal(model.lastEntry('drep', b).sets[0].weight, 30);
  assert.equal(model.lastEntry('drep').sets[0].weight, 40);
  assert.equal(model.gapDays('2026-01-15', 'c'), 7);
  assert.equal(model.gapDays('2026-02-05'), 21);
});

test('část dne ze slov, z hodiny a z nastavení', () => {
  const p = (name, x = {}) => model.partOf({ name, ...x });
  assert.equal(p('Něco ráno'), 'rano');
  assert.equal(p('Procházka po večeři'), 'vecer');
  assert.equal(p('Jídlo 3 h před spaním'), 'vecer');
  assert.equal(p('Káva do 14:00'), 'den');
  assert.equal(p('Konec práce do 21:15'), 'vecer');
  assert.equal(p('Tableta', { time: 'večer' }), 'vecer');
  assert.equal(p('Tableta', { time: 'večer', part: 'rano' }), 'rano');
  assert.equal(p('Voda'), 'den');
});

test('popisky', () => {
  assert.equal(model.repsLabel(item({ sets: 1, reps_min: 900, reps_max: 900, unit: 's' })), '15 min');
  assert.equal(model.repsLabel(item({ reps_min: 20, reps_max: 30, unit: 's', per_side: true })), '3×20-30 s na stranu');
  assert.equal(model.repsLabel(item({ reps_min: 8, reps_max: 10 })), '3×8-10');
  assert.equal(model.plural(1, 'cvik', 'cviky', 'cviků'), '1 cvik');
  assert.equal(model.plural(5, 'cvik', 'cviky', 'cviků'), '5 cviků');
});

test('platnost omezení a ukončení', () => {
  const r = store.put('restrictions', { id: 'r', text: 'klid', from: '2026-01-01', affects: ['training'] });
  assert.equal(health.isActive(r), true);
  health.endRestriction(r);
  assert.equal(health.isActive(store.get('restrictions', 'r')), false);
});

test('laboratorní řádky', () => {
  const [a, b] = health.parseLabs('Hodnota A 12,5 g/l 10-20\nHodnota B < 1 mg/l', '2026-01-01');
  assert.deepEqual([a.value, a.unit, a.low, a.high], [12.5, 'g/l', 10, 20]);
  assert.equal(b.value, null);
  assert.equal(b.text, 'pod 1');
});

test('souhrn: zdravotní část jen na požádání, značky až od 3 dnů', () => {
  const days = Array.from({ length: 8 }, (_, i) => ({ id: 'd' + i, date: `2026-01-0${i + 1}`, habits: { v: i }, supplements: {}, evening: { mucus: i, tags: i < 3 ? ['káva'] : [], note: i ? '' : 'tajné' } }));
  const d = { days, sessions: [{ id: 's', code: 'A', date: '2026-01-05', workout_id: 'w', entries: [entry()] }], workouts: [{ id: 'w', code: 'A', weekday: 1, items: [] }],
    exercises: [{ id: 'drep', name: 'Dřep' }], metrics: [{ id: 'm', type: 'steps', date: '2026-01-02', value: 5000 }], habits: [{ id: 'v', name: 'Voda', kind: 'count', target: 5, order: 1 }],
    phases: [{ id: 'f', name: 'Fáze', start: '2026-01-01', end: '2026-01-31', goals: [{ text: 'cíl' }], steps: [{ until: '2026-01-31', target: 4000 }] }], restrictions: [{ id: 'r', text: 'klid', affects: [] }] };
  const off = summary.buildSummary(d, '2026-01-01', '2026-01-08', false);
  assert.match(off, /Hotovo 1, v plánu bylo 1/);
  assert.match(off, /Dřep \(3×10\): 40 kg × 10, RPE 7/);
  assert.match(off, /cíl splněný 1 z 1 zapsaného dne/);
  assert.match(off, /Voda \(cíl 5\): 3×/);
  assert.doesNotMatch(off, /Zahlenění|tajné|klid/);
  const on = summary.buildSummary(d, '2026-01-01', '2026-01-08', true);
  assert.match(on, /Zahlenění: průměr 3,5, rozmezí 0-7, 8 zápisů/);
  assert.match(on, /tajné/);
  assert.match(on, /klid \(do odvolání\)/);
  assert.deepEqual(summary.byTag(days, 'mucus', '2026-01-01', '2026-01-08'), [{ tag: 'káva', on: 1, nOn: 3, off: 5, nOff: 5 }]);
  assert.deepEqual(summary.byTag(days, 'mucus', '2026-01-02', '2026-01-08'), []);
});

test('skončená fáze jde shrnout i po termínu, i s omezením, které mezitím skončilo', () => {
  const phases = [
    { id: 'f0', name: 'Fáze 0', start: '2026-01-01', end: '2026-01-31', goals: [], steps: [] },
    { id: 'f1', name: 'Fáze 1', start: '2026-02-01', end: '2026-03-31', goals: [], steps: [] },
  ];
  assert.equal(model.currentPhase(phases, '2026-02-01').id, 'f1');
  assert.equal(model.endedPhase(phases, '2026-01-31'), undefined);
  assert.equal(model.endedPhase(phases, '2026-02-01').id, 'f0');
  assert.equal(model.endedPhase(phases, '2026-02-08'), undefined);
  const base = { days: [], sessions: [], workouts: [], exercises: [], metrics: [], habits: [], phases };
  const restrictions = [
    { id: 'a', text: 'klid', from: '2026-01-10', until: '2026-01-20', affects: ['training'] },
    { id: 'b', text: 'pozdejsi', from: '2026-02-05', affects: [] },
    { id: 'c', text: 'drivejsi', from: '2025-12-01', until: '2025-12-20', affects: [] },
  ];
  const t = summary.buildSummary({ ...base, restrictions }, '2026-01-01', '2026-01-31', true);
  assert.match(t, /Fáze 0, den 31 z 31/);
  assert.match(t, /klid \(od 10\. 1\. do 20\. 1\.\)/);
  assert.doesNotMatch(t, /pozdejsi|drivejsi/);
});

test('zpětný zápis tréninku nemá čas začátku', () => {
  const w = { id: 'w', code: 'A', name: 'A', weekday: 1, items: [item()] };
  assert.equal(model.startSession(w, '2026-01-05').started_at, undefined);
  assert.ok(model.startSession(w).started_at);
});

test('rozsahy opakování: převod a postup opakování, pak váha', () => {
  const { toRange, advice, repsLabel } = model;
  const r = (n, x = {}) => { const t = toRange(item({ reps_min: n, reps_max: n, ...x })); return `${t.reps_min}-${t.reps_max}`; };
  assert.deepEqual([5, 8, 10, 12, 15].map((n) => r(n)), ['5-6', '8-10', '10-12', '12-15', '15-20']);
  assert.equal(r(30, { unit: 'm' }), '30-30');
  const ranged = item({ reps_min: 8, reps_max: 10 });
  assert.equal(toRange(ranged), ranged);

  // Minule 3×10 podle starého pevného plánu, dnes platí 10-12: ještě nepřidávat váhu.
  const now = item({ reps_min: 10, reps_max: 12 });
  const a = advice(entry(), 3, 3, now);
  assert.equal(a.kind, 'info');
  assert.match(a.text, /přidej opakování, cíl je 3×12/);
  // Horní hranice ve všech sériích: přidat váhu a začít na spodku.
  const up = advice(entry({}, { reps: 12 }), 3, 3, now);
  assert.equal(up.kind, 'up');
  assert.match(up.text, /začít zase na 10/);
  // Pod spodkem rozsahu a vysoké RPE uvnitř rozsahu.
  assert.match(advice(entry({}, { reps: 9 }), 3, 3, now).text, /míň než 10/);
  assert.equal(advice(entry({}, { reps: 11, rpe: 9 }), 3, 3, now), undefined);
  // Bolest má přednost i na horní hranici.
  assert.equal(advice(entry({ pain: 5 }, { reps: 12 }), 3, 3, now).kind, 'easy');
  const plank = item({ reps_min: 20, reps_max: 30, unit: 's', per_side: true });
  assert.match(advice(entry({}, { reps: 25, weight: null }), 3, 3, plank).text, /Přidej pár sekund, cíl je 3× 30 s na stranu/);
  assert.equal(repsLabel(now), '3×10-12');
});

test('změna opakování se počítá jen při stejné váze všech sérií', () => {
  const { repsChange } = model;
  const more = entry({}, { reps: 12 });
  assert.deepEqual(repsChange(entry(), more), [30, 36]);
  assert.equal(repsChange(entry(), entry()), undefined);
  assert.equal(repsChange(undefined, more), undefined);
  const lighter = { ...more, sets: more.sets.map((z, i) => (i ? { ...z, weight: 1 } : z)) };
  assert.equal(repsChange(entry(), lighter), undefined);
});
