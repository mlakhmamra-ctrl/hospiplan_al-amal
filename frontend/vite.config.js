import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_DEMO_MODE === 'true' ? '/hospiplan_al-amal/' : process.env.VITE_BASE || '/',
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: false,   // garde l'hôte d'origine, requis par la protection CSRF
        secure: false,
        configure: (proxy, _options) => {
          proxy.on('error', (err, _req, _res) => {
            console.log('proxy error', err);
          });
          proxy.on('proxyReq', (proxyReq, req, _res) => {
            // Log incoming request
            // console.log('Proxying:', req.method, req.url);
          });
        },
      }
    }
  }
})
