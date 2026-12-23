import { all, get, ids, put, uid, Row } from './store';

export interface PlanItem {
  exercise_id: string;
  sets: number;
  reps_min: number;
  reps_max: number;
  unit: 'op' | 's' | 'm';
  per_side?: boolean;
  start?: string;
}
export interface Workout extends Row {
  code: string;
  name: string;
  weekday: number; // 1 = pondělí
  optional?: boolean;
  items: PlanItem[];
}
export interface Exercise extends Row {
  name: string;
  technique?: string;
  note?: string;
  image?: string;
  substitutes?: string[];
}
export interface SetLog {
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  done: boolean;
}
export interface Entry {
  exercise_id: string;
  original_id?: string;
  pain?: number;
  target: PlanItem;
  sets: SetLog[];
}
export interface Session extends Row {
  workout_id: string;
  code: string;
  date: string;
  started_at?: string;
  finished_at?: string;
  warmup?: string[]; // odškrtnuté cviky rozcvičky
  note?: string;
  entries: Entry[];
}
export interface Day extends Row {
  date: string;
  habits: Record<string, number | boolean>;
  supplements: Record<string, boolean>;
  evening?: { mucus?: number; back?: number; neck?: number; fresh?: number; tags?: string[]; note?: string };
}
export interface Habit extends Row {
  name: string;
  kind: 'check' | 'count';
  target?: number;
  unit?: string;
  part?: Part;
  order: number;
}
export interface Metric extends Row {
  date: string;
  type: string;
  value: number;
}
export interface Phase extends Row {
  name: string;
  start: string;
  end: string;
  goals: { text: string; done?: boolean }[];
  steps: { until: string; target: number }[];
}

// ---- části dne ----
export type Part = 'rano' | 'den' | 'vecer';
export const PARTS: [Part, string][] = [['rano', 'Ráno'], ['den', 'Přes den'], ['vecer', 'Večer']];

// Kam položka patří. Nastavené má přednost, jinak se to pozná ze slov nebo z hodiny v názvu a čase.
export function partOf(x: { [k: string]: any }): Part {
  if (x.part === 'rano' || x.part === 'den' || x.part === 'vecer') return x.part;
  const t = `${x.name ?? ''} ${x.time ?? ''}`.toLowerCase();
  if (/ráno|ranní|snída/.test(t)) return 'rano';
  if (/večer|večeř|spaní|spán|na noc/.test(t)) return 'vecer';
  const h = t.match(/(\d{1,2})[:.]\d{2}(?!\d)/);
  if (h) return +h[1] < 11 ? 'rano' : +h[1] >= 17 ? 'vecer' : 'den';
  return 'den';
}
export const partNow = (h = new Date().getHours()): Part => (h < 11 ? 'rano' : h < 17 ? 'den' : 'vecer');

// ---- datum ----
export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
export const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const weekday = (s: string) => ((parse(s).getDay() + 6) % 7) + 1; // 1 = po
export const diffDays = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
export const DNY = ['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle'];
export const DNY_KR = ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne'];
export const cz = (s: string) => {
  const d = parse(s);
  return `${d.getDate()}. ${d.getMonth() + 1}.`;
};
export const num = (n: number | null | undefined, digits = 1) =>
  n == null ? '' : n.toLocaleString('cs-CZ', { maximumFractionDigits: digits });
export const toNum = (s: string): number | null => {
  const v = parseFloat(s.replace(',', '.').replace(/\s/g, ''));
  return isFinite(v) ? v : null;
};

// ---- den ----
export function dayOf(days: Day[], date: string): Day {
  return (
    days.find((d) => d.date === date) ?? { id: ids().user_id + ':' + date, date, habits: {}, supplements: {} }
  );
}
export function saveDay(day: Day, patch: Partial<Day>) {
  put('days', { ...day, ...patch });
}

// ---- fáze ----
export function currentPhase(phases: Phase[], date = today()): Phase | undefined {
  const sorted = [...phases].sort((a, b) => a.start.localeCompare(b.start));
  return sorted.find((p) => date <= p.end) ?? sorted[sorted.length - 1];
}
// Fáze, která právě skončila (do daného počtu dní): ještě se dá uzavřít souhrnem.
export const endedPhase = (phases: Phase[], date = today(), within = 7) =>
  phases.find((p) => p.end < date && diffDays(p.end, date) <= within);
