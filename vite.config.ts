import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  // Soukromé podklady a osobní seed nesmí vývojový server nikomu vydat.
  server: { fs: { deny: ['.env', '.env.*', 'soukrome/**', '**/soukrome/**', 'seed/**', '**/seed/**', '**/seed/*.json'] } },
});
