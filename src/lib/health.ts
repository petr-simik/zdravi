// Zdravotní karta. Jen zápis a zobrazení, nic se nehodnotí ani nediagnostikuje.
import { all, get, ids, put, Row, useTable } from './store';
import { addDays, today } from './model';

export interface Contact { name: string; relation?: string; phone?: string }
export interface HealthProfile extends Row {
  name?: string;
  birth?: string;
  insurer?: string;
  blood?: string;
  allergies?: string;
  contacts?: Contact[];
  gp?: string;
  implants?: string;
  donor?: string;
  tetanus?: string;
  surgeries?: string;
  important?: string;
  history?: string;
  doctor_notes?: string;
}
export type MedKind = 'long' | 'temp' | 'prn';
export interface Med extends Row {
  name: string;
  substance?: string;
  dose?: string;
  from?: string;
  to?: string;
  prescriber?: string;
  kind: MedKind;
  note?: string;
}
export interface Diagnosis extends Row {
  date?: string;
  text: string;
  status: 'open' | 'closed';
  note?: string;
}
export interface Visit extends Row {
  date: string;
  where?: string;
  why?: string;
  conclusion?: string;
  file_ids?: string[];
  file_names?: string[];
}
export interface Lab extends Row {
  date: string;
  name: string;
  value: number | null;
  text?: string; // když výsledek není číslo, např. „pod 1“
  unit?: string;
  low?: number | null;
  high?: number | null;
  note?: string;
}
export interface Restriction extends Row {
  text: string;
  source?: string;
  from?: string;
  until?: string; // prázdné = do odvolání (např. do kontroly)
  affects: ('training' | 'steps' | 'supplements' | 'food')[];
}

export const MED_KIND: Record<MedKind, string> = {
  long: 'dlouhodobě',
  temp: 'dočasně',
  prn: 'jen při potížích',
};

export const healthProfile = () => get<HealthProfile>('health_profile', ids().user_id);

// Na nouzovou kartu: dlouhodobé a dočasné, dokud neskončily. Léky „jen při potížích“ ne.
export const cardMeds = (meds: Med[], d = today()) =>
  meds.filter((m) => m.kind === 'long' || (m.kind === 'temp' && (!m.to || m.to >= d)));
export const activeMeds = (meds: Med[], d = today()) => meds.filter((m) => !m.to || m.to >= d);

export const isActive = (r: Restriction, d = today()) => (!r.from || r.from <= d) && (!r.until || r.until >= d);

// Platná omezení pro danou oblast. Trénink a kroky se podle nich ztiší: aplikace nesmí nabízet to, co lékař zakázal.
export const useRestrictions = (affects?: Restriction['affects'][number], d = today()) =>
  useTable<Restriction>('restrictions').filter((r) => isActive(r, d) && (!affects || r.affects.includes(affects)));
export const endRestriction = (r: Restriction) => put('restrictions', { ...r, until: addDays(today(), -1) });

// Jen porovnání s rozmezím, které uvedla laboratoř.
export const outOfRange = (l: Lab) =>
  l.value != null && ((l.low != null && l.value < l.low) || (l.high != null && l.value > l.high));

export const rangeText = (l: Lab) =>
  l.low != null && l.high != null
    ? `${fmt(l.low)}-${fmt(l.high)}`
    : l.high != null
      ? `do ${fmt(l.high)}`
      : l.low != null
        ? `od ${fmt(l.low)}`
        : '';
const fmt = (n: number) => n.toLocaleString('cs-CZ', { maximumFractionDigits: 3 });
export const labValue = (l: Lab) => (l.value != null ? fmt(l.value) : l.text ?? '');

// Vložený text ze zprávy: jeden řádek = jedna hodnota. Např. „Sodík 140 mmol/l 136-145“.
const N = String.raw`(\d+(?:[.,]\d+)?)`;
const LINE = new RegExp(
  String.raw`^(.+?)[\s:;]+([<>]\s*)?${N}\s*(\d*[^\d\s;.,–-][^\s;]*)?[\s;]*(?:\(?\s*${N}\s*[-–]\s*${N}\s*\)?)?\s*$`,
);
export function parseLabs(text: string, date: string): Omit<Lab, 'id'>[] {
  const out: Omit<Lab, 'id'>[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\t/g, ' ').trim();
    if (!line) continue;
    const m = line.match(LINE);
    if (!m) continue;
    const n = (s?: string) => (s == null ? null : parseFloat(s.replace(',', '.')));
    const cmp = m[2]?.trim();
    out.push({
      date,
      name: m[1].trim(),
      value: cmp ? null : n(m[3]),
      text: cmp ? `${cmp === '<' ? 'pod' : 'nad'} ${m[3]}` : undefined,
      unit: m[4] ?? '',
      low: n(m[5]),
      high: n(m[6]),
    });
  }
  return out;
}

export const HEALTH_TABLES = ['health_profile', 'meds', 'diagnoses', 'visits', 'labs', 'restrictions', 'health_tasks', 'supplements'];
export function exportHealth() {
  const tables: Record<string, Row[]> = {};
  for (const t of HEALTH_TABLES) tables[t] = all(t);
  return { app: 'zdravi', kind: 'zdravotni-karta', version: 1, exported_at: new Date().toISOString(), tables };
}