export function stepTarget(phase: Phase | undefined, date = today()): number | undefined {
  if (!phase?.steps?.length) return undefined;
  return (phase.steps.find((s) => date <= s.until) ?? phase.steps[phase.steps.length - 1]).target;
}
const training = () => get('profiles', ids().user_id)?.training ?? {};
export const GAP_DAYS = 14; // od téhle pauzy se nenavrhuje přidávat

export function targetRpe(phase: Phase | undefined, date = today()): number {
  const t = training();
  if (!phase || date < phase.start) return t.rpe_start ?? 6;
  return diffDays(phase.start, date) < (t.rpe_switch_weeks ?? 2) * 7 ? t.rpe_start ?? 6 : t.rpe_after ?? 7;
}
export const easyRpe = (): number => training().rpe_start ?? 6;

// ---- trénink ----
export const sessions = () => all<Session>('sessions');
const when = (s: Session) => s.date + 'T' + (s.started_at ?? s.finished_at ?? '').slice(11);

// Poslední zápis cviku. S before jen ze starších tréninků, ať u starého zápisu nesvítí „minule“ z budoucna.
export function lastLog(exerciseId: string, before?: Session): { session: Session; entry: Entry } | undefined {
  const list = sessions()
    .filter((s) => !before || (s.id !== before.id && when(s) < when(before)))
    .sort((a, b) => when(b).localeCompare(when(a)));
  for (const session of list) {
    const entry = session.entries.find((x) => x.exercise_id === exerciseId && x.sets.some((y) => y.done));
    if (entry) return { session, entry };
  }
}
export const lastEntry = (exerciseId: string, before?: Session) => lastLog(exerciseId, before)?.entry;

// Kolik dní uplynulo od posledního dokončeného tréninku před daným dnem.
export function gapDays(date: string, exceptId?: string): number | null {
  const last = sessions()
    .filter((s) => s.id !== exceptId && s.date <= date && s.entries.some((e) => e.sets.some((x) => x.done)))
    .map((s) => s.date)
    .sort()
    .pop();
  return last ? diffDays(last, date) : null;
}

// Porovnává se s dnešním plánem, ne s tím, který platil minule: po zavedení rozsahu 10-12 už deset nestačí.
const allTop = (e: Entry, t: PlanItem) => {
  const done = e.sets.filter((s) => s.done);
  return done.length >= t.sets && done.every((s) => (s.reps ?? 0) >= t.reps_max);
};
const calm = (e: Entry) => e.sets.filter((s) => s.done).every((s) => s.rpe != null && s.rpe <= 7);
// Všechny série na horní hranici opakování a RPE nejvýš 7.
export const progression = (e: Entry | undefined, t = e?.target): boolean => !!e && !!t && allTop(e, t) && calm(e);

// Rozsah místo pevného počtu: spodek zůstane, nahoru je kam přidávat opakování, než přijde těžší váha.
export function toRange(i: PlanItem): PlanItem {
  if (i.unit !== 'op' || i.reps_min !== i.reps_max) return i;
  const n = i.reps_max;
  return { ...i, reps_max: n + (n < 6 ? 1 : n <= 10 ? 2 : n < 15 ? 3 : 5) };
}

