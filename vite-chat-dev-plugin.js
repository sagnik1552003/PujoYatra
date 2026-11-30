// Dev-only middleware that makes POST /api/chat work under plain
// `npm run dev`, mirroring api/chat.js for Vite's Connect-based server
// (same pattern and reasoning as vite-overpass-dev-plugin.js). All logic
// lives in api/_chatCore.js, shared with the production function.
import { handleChatRequest } from './api/_chatCore.js';

const MAX_BODY_BYTES = 4096; // a 500-character question plus JSON envelope, with headroom

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res, status, json) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(json));
}

function createChatMiddleware() {
  return async (req, res, next) => {
    if (!req.url || !req.url.startsWith('/api/chat')) {
      next();
      return;
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      send(res, 405, { error: 'method not allowed' });
      return;
    }
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (err) {
      send(res, err && err.status === 413 ? 413 : 400, { error: err && err.status === 413 ? 'body too large' : 'invalid JSON body' });
      return;
    }
    const { status, json } = await handleChatRequest(body);
    send(res, status, json);
  };
}

export function chatDevPlugin() {
  return {
    name: 'chat-dev-api',
    configureServer(server) {
      server.middlewares.use(createChatMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createChatMiddleware());
    },
  };
}
