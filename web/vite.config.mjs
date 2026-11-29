import {defineConfig} from 'vite';
import tailwind from '@tailwindcss/vite';

export default defineConfig({
  root: new URL('.', import.meta.url).pathname,
  plugins: [tailwind()],
  build: {outDir: 'dist'},
});
