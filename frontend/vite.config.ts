import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react() as any, tailwindcss() as any],
  server: {
    port: 5173,
  },
});