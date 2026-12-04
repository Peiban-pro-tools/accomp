import { defineConfig } from 'vite';

// Site publié sur https://peiban-pro-tools.github.io/accomp/
export default defineConfig({
  base: '/accomp/',
  build: { outDir: 'dist', sourcemap: false }
});
