import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // caminhos relativos: funciona em qualquer pasta e no app desktop (Tauri)
  build: { chunkSizeWarningLimit: 1200 },
});
