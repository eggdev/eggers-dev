import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Agent } from 'node:https';
import { homedir } from 'node:os';
import path from 'node:path';
import { getCACertificates } from 'node:tls';

export function apiProxyAgent(origin: URL, env = process.env): Agent {
  const file = path.join(env['PORTLESS_STATE_DIR'] || path.join(homedir(), '.portless'), 'ca.pem');
  const ca =
    origin.hostname.endsWith('.localhost') && existsSync(file)
      ? [...getCACertificates('default'), readFileSync(file, 'utf-8')]
      : undefined;
  return new Agent({ servername: origin.hostname, ...(ca ? { ca } : {}) });
}

export function readNodeBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (!req.method || req.method === 'GET' || req.method === 'HEAD') {
    const empty: Uint8Array<ArrayBuffer> | undefined = undefined;
    return Promise.resolve(empty);
  }
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

export function nodeHeaders(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') {
      headers.set(key, value);
    } else if (globalThis.Array.isArray(value)) {
      headers.set(key, value.join(', '));
    }
  }
  return headers;
}

export async function writeWebResponse(method: string, response: Response, res: ServerResponse) {
  res.statusCode = response.status;
  for (const [key, value] of response.headers.entries()) {
    res.setHeader(key, value);
  }
  if (method === 'HEAD' || !response.body) {
    res.end();
    return;
  }
  const reader = response.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    res.write(value);
  }
  res.end();
}
