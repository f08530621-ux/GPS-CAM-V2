import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Base path uses relative './' so the app works seamlessly on both
// GitHub Pages (https://<user>.github.io/<repo>/) and Capacitor Android WebView.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          leaflet: ['leaflet'],
          vendor: ['react', 'react-dom', 'lucide-react'],
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});
