import type { IncomingMessage, ServerResponse } from 'node:http';
import { traceCreasePattern, type TraceRequestBody } from '../server/traceCreasePattern';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

const MAX_BODY_BYTES = 10 * 1024 * 1024;

function readJsonBody(req: VercelRequest): Promise<TraceRequestBody> {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body as TraceRequestBody);
  if (typeof req.body === 'string') return Promise.resolve(JSON.parse(req.body) as TraceRequestBody);
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as TraceRequestBody);
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

export default async function handler(req: VercelRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
  }

  let body: TraceRequestBody;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const e = err as { status?: number; message?: string };
    return sendJson(res, e.status ?? 400, { error: e.message ?? 'Invalid request body.' });
  }

  const result = await traceCreasePattern(body, process.env);
  return sendJson(res, result.status, result.body);
}
