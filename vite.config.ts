import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { traceCreasePattern, type TraceRequestBody } from './server/traceCreasePattern';

const MAX_BODY_BYTES = 10 * 1024 * 1024;

function traceApiDevPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'trace-crease-pattern-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/trace-crease-pattern', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Allow', 'POST');
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Method not allowed. Use POST.' }));
          return;
        }
        let size = 0;
        let aborted = false;
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => {
          if (aborted) return;
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            aborted = true;
            res.statusCode = 413;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: 'That image is too large. Please use a smaller photo.' }));
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => {
          if (aborted) return;
          let body: TraceRequestBody;
          try {
            body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as TraceRequestBody;
          } catch {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: 'Invalid JSON request body.' }));
            return;
          }
          void traceCreasePattern(body, env).then((result) => {
            res.statusCode = result.status;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(result.body));
          });
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [tailwindcss(), react(), traceApiDevPlugin(env)],
    server: {
      port: 5173,
      host: true,
    },
  };
});
