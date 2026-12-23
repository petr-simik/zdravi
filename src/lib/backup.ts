import { exportAll } from './store';
import { diffDays, iso, today } from './model';

const KEY = 'zdravi.zaloha';
export const BACKUP_DAYS = 14;
export const lastBackup = () => localStorage.getItem(KEY);
export const backupAge = () => { const d = lastBackup(); return d ? diffDays(d, today()) : null; };

export function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Na telefonu nabídne sdílení (Uložit do Souborů, AirDrop), jinde soubor stáhne.
// Vrací false, když uživatel sdílení zavřel: pak se záloha nepočítá.
export async function backup(): Promise<boolean> {
  const name = `zdravi-zaloha-${today()}.json`;
  const text = JSON.stringify(exportAll());
  const file = new File([text], name, { type: 'application/json' });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
      download(name, text, 'application/json');
    }
  } else download(name, text, 'application/json');
  localStorage.setItem(KEY, iso(new Date()));
  return true;
}
