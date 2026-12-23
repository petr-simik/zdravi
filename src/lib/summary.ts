// Souhrn za období. Jen čísla ze zápisů, žádné hodnocení ani závěry.
import {
  Day, Exercise, Habit, Metric, Phase, Session, Workout,
  addDays, cz, diffDays, num, plural, repsLabel, setText, stepTarget, topSet, weekday,
} from './model';
import { Restriction } from './health';

export const SYMPTOMS: { id: 'mucus' | 'back' | 'neck' | 'fresh'; name: string; range: [number, number] }[] = [
  { id: 'mucus', name: 'Zahlenění', range: [0, 10] },
  { id: 'back', name: 'Bolest beder', range: [0, 10] },
  { id: 'neck', name: 'Bolest krku', range: [0, 10] },
  { id: 'fresh', name: 'Ranní svěžest', range: [1, 10] },
];
export type SymptomId = (typeof SYMPTOMS)[number]['id'];

export const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
export const symptomPoints = (days: Day[], id: SymptomId, from: string, to: string) =>
  days
    .filter((d) => d.date >= from && d.date <= to && d.evening?.[id] != null)
    .map((d) => ({ x: d.date, y: d.evening![id] as number }))
    .sort((a, b) => a.x.localeCompare(b.x));

// Průměr příznaku ve dnech se značkou a bez ní. Od 3 dnů na každé straně, jinak čísla nic neříkají.
export function byTag(days: Day[], id: SymptomId, from: string, to: string, min = 3) {
  const list = days.filter((d) => d.date >= from && d.date <= to && d.evening?.[id] != null);
  const tags = [...new Set(list.flatMap((d) => d.evening?.tags ?? []))];
  return tags
    .map((tag) => {
      const on = list.filter((d) => d.evening!.tags?.includes(tag)).map((d) => d.evening![id] as number);
      const off = list.filter((d) => !d.evening!.tags?.includes(tag)).map((d) => d.evening![id] as number);
      return { tag, on: mean(on), nOn: on.length, off: mean(off), nOff: off.length };
    })
    .filter((x) => x.nOn >= min && x.nOff >= min)
    .sort((a, b) => b.nOn - a.nOn);
}

export interface SummaryData {
  days: Day[]; sessions: Session[]; workouts: Workout[]; exercises: Exercise[]; metrics: Metric[];
  habits: Habit[]; phases: Phase[]; restrictions: Restriction[];
}
const n1 = (v: number | null) => (v == null ? '-' : num(v));

