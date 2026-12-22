import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Agent } from 'node:https';
import { homedir } from 'node:os';
import path from 'node:path';
import { getCACertificates } from 'node:tls';

import stylex from '@stylexjs/unplugin/vite';
import tailwindcss from '@tailwindcss/vite';
import { Schema } from 'effect';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin, ViteDevServer } from 'vite';

import { bootScript } from './lib/boot-script.ts';
import { chunkModules } from './lib/chunk-modules.ts';
import { devRouteAction } from './lib/dev-route-policy.ts';

function apiProxyAgent(origin: URL, env = process.env): Agent {
  const file = path.join(env['PORTLESS_STATE_DIR'] || path.join(homedir(), '.portless'), 'ca.pem');
  const ca =
    origin.hostname.endsWith('.localhost') && existsSync(file)
      ? [...getCACertificates('default'), readFileSync(file, 'utf-8')]
      : undefined;
  return new Agent({ servername: origin.hostname, ...(ca ? { ca } : {}) });
}

const root = import.meta.dirname;
const repoRoot = path.resolve(root, '../..');

const stylexOptions = {
  devMode: 'full',
  useCSSLayers: { before: ['properties', 'theme', 'base'], prefix: 'stylex' },
  unstable_moduleResolution: { type: 'commonJS', rootDir: repoRoot },
  aliases: { '@repo/*': [path.join(repoRoot, 'packages/*')] },
  lightningcssOptions: { minify: true },
} as const;

const apiPaths = [
  '/sync',
  '/studio/chat',
  '/studio/boards/',
  '/studio/query/',
  '/studio/agent-stats',
  '/studio/bank-import',
  '/studio/bank-mine',
  '/studio/mcp',
];

const publicPaths = new Set(['/', '/resume.pdf', '/robots.txt', '/sitemap.xml', '/public/chat']);

const PublicHandlerModule = Schema.Struct({
  handlePublicRequest: Schema.Any,
});
const notFoundHtml =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Not found</title></head><body style="font-family: system-ui, sans-serif; max-width: 36rem; margin: 0 auto; padding: 3rem 1rem"><h1>Page not found</h1><p><a href="/">Back to the public page</a></p></body></html>';

const SecurityModule = Schema.Struct({
  isKnownStudioPath: Schema.Any,
  htmlSecurityHeaders: Schema.Any,
});

async function handleDevNonPublicRoute(
  server: ViteDevServer,
  pathname: string,
  method: string,
  res: ServerResponse,
  next: (error?: unknown) => void,
) {
  try {
    const raw = await server.ssrLoadModule('/lib/security-headers.ts');
    const sec = Schema.decodeUnknownSync(SecurityModule)(raw);
    const action = devRouteAction(pathname, {
      publicDir: path.join(root, 'public'),
      apiPaths,
      isKnownStudioPath: sec.isKnownStudioPath,
    });
    if (action === 'passthrough' || action === 'studio') {
      next();
      return;
    }
    res.statusCode = 404;
    if (action === 'not-found-asset') {
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.setHeader('x-robots-tag', 'noindex, nofollow');
      res.end(method === 'HEAD' ? undefined : 'Not found');
      return;
    }
    const headers = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.String))(
      sec.htmlSecurityHeaders([], {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex, nofollow',
      }),
    );
    for (const [key, value] of Object.entries(headers)) {
      res.setHeader(key, value);
    }
    res.end(method === 'HEAD' ? undefined : notFoundHtml);
  } catch (error) {
    return next(error);
  }
}

function bootScriptPlugin(): Plugin {
  return {
    name: 'eggers-dev:boot-script',
    transformIndexHtml: (html) =>
      html.replace('<!-- boot-script -->', `<script>${bootScript}</script>`),
  };
}

function publicAssetsPlugin(): Plugin {
  let scripts: string[] = [];
  let styles: string[] = [];
  let preloads: string[] = [];
  return {
    name: 'eggers-dev:public-assets',
    applyToEnvironment: (environment) => environment.name === 'client',
    generateBundle(_options, bundle) {
      const nextScripts: string[] = [];
      const nextStyles = new Set<string>();
      const nextPreloads = new Set<string>();
      const seen = new Set<string>();
      const collectCss = (fileName: string) => {
        if (seen.has(fileName)) {
          return;
        }
        seen.add(fileName);
        const item = bundle[fileName];
        if (item?.type !== 'chunk') {
          return;
        }
        for (const css of item.viteMetadata?.importedCss ?? []) {
          nextStyles.add(`/${css}`);
        }
        for (const imported of item.imports) {
          collectCss(imported);
        }
      };
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type === 'chunk' && output.isEntry && output.name === 'public') {
          nextScripts.push(`/${fileName}`);
          collectCss(fileName);
          for (const imported of output.imports) {
            nextPreloads.add(`/${imported}`);
          }
        }
      }
      scripts = nextScripts;
      styles = [...nextStyles];
      preloads = [...nextPreloads];
    },
    writeBundle() {
      const studioHtml = readFileSync(path.join(root, 'dist/client/index.html'), 'utf-8');
      const outDir = path.join(root, 'dist/server');
      mkdirSync(outDir, { recursive: true });
      writeFileSync(
        path.join(outDir, 'public-assets.json'),
        `${JSON.stringify({ scripts, styles, preloads, studioHtml }, null, 2)}\n`,
      );
    },
  };
}

function readNodeBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer> | undefined> {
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

function nodeHeaders(req: IncomingMessage): Headers {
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

async function writeWebResponse(method: string, response: Response, res: ServerResponse) {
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

async function serveDevPublic(
  server: ViteDevServer,
  devApiUrl: string,
  rawUrl: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<boolean> {
  const mod = Schema.decodeUnknownSync(PublicHandlerModule)(
    await server.ssrLoadModule('/lib/public-page/routes.ts'),
  );
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const host = req.headers.host ?? '127.0.0.1:5173';
  const body = await readNodeBody(req);
  const method = req.method ?? 'GET';
  const request = new Request(new URL(rawUrl, `${proto}://${host}`), {
    method,
    headers: nodeHeaders(req),
    body: body ?? null,
  });
  const response: Response | null = await mod.handlePublicRequest(
    request,
    { DEV_API_URL: devApiUrl, DEV: true },
    { scripts: ['/src/public-main.ts'], styles: ['/global.css'], preloads: [] },
  );
  if (!response) {
    return false;
  }
  await writeWebResponse(method, response, res);
  return true;
}

async function runDevPublic(
  server: ViteDevServer,
  devApiUrl: string,
  rawUrl: string,
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
) {
  try {
    const handled = await serveDevPublic(server, devApiUrl, rawUrl, req, res);
    if (!handled) {
      return next();
    }
  } catch (error) {
    return next(error);
  }
}

function devPublicMiddleware(devApiUrl: string): Plugin {
  return {
    name: 'eggers-dev:dev-public-routes',
    apply: 'serve',
    configureServer: (server) => {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '/';
        const pathname = rawUrl.split('?')[0] ?? '/';
        if (pathname.endsWith('.woff2') || pathname.endsWith('.ttf')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
        if (publicPaths.has(pathname)) {
          void runDevPublic(server, devApiUrl, rawUrl, req, res, next);
          return;
        }
        const method = req.method ?? 'GET';
        if (method === 'GET' || method === 'HEAD') {
          const fast = devRouteAction(pathname, {
            publicDir: path.join(root, 'public'),
            apiPaths,
            isKnownStudioPath: () => false,
          });
          if (fast === 'passthrough') {
            next();
            return;
          }
          void handleDevNonPublicRoute(server, pathname, method, res, next);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, root, 'VITE_'), ...process.env };
  const devApiUrl = env['DEV_API_URL'] || env['API_PROXY_TARGET'] || 'http://127.0.0.1:8787';
  const targetUrl = new URL(devApiUrl);
  const agent = targetUrl.protocol === 'https:' ? apiProxyAgent(targetUrl, env) : undefined;
  const proxy = Object.fromEntries(
    apiPaths.map((prefix) => [
      prefix,
      {
        target: devApiUrl,
        changeOrigin: true,
        ...(agent ? { agent } : {}),
        ...(prefix === '/sync' ? { ws: true } : {}),
      },
    ]),
  );

  return {
    resolve: {
      alias: {
        '@': root,
        '@repo': path.join(repoRoot, 'packages'),
        '@features': path.join(repoRoot, 'features'),
      },
    },
    optimizeDeps: {
      include: [
        '@stylexjs/stylex',
        'effect',
        'effect/crypto',
        'effect/crypto/SecureRandom',
        'effect/persistence',
        'effect/reactivity',
        'effect/rpc',
        'effect/socket',
        'effect/ui',
        'effect/ui/html',
        'effect/ui/kit',
        'fflate',
        'lucide',
      ],
    },
    build: {
      outDir: 'dist/client',
      manifest: true,
      rolldownOptions: {
        input: {
          studio: path.join(root, 'index.html'),
          public: path.join(root, 'public.html'),
        },
        treeshake: {
          moduleSideEffects: (id) =>
            !id.includes('/packages/design-system/ui/') || id.endsWith('.css'),
        },
      },
    },
    server: {
      strictPort: true,
      warmup: {
        clientFiles: [
          './src/main.ts',
          './src/public-main.ts',
          '../../features/public-page/web/public-chat.ts',
          '../../features/studio/web/applications.ts',
          '../../features/studio/web/bank.ts',
          '../../features/studio/web/bank-import.ts',
          '../../features/studio/web/companies.ts',
          '../../features/studio/web/company.ts',
          '../../features/studio/web/credentials.ts',
          '../../features/studio/web/general-resume.ts',
          '../../features/studio/web/home.ts',
          '../../features/studio/web/job.ts',
          '../../features/studio/web/job-add.ts',
          '../../features/studio/web/jobs.ts',
          '../../features/studio/web/linkedin.ts',
          '../../features/studio/web/profile.ts',
          '../../features/studio/web/project.ts',
          '../../features/studio/web/resume-workbench.ts',
          '../../features/studio/web/role.ts',
          '../../features/studio/web/watching.ts',
        ],
      },
      proxy,
    },
    plugins: [
      devPublicMiddleware(devApiUrl),
      bootScriptPlugin(),
      stylex(stylexOptions),
      tailwindcss(),
      chunkModules(repoRoot),
      publicAssetsPlugin(),
    ],
  };
});
