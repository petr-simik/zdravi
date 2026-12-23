import { useEffect, useState } from 'react';
import { iso, partNow } from './model';

// Dnešní datum a část dne, které se samy posunou: po půlnoci i po návratu do aplikace.
// Bez toho by aplikace nechaná otevřená přes noc ráno zapisovala do včerejška.
export function useToday() {
  const read = () => ({ date: iso(new Date()), part: partNow() });
  const [t, setT] = useState(read);
  useEffect(() => {
    const tick = () => setT((old) => {
      const n = read();
      return n.date === old.date && n.part === old.part ? old : n;
    });
    const i = setInterval(tick, 30_000);
    addEventListener('visibilitychange', tick);
    addEventListener('focus', tick);
    return () => { clearInterval(i); removeEventListener('visibilitychange', tick); removeEventListener('focus', tick); };
  }, []);
  return t;
}
