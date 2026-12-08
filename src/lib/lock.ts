// Zámek zdravotní sekce: PIN nebo otisk/obličej přes WebAuthn.
// Je to jen zámek obrazovky. Data v zařízení šifrovaná nejsou a server nic neověřuje.
import { useSyncExternalStore } from 'react';

interface LockCfg { salt: string; hash: string; cred?: string }
const KEY = 'zdravi.lock';
const IDLE_MS = 5 * 60 * 1000;
let unlocked = false;
let hiddenAt = 0;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));

function cfg(): LockCfg | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}
async function digest(pin: string, salt: string) {
  return b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin)));
}

export const hasLock = () => !!cfg();
export const hasBio = () => !!cfg()?.cred;
export const isUnlocked = () => unlocked || !hasLock();

export async function setPin(pin: string) {
  const salt = b64(rand(16));
  const old = cfg();
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await digest(pin, salt), cred: old?.cred }));
  unlocked = true;
  emit();
}
export function removeLock() {
  localStorage.removeItem(KEY);
  emit();
}
export async function unlockPin(pin: string) {
  const c = cfg();
  if (!c) return true;
  const ok = (await digest(pin, c.salt)) === c.hash;
  if (ok) { unlocked = true; emit(); }
  return ok;
}
export function lock() {
  unlocked = false;
  emit();
}

export const bioAvailable = async () =>
  !!window.PublicKeyCredential &&
  (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false));

export async function enableBio() {
  const c = cfg();
  if (!c) throw new Error('Nejdřív nastav PIN.');
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: rand(32),
      rp: { name: 'Zdraví' },
      user: { id: rand(16), name: 'zdravi', displayName: 'Zdraví' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Zrušeno.');
  localStorage.setItem(KEY, JSON.stringify({ ...c, cred: b64(cred.rawId) }));
  emit();
}
export function disableBio() {
  const c = cfg();
  if (c) { delete c.cred; localStorage.setItem(KEY, JSON.stringify(c)); emit(); }
}
export async function unlockBio() {
  const c = cfg();
  if (!c?.cred) return false;
  try {
    const r = await navigator.credentials.get({
      publicKey: {
        challenge: rand(32),
        allowCredentials: [{ type: 'public-key', id: unb64(c.cred) }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (r) { unlocked = true; emit(); return true; }
  } catch { /* zrušeno */ }
  return false;
}

// Po 5 minutách mimo aplikaci se zase zamkne.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > IDLE_MS) lock();
});

export function useUnlocked() {
  return useSyncExternalStore(
    (l) => { ls.add(l); return () => ls.delete(l); },
    isUnlocked,
  );
}
