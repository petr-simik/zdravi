import { createRoot } from 'react-dom/client';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './styles.css';
import { init } from './lib/store';
import App from './App';

const theme = localStorage.getItem('zdravi.theme');
if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;

init().then(
  () => createRoot(document.getElementById('root')!).render(<App />),
  (e) => {
    // Databáze v telefonu se neotevřela (plné místo, anonymní okno, zaseknutý Safari): řekni to, neukazuj prázdno.
    console.error(e);
    const p = document.createElement('p');
    p.style.cssText = 'padding:24px;font:18px/1.5 system-ui';
    p.textContent = 'Data v telefonu se nepodařilo otevřít. Zavři aplikaci úplně a otevři ji znovu. Data tím nesmažeš. Když to nepomůže, zkontroluj volné místo v telefonu a že nejsi v anonymním okně.';
    document.getElementById('root')!.replaceChildren(p);
  },
);

// Offline: service worker má uložené celé sestavení (seznam souborů doplní vite.config.ts).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const sw = navigator.serviceWorker;
  sw.register('./sw.js').then((reg) => {
    // Aplikace na ploše zůstává otevřená i dny, proto se na novou verzi ptá po každém návratu.
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
  });
  sw.addEventListener('controllerchange', async () => {
    // Nová verze je stažená. Nabídni ji jen tehdy, když tahle stránka běží ze starší.
    const mine = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.getAttribute('src');
    const html = await fetch('./').then((r) => r.text()).catch(() => '');
    if (mine && html && !html.includes(mine)) dispatchEvent(new Event('zdravi-nova-verze'));
  });
}
