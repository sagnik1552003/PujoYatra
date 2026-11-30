import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { overpassDevPlugin } from './vite-overpass-dev-plugin.js';
import { pandalsDevPlugin } from './vite-pandals-dev-plugin.js';
import { chatDevPlugin } from './vite-chat-dev-plugin.js';

// Server-only settings the AI assistant's dev middleware needs (see
// rag/config.js). None are VITE_-prefixed, so Vite never bundles them into
// client code — they're copied into process.env for the dev server only,
// exactly like OVERPASS_API_URL below.
const SERVER_ENV_PREFIXES = ['GEMINI_API_KEY', 'LLM_', 'EMBEDDING_', 'RETRIEVAL_MODE', 'TOP_K', 'SIMILARITY_THRESHOLD', 'LEXICAL_MIN_SCORE', 'RRF_K'];

export default defineConfig(({ mode }) => {
  // Load .env files with no prefix filter so a server-only var like
  // OVERPASS_API_URL (deliberately NOT prefixed VITE_, so Vite never bundles
  // it into client code) reaches the dev-only Overpass proxy below the same
  // way Vercel's serverless runtime provides it in production — see
  // api/_overpassCore.js.
  const env = loadEnv(mode, process.cwd(), '');
  if (env.OVERPASS_API_URL) process.env.OVERPASS_API_URL = env.OVERPASS_API_URL;
  for (const [key, value] of Object.entries(env)) {
    if (SERVER_ENV_PREFIXES.some((p) => key.startsWith(p)) && process.env[key] === undefined) process.env[key] = value;
  }

  return {
    plugins: [react(), overpassDevPlugin(), pandalsDevPlugin(), chatDevPlugin()],
    server: {
      port: 5173,
      host: true
    }
  };
});
