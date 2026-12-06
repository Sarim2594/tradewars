import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Normal build: the real app. With VITE_DEMO=true: one self-contained preview file.
export default defineConfig({
  plugins: process.env.VITE_DEMO ? [react(), viteSingleFile()] : [react()],
});