export interface Advice { kind: 'up' | 'easy' | 'gap' | 'info'; text: string; steps?: number[] }
// Rada k váze podle posledního zápisu cviku. Bolest a dlouhá pauza mají vždycky přednost před přidáváním.
// gap = kolik dní uplynulo od posledního zápisu tohohle cviku, steps = nabídnuté kroky váhy v kg.
export function advice(prev: Entry | undefined, gap: number | null, painOk: number, target = prev?.target): Advice | undefined {
  if (!prev || !target) return;
  if (prev.pain != null && prev.pain > painOk)
    return { kind: 'easy', text: `Minule bolest ${prev.pain}/10. Nepřidávej, uber nebo vyber náhradu přes „Bolí“.` };
  if (gap != null && gap >= GAP_DAYS)
    return { kind: 'gap', text: `Tenhle cvik naposledy před ${gap} dny. Začni lehčeji, než je předvyplněno, a nech si rezervu.` };
  const { reps_min: lo, reps_max: hi, unit } = target;
  const done = prev.sets.filter((s) => s.done);
  const w = Math.max(0, ...done.map((s) => s.weight ?? 0));
  if (progression(prev, target)) {
    if (!w) return { kind: 'up', text: 'Minule všechny série na horní hranici s RPE do 7. Můžeš zkusit těžší variantu.' };
    return {
      kind: 'up',
      text: `Minule všechny série na horní hranici s RPE do 7. Zkus přidat váhu${lo < hi ? ` a začít zase na ${lo}` : ''}:`,
      steps: w < 30 ? [1, 2, 2.5] : [2.5, 5],
    };
  }
  if (done.some((s) => s.reps != null && s.reps < lo))
    return { kind: 'info', text: `Minule v některé sérii míň než ${unit === 's' ? secs(lo) : lo + (unit === 'm' ? ' m' : '')}. Zůstaň na váze, nebo trochu uber.` };
  if (done.some((s) => s.rpe == null)) {
    if (allTop(prev, target)) return { kind: 'info', text: 'Minule jsi splnil všechny série, jen chybí RPE. Zapiš ho dnes, pak poznám, jestli přidat.' };
    return;
  }
  if (lo < hi && calm(prev) && !allTop(prev, target))
    return { kind: 'info', text: `${w ? 'Drž váhu a přidej' : 'Přidej'} ${unit === 's' ? 'pár sekund' : unit === 'm' ? 'pár metrů' : 'opakování'}, cíl je ${repsLabel({ ...target, reps_min: hi })}.` };
}

export function makeEntry(item: PlanItem, exerciseId = item.exercise_id, original?: string): Entry {
  const prev = lastEntry(exerciseId);
  return {
    exercise_id: exerciseId,
    ...(original ? { original_id: original } : {}),
    target: item,
    sets: Array.from({ length: item.sets }, (_, i) => {
      const p = prev?.sets[Math.min(i, prev.sets.length - 1)];
      return { weight: p?.weight ?? null, reps: p?.reps ?? null, rpe: null, done: false };
    }),
  };
}

export function startSession(w: Workout, date = today()): Session {
  const open = sessions().find((s) => s.workout_id === w.id && s.date === date && !s.finished_at);
  if (open) return open;
  return put<Session>('sessions', {
    id: uid(),
    workout_id: w.id,
    code: w.code,
    date,
    ...(date === today() ? { started_at: new Date().toISOString() } : {}), // zpětný zápis čas nemá
    entries: w.items.map((i) => makeEntry(i)),
  });
}

// ---- texty ----
export const plural = (n: number, one: string, few: string, many: string) =>
  `${num(n)} ${n === 1 ? one : n >= 2 && n <= 4 && Number.isInteger(n) ? few : many}`;
export const secs = (n: number) => (n >= 120 && n % 30 === 0 ? `${num(n / 60)} min` : `${n} s`);

export const repsLabel = (i: PlanItem) => {
  const side = i.per_side ? ' na stranu' : '';
  if (i.unit === 's' && i.reps_min === i.reps_max) return `${i.sets > 1 ? i.sets + '× ' : ''}${secs(i.reps_max)}${side}`;
  const r = i.reps_min === i.reps_max ? i.reps_min : `${i.reps_min}-${i.reps_max}`;
  return `${i.sets}×${r}${i.unit === 'op' ? '' : ' ' + i.unit}${side}`;
};
export const setText = (s: SetLog, unit: string) =>
  `${s.weight ? num(s.weight) + ' kg × ' : ''}${s.reps == null ? '-' : unit === 's' ? secs(s.reps) : s.reps + (unit === 'op' ? '' : ' ' + unit)}`;
// Nejtěžší hotová série, u cviků bez váhy nejvíc opakování.
export function topSet(e: Entry | undefined): SetLog | undefined {
  return e?.sets
    .filter((x) => x.done)
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0) || (b.reps ?? 0) - (a.reps ?? 0))[0];
}

// Součet opakování proti minule. Jen když sedí počet sérií i váha každé z nich, jinak by čísla nešla porovnat.
export function repsChange(prev: Entry | undefined, e: Entry): [number, number] | undefined {
  if (!prev || e.target.unit !== 'op') return;
  const a = prev.sets.filter((s) => s.done), b = e.sets.filter((s) => s.done);
  if (!b.length || a.length !== b.length || a.some((s, i) => (s.weight ?? 0) !== (b[i].weight ?? 0))) return;
  const sum = (x: typeof a) => x.reduce((n, s) => n + (s.reps ?? 0), 0);
  return sum(a) === sum(b) ? undefined : [sum(a), sum(b)];
}
