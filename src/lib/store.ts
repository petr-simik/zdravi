// Místní úložiště (IndexedDB). Každý řádek nese user_id / household_id
// a updated_at + dirty, aby šel později synchronizovat se serverem.
import { useSyncExternalStore } from 'react';

export interface Row {
  id: string;
  user_id?: string;
  household_id?: string;
  updated_at?: string;
  deleted?: boolean;
  dirty?: boolean;
  [k: string]: any;
}

const DB_NAME = 'zdravi';
const STORE = 'rows';
const FILES = 'files'; // přílohy (PDF, fotky): jen v zařízení, mimo paměť a mimo zálohu JSON
let db: IDBDatabase | null = null;
const data = new Map<string, Map<string, Row>>();
const cache = new Map<string, Row[]>();
const listeners = new Set<() => void>();
const EMPTY: Row[] = [];

export const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2);

export function ids() {
  let raw = localStorage.getItem('zdravi.ids');
  if (!raw) {
    raw = JSON.stringify({ user_id: uid(), household_id: uid() });
    localStorage.setItem('zdravi.ids', raw);
  }
  return JSON.parse(raw) as { user_id: string; household_id: string };
}

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'key' });
      if (!d.objectStoreNames.contains(FILES)) d.createObjectStore(FILES, { keyPath: 'id' });
    };
    r.onsuccess = () => {
      // Nová verze aplikace v jiném okně: tohle zavřít a načíst znovu, ať upgrade neuvázne.
      r.result.onversionchange = () => { r.result.close(); location.reload(); };
      r.result.onclose = () => { db = null; }; // iPhone umí spojení na pozadí ukončit
      res(r.result);
    };
    r.onerror = () => rej(r.error);
    r.onblocked = () => {
      document.body.innerHTML =
        '<p style="padding:24px;font:18px system-ui">Aplikace Zdraví je otevřená ještě v jiném okně. Zavři ho a tohle obnov.</p>';
    };
  });
}

export async function init() {
  db = await open();
  await new Promise<void>((res, rej) => {
    const r = db!.transaction(STORE).objectStore(STORE).getAll();
    r.onsuccess = () => {
      for (const rec of r.result as { table: string; row: Row }[]) tableMap(rec.table).set(rec.row.id, rec.row);
      res();
    };
    r.onerror = () => rej(r.error);
  });
  navigator.storage?.persist?.();
}

function tableMap(table: string) {
  let m = data.get(table);
  if (!m) data.set(table, (m = new Map()));
  return m;
}

function emit(table: string) {
  cache.delete(table);
  listeners.forEach((l) => l());
}

export function all<T extends Row = Row>(table: string): T[] {
  let c = cache.get(table);
  if (!c) {
    const m = data.get(table);
    c = m ? [...m.values()].filter((r) => !r.deleted) : EMPTY;
    cache.set(table, c);
  }
  return c as T[];
}

export function get<T extends Row = Row>(table: string, id: string): T | undefined {
  const r = data.get(table)?.get(id);
  return r && !r.deleted ? (r as T) : undefined;
}

// Zápis na disk. Když telefon spojení s databází mezitím zavřel, otevře se znovu a zkusí se to ještě jednou.
// Nepovedený zápis se nesmí ztratit potichu: App na událost ukáže varování.
async function persist(table: string, row: Row, retry = true): Promise<void> {
  if (typeof indexedDB === 'undefined') return; // testy v Node
  try {
    db ??= await open();
    await new Promise<void>((res, rej) => {
      const t = db!.transaction(STORE, 'readwrite');
      t.objectStore(STORE).put({ key: table + '/' + row.id, table, row });
      t.oncomplete = () => res();
      t.onerror = t.onabort = () => rej(t.error);
    });
  } catch (e) {
    if (retry) {
      db = null;
      return persist(table, tableMap(table).get(row.id) ?? row, false);
    }
    console.error('Zápis se nepovedl', e);
    dispatchEvent(new Event('zdravi-chyba-zapisu'));
  }
}

