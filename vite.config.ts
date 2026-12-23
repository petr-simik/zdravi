import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Doplní do sw.js seznam všech souborů sestavení a jejich otisk jako verzi mezipaměti.
function precache(): Plugin {
  let out = 'dist';
  return {
    name: 'zdravi-precache',
    apply: 'build',
    configResolved: (c) => { out = c.build.outDir; },
    closeBundle() {
      const files = (readdirSync(out, { recursive: true, withFileTypes: true }) as any[])
        // Starší formát písma ani vietnamské znaky telefon nepotřebuje.
        .filter((f) => f.isFile() && f.name !== 'sw.js' && !/\.woff$|vietnamese/.test(f.name))
        .map((f) => join(f.parentPath ?? f.path, f.name))
        .sort();
      const hash = createHash('sha256');
      files.forEach((f) => hash.update(f).update(readFileSync(f)));
      const list = files.map((f) => './' + f.slice(out.length + 1).replaceAll('\\', '/')).map((f) => (f === './index.html' ? './' : f));
      const sw = join(out, 'sw.js');
      const src = readFileSync(sw, 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace("['__FILES__']", JSON.stringify(list));
      if (src.includes('__FILES__') || src.includes('__VERSION__')) throw new Error('sw.js: seznam souborů se nedoplnil');
      writeFileSync(sw, src);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), precache()],
  // Soukromé podklady a osobní seed nesmí vývojový server nikomu vydat.
  server: { fs: { deny: ['.env', '.env.*', 'soukrome/**', '**/soukrome/**', 'seed/**', '**/seed/**', '**/seed/*.json'] } },
});
