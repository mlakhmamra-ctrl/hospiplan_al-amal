import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // La démo est publiée dans un sous-dossier de GitHub Pages
  base: mode === 'demo' ? '/hospiplan_al-amal/' : process.env.VITE_BASE || '/',
  server: {
    port: 5173,
    // changeOrigin : false garde l'hôte d'origine, requis par la protection CSRF
    proxy: { '/api': { target: 'http://localhost:8000', changeOrigin: false } },
  },
  test: { environment: 'jsdom', globals: true, setupFiles: './src/tests/setup.js' },
}));
