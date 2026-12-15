import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The app is served from https://<username>.github.io/resort-expense-tracker/
// so every asset path must start with this base.
export default defineConfig({
  plugins: [react()],
  base: '/resort-expense-tracker/',
});
