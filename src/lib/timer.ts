// Pauza mezi sériemi. Žije mimo obrazovku, takže přežije přepnutí na techniku cviku i znovunačtení.
import { useEffect, useSyncExternalStore } from 'react';

const KEY = 'zdravi.pauza';
let until = Number(sessionStorage.getItem(KEY)) || 0;
let left = 0;
let handle: ReturnType<typeof setInterval> | undefined;
let audio: AudioContext | undefined;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

function tick() {
  const n = until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
  if (until && n === 0) {
    const late = Date.now() - until;
    set(0);
    if (late < 3000) signal(); // po návratu z jiné aplikace už nepípat
    return;
  }
  if (n !== left) { left = n; emit(); }
}
function set(v: number) {
  until = v;
  if (v) sessionStorage.setItem(KEY, String(v));
  else sessionStorage.removeItem(KEY);
  clearInterval(handle);
  handle = v ? setInterval(tick, 250) : undefined;
  left = v ? Math.max(0, Math.ceil((v - Date.now()) / 1000)) : 0;
  emit();
}
if (until) set(until);

// iPhone neumí v prohlížeči vibrovat, proto krátké pípnutí.
function signal() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audio || audio.state !== 'running') return;
  for (const [i, f] of [660, 880].entries()) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    const t = audio.currentTime + i * 0.22;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.21);
  }
}

// Volat z klepnutí: zvuk smí prohlížeč pustit jen po dotyku.
export function startRest(sec: number) {
  try {
    audio ??= new AudioContext();
    audio.resume();
  } catch { /* bez zvuku */ }
  set(Date.now() + sec * 1000);
}
export const addRest = (sec: number) => set(until + sec * 1000);
export const stopRest = () => set(0);
export const useRest = () =>
  useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => left);

// Displej během tréninku nezhasne (kde to telefon umí).
export function useWakeLock(active: boolean) {
  useEffect(() => {
    const wl = (navigator as any).wakeLock;
    if (!active || !wl) return;
    let lock: { release: () => Promise<void> } | undefined;
    let off = false;
    const get = () => {
      if (document.visibilityState !== 'visible') return;
      wl.request('screen').then((l: typeof lock) => { if (off) l?.release(); else lock = l; }).catch(() => {});
    };
    get();
    document.addEventListener('visibilitychange', get);
    return () => { off = true; document.removeEventListener('visibilitychange', get); lock?.release().catch(() => {}); };
  }, [active]);
}