export function buildSummary(d: SummaryData, from: string, to: string, health: boolean): string {
  const span = diffDays(from, to) + 1;
  const inR = (x: string) => x >= from && x <= to;
  const out: string[] = [];
  const sec = (title: string, lines: (string | false | undefined)[]) => {
    const l = lines.filter(Boolean) as string[];
    if (l.length) out.push('', title, ...l.map((x) => '- ' + x));
  };
  const phase = d.phases.find((p) => to >= p.start && to <= p.end);
  out.push(`SOUHRN ${cz(from)} až ${cz(to)} ${to.slice(0, 4)} (${plural(span, 'den', 'dny', 'dní')})`);
  if (phase) out.push(`${phase.name}, den ${diffDays(phase.start, to) + 1} z ${diffDays(phase.start, phase.end) + 1}`);

  // Trénink
  const ses = d.sessions
    .filter((s) => inR(s.date) && s.entries.some((e) => e.sets.some((x) => x.done)))
    .sort((a, b) => a.date.localeCompare(b.date));
  let planned = 0;
  for (let i = 0; i < span; i++) planned += d.workouts.filter((w) => !w.optional && w.weekday === weekday(addDays(from, i))).length;
  const codes = [...new Set(ses.map((s) => s.code))].sort();
  sec('TRÉNINK', [
    `Hotovo ${ses.length}, v plánu bylo ${planned} (bez volitelných)${codes.length ? ': ' + codes.map((c) => `${c} ${ses.filter((s) => s.code === c).length}×`).join(', ') : ''}`,
    ses.length > 0 && 'Dny: ' + ses.map((s) => `${s.code} ${cz(s.date)}`).join(', '),
    ...ses.filter((s) => s.note).map((s) => `Poznámka ${cz(s.date)} ${s.note}`),
  ]);
  const lifts = [...new Set(ses.flatMap((s) => s.entries.map((e) => e.exercise_id)))].map((id) => {
    const es = ses.flatMap((s) => s.entries.filter((e) => e.exercise_id === id && topSet(e)));
    const a = topSet(es[0]), b = topSet(es[es.length - 1]);
    if (!a || !b) return false;
    const unit = es[0].target.unit;
    const pains = es.filter((e) => e.pain).map((e) => e.pain);
    return `${d.exercises.find((x) => x.id === id)?.name ?? id} (${repsLabel(es[es.length - 1].target)}): ${setText(a, unit)}${es.length > 1 ? ` → ${setText(b, unit)}` : ''}${b.rpe ? `, RPE ${num(b.rpe)}` : ''}${pains.length ? `, bolest ${pains.join(', ')}/10` : ''}`;
  });
  sec('CVIKY (nejtěžší série, první → poslední)', lifts);

  // Měření
  const of = (type: string, a = from, b = to) => d.metrics.filter((m) => m.type === type && m.date >= a && m.date <= b).sort((x, y) => x.date.localeCompare(y.date));
  const vals = (l: Metric[]) => l.map((m) => m.value);
  const weight = of('weight');
  const steps = of('steps');
  const hit = steps.filter((m) => { const t = stepTarget(d.phases.find((p) => m.date >= p.start && m.date <= p.end), m.date); return t != null && m.value >= t; }).length;
  const simple = (type: string, name: string, unit: string) => {
    const l = of(type);
    return l.length > 0 && `${name}: průměr ${n1(mean(vals(l)))} ${unit} (${plural(l.length, 'zápis', 'zápisy', 'zápisů')})`;
  };
  const lastOf = (type: string, name: string, unit: string) => {
    const l = of(type);
    return l.length > 0 && `${name}: ${num(l[0].value)}${l.length > 1 ? ` → ${num(l[l.length - 1].value)}` : ''} ${unit}`;
  };
  sec('MĚŘENÍ', [
    weight.length > 0 && (span >= 14
      ? `Váha: průměr prvních 7 dní ${n1(mean(vals(of('weight', from, addDays(from, 6)))))} kg, posledních 7 dní ${n1(mean(vals(of('weight', addDays(to, -6), to))))} kg`
      : `Váha: průměr ${n1(mean(vals(weight)))} kg`),
    lastOf('waist', 'Obvod pasu', 'cm'),
    steps.length > 0 && `Kroky: průměr ${num(mean(vals(steps)), 0)}, cíl splněný ${hit} z ${plural(steps.length, 'zapsaného dne', 'zapsaných dní', 'zapsaných dní')}`,
    simple('sleep_h', 'Spánek', 'h'),
    simple('wakeups', 'Probuzení', '×'),
    simple('rhr', 'Klidový tep', 'tepů'),
    lastOf('side_plank', 'Boční plank', 's'),
    lastOf('hang', 'Vis na hrazdě', 's'),
  ]);

  // Návyky: jen ze dnů, kdy je vůbec něco zapsáno
  const days = d.days.filter((x) => inR(x.date));
  const logged = days.filter((x) => Object.values(x.habits ?? {}).some(Boolean));
  sec(`NÁVYKY (z ${plural(logged.length, 'zapsaného dne', 'zapsaných dní', 'zapsaných dní')})`, logged.length ? d.habits.map((h) => {
    const ok = logged.filter((x) => (h.kind === 'count' ? Number(x.habits[h.id] ?? 0) >= (h.target ?? 1) : !!x.habits[h.id])).length;
    return `${h.name}${h.kind === 'count' ? ` (cíl ${h.target})` : ''}: ${ok}×`;
  }) : []);

  if (phase) sec('CÍLE FÁZE', phase.goals.map((g) => `[${g.done ? 'x' : ' '}] ${g.text}`));

  if (health) {
    sec('PŘÍZNAKY (0-10)', SYMPTOMS.map((s) => {
      const v = symptomPoints(d.days, s.id, from, to).map((p) => p.y);
      return v.length > 0 && `${s.name}: průměr ${n1(mean(v))}, rozmezí ${Math.min(...v)}-${Math.max(...v)}, ${plural(v.length, 'zápis', 'zápisy', 'zápisů')}`;
    }));
    sec('VEČERNÍ POZNÁMKY', days.filter((x) => x.evening?.note).sort((a, b) => a.date.localeCompare(b.date)).map((x) => `${cz(x.date)} ${x.evening!.note}`));
    // Všechna omezení, která do období zasáhla, i ta už ukončená: vysvětlují vynechané tréninky.
    sec('OMEZENÍ V TOMTO OBDOBÍ', d.restrictions
      .filter((r) => (!r.from || r.from <= to) && (!r.until || (r.until >= from && r.until >= (r.from ?? ''))))
      .map((r) => `${r.text} (${[r.from && 'od ' + cz(r.from), r.until ? 'do ' + cz(r.until) : 'do odvolání'].filter(Boolean).join(' ')})`));
  }
  return out.join('\n');
}
