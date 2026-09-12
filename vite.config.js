import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { overpassDevPlugin } from './vite-overpass-dev-plugin.js';
import { pandalsDevPlugin } from './vite-pandals-dev-plugin.js';

export default defineConfig(({ mode }) => {
  // Load .env files with no prefix filter so a server-only var like
  // OVERPASS_API_URL (deliberately NOT prefixed VITE_, so Vite never bundles
  // it into client code) reaches the dev-only Overpass proxy below the same
  // way Vercel's serverless runtime provides it in production — see
  // api/_overpassCore.js.
  const env = loadEnv(mode, process.cwd(), '');
  if (env.OVERPASS_API_URL) process.env.OVERPASS_API_URL = env.OVERPASS_API_URL;

  return {
    plugins: [react(), overpassDevPlugin(), pandalsDevPlugin()],
    server: {
      port: 5173,
      host: true
    }
  };
});