export function put<T extends Row>(table: string, row: T): T {
  const me = ids();
  const full = {
    ...row,
    user_id: row.user_id ?? me.user_id,
    updated_at: new Date().toISOString(),
    dirty: true,
  } as T;
  tableMap(table).set(full.id, full);
  persist(table, full);
  emit(table);
  return full;
}

export function remove(table: string, id: string) {
  const r = data.get(table)?.get(id);
  if (r) put(table, { ...r, deleted: true });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useTable<T extends Row = Row>(table: string): T[] {
  return useSyncExternalStore(subscribe, () => all<T>(table));
}

export function isEmpty() {
  return data.size === 0;
}

export function exportAll() {
  const tables: Record<string, Row[]> = {};
  for (const [t, m] of data) tables[t] = [...m.values()];
  return { app: 'zdravi', version: 1, exported_at: new Date().toISOString(), tables };
}

// Seed i záloha mají stejný tvar. "me" a "home" se nahradí místním uživatelem a domácností.
// Záloha z jiného telefonu nese cizí user_id, i v id řádků (profil, dny): všechno se převede na místního
// uživatele, jinak by se po obnovení nenašel profil, rozcvička ani dny.
// merge: true = jen doplnit chybějící řádky, nic existujícího nepřepsat (odškrtnuté úkoly zůstanou).
export function importAll(dump: { merge?: boolean; tables: Record<string, Row[]> }) {
  const me = ids();
  const foreign = new Set<string>(['me']);
  for (const p of dump.tables.profiles ?? []) foreign.add(p.id);
  for (const rows of Object.values(dump.tables)) for (const r of rows) if (r.user_id) foreign.add(r.user_id);
  const local = (id: string) => {
    if (foreign.has(id)) return me.user_id;
    const i = id.indexOf(':');
    return i > 0 && foreign.has(id.slice(0, i)) ? me.user_id + id.slice(i) : id;
  };
  let added = 0, skipped = 0;
  for (const [table, rows] of Object.entries(dump.tables)) {
    // Kdyby po převodu dva řádky splynuly, vyhraje ten s víc údaji.
    for (const row of [...rows].sort((a, b) => Object.keys(a).length - Object.keys(b).length)) {
      const r = { ...row, id: local(row.id), user_id: me.user_id };
      if (r.household_id) r.household_id = me.household_id;
      if (dump.merge && data.get(table)?.has(r.id)) { skipped++; continue; }
      put(table, r);
      added++;
    }
  }
  return { added, skipped };
}

// ---- přílohy ----
export interface StoredFile { id: string; name: string; type: string; blob: Blob; added_at: string }
export function putFile(file: File): Promise<string> {
  const id = uid();
  const rec: StoredFile = { id, name: file.name, type: file.type, blob: file, added_at: new Date().toISOString() };
  return new Promise((res, rej) => {
    const t = db!.transaction(FILES, 'readwrite');
    t.objectStore(FILES).put(rec);
    t.oncomplete = () => res(id);
    t.onerror = () => rej(t.error);
  });
}
export function getFile(id: string): Promise<StoredFile | undefined> {
  return new Promise((res) => {
    const r = db!.transaction(FILES).objectStore(FILES).get(id);
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(undefined);
  });
}
export function deleteFile(id: string) {
  db?.transaction(FILES, 'readwrite').objectStore(FILES).delete(id);
}

export async function wipe() {
  await new Promise<void>((res) => {
    const t = db!.transaction([STORE, FILES], 'readwrite');
    t.objectStore(STORE).clear();
    t.objectStore(FILES).clear();
    t.oncomplete = () => res();
  });
  data.clear();
  cache.clear();
  localStorage.removeItem('zdravi.ids');
  localStorage.removeItem('zdravi.lock');
  localStorage.removeItem('zdravi.zaloha');
}
