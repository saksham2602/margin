import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Serves /api/*.ts during `npm run dev` with the same Web-standard handlers
 * Vercel runs in production (export async function GET/POST(request: Request)).
 * Keys come from .env.local through loadEnv and never reach the client bundle.
 */
// Only these reach the /api handlers in dev (never the browser bundle).
const SERVER_KEYS = ['GEMINI_', 'GROQ_'];

/**
 * The server keys, with the project's .env files winning. Vite's loadEnv lets a variable already set on the
 * machine override .env, so an old key left in the shell or in Windows settings would silently win.
 */
function fileEnv(mode: string) {
  const shell: Record<string, string> = {};
  for (const k of Object.keys(process.env)) {
    if (SERVER_KEYS.some((p) => k.startsWith(p))) {
      shell[k] = process.env[k] ?? '';
      delete process.env[k];
    }
  }
  const files = loadEnv(mode, process.cwd(), SERVER_KEYS);
  const merged = { ...shell };
  for (const [k, v] of Object.entries(files)) if (v) merged[k] = v;
  return merged;
}

function apiRoutes(env: Record<string, string>): Plugin {
  for (const [k, v] of Object.entries(env)) if (SERVER_KEYS.some((p) => k.startsWith(p)) && v) process.env[k] = v;

  const handle = async (server: ViteDevServer, req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const name = url.pathname.replace(/^\/api\//, '').replace(/\/$/, '');
    if (!/^[a-z-]+$/.test(name)) return next();
    let mod: Record<string, unknown>;
    try {
      mod = await server.ssrLoadModule(`/api/${name}.ts`);
    } catch {
      return next();
    }
    const fn = mod[req.method ?? 'GET'];
    if (typeof fn !== 'function') {
      res.statusCode = 405;
      return res.end();
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(url, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    try {
      const response: Response = await fn(request);
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      server.config.logger.error(String(err));
      res.statusCode = 500;
      res.end(JSON.stringify({ error: 'server' }));
    }
  };

  return {
    name: 'margin-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        handle(server, req, res, next);
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), apiRoutes(fileEnv(mode))],
  server: { port: 5190 },
  preview: { port: 4190 },
}));
