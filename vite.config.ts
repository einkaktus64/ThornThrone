import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({command}) => {
  // Set base to "/<REPO-NAME>/" for GitHub Pages builds while keeping "/" in dev and local preview.
  const pagesBase = process.env.VITE_BASE_PATH || '/thornthrone/';
  const base = command === 'build' && process.env.GITHUB_ACTIONS === 'true' ? pagesBase : '/';

  return {
    base,
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
