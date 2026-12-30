import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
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

import * as StudioGate from '../../features/studio/gate.ts';
import { bootScript } from './lib/boot-script.ts';
import { chunkModules } from './lib/chunk-modules.ts';
import { readNodeBody, nodeHeaders, writeWebResponse } from './lib/dev-http.ts';
import { devRouteAction } from './lib/dev-route-policy.ts';
import { notFoundHtml } from './lib/not-found-html.ts';
import type { handlePublicRequest } from './lib/public-page/routes.ts';
import { isWritingPath } from './lib/public-page/writing-data.ts';
import type { htmlSecurityHeaders, isKnownStudioPath } from './lib/security-headers.ts';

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
  '/public/version',
  '/studio/chat',
  '/studio/boards/',
  '/studio/query/',
  '/studio/agent-stats',
  '/studio/bank-import',
  '/studio/bank-mine',
  '/studio/mcp',
];

const publicPaths = new Set([
  '/',
  '/version',
  '/references',
  '/resume.pdf',
  '/robots.txt',
  '/sitemap.xml',
  '/llms.txt',
  '/public/chat',
  '/public/references',
  '/public/references/request',
]);

const PublicHandlerModule = Schema.Struct({
  handlePublicRequest: Schema.declare(
    (value): value is typeof handlePublicRequest => typeof value === 'function',
  ),
});

const SecurityModule = Schema.Struct({
  isKnownStudioPath: Schema.declare(
    (value): value is typeof isKnownStudioPath => typeof value === 'function',
  ),
  htmlSecurityHeaders: Schema.declare(
    (value): value is typeof htmlSecurityHeaders => typeof value === 'function',
  ),
});

async function handleDevNonPublicRoute(
  server: ViteDevServer,
  options: DevRouteOptions,
  pathname: string,
  method: string,
  res: ServerResponse,
  next: (error?: unknown) => void,
) {
  try {
    const raw = await server.ssrLoadModule('/lib/security-headers.ts');
    const sec = Schema.decodeUnknownSync(SecurityModule)(raw);
    const action = devRouteAction(pathname, {
      ...options,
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
    const headers = sec.htmlSecurityHeaders([], {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
    });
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

function resolveBuildRevision(): string {
  const fromEnv = process.env['BUILD_SHA']?.trim() ?? '';
  if (/^[0-9a-f]{7,40}$/iu.test(fromEnv)) {
    return fromEnv.toLowerCase();
  }
  try {
    const gitSha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^[0-9a-f]{7,40}$/iu.test(gitSha) ? gitSha.toLowerCase() : 'dev';
  } catch {
    return 'dev';
  }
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
      const revision = resolveBuildRevision();
      const outDir = path.join(root, 'dist/server');
      mkdirSync(outDir, { recursive: true });
      writeFileSync(
        path.join(outDir, 'public-assets.json'),
        `${JSON.stringify({ scripts, styles, preloads, studioHtml, revision }, null, 2)}\n`,
      );
    },
  };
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
  const response = await mod.handlePublicRequest(
    request,
    { DEV_API_URL: devApiUrl, DEV: true },
    {
      scripts: ['/src/public-main.ts'],
      styles: ['/global.css'],
      preloads: [],
      revision: resolveBuildRevision(),
    },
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

type DevRouteOptions = {
  readonly publicDir: string;
  readonly apiPaths: ReadonlyArray<string>;
};

function devPublicMiddleware(devApiUrl: string, options: DevRouteOptions): Plugin {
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
        if (publicPaths.has(pathname) || isWritingPath(pathname)) {
          void runDevPublic(server, devApiUrl, rawUrl, req, res, next);
          return;
        }
        const method = req.method ?? 'GET';
        if (method === 'GET' || method === 'HEAD') {
          const location = StudioGate.legacyWritingLocation(
            pathname,
            rawUrl.slice(pathname.length),
          );
          if (location) {
            res.writeHead(308, { location }).end();
            return;
          }
          const fast = devRouteAction(pathname, {
            ...options,
            isKnownStudioPath: () => false,
          });
          if (fast === 'passthrough') {
            next();
            return;
          }
          void handleDevNonPublicRoute(server, options, pathname, method, res, next);
          return;
        }
        next();
      });
    },
  };
}

function resolveWebImport(fromFile: string, specifier: string): string | null {
  let base: string | null = null;
  if (specifier.startsWith('@repo/design-system/')) {
    base = path.join(
      repoRoot,
      'packages/design-system',
      specifier.slice('@repo/design-system/'.length),
    );
  } else if (specifier.startsWith('@features/')) {
    base = path.join(repoRoot, 'features', specifier.slice('@features/'.length));
  } else if (specifier.startsWith('@/')) {
    base = path.join(root, specifier.slice(2));
  } else if (specifier.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), specifier);
  }
  if (!base) {
    return null;
  }
  for (const candidate of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
    if (candidate.endsWith('.ts') && existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function findWebStylexFiles(): string[] {
  const queue: string[] = [];
  for (const dir of ['apps/web/src', 'features/studio/web', 'features/public-page/web']) {
    const absDir = path.join(repoRoot, dir);
    for (const file of readdirSync(absDir)) {
      if (file.endsWith('.ts') && !file.includes('.test.') && file !== 'worker.ts') {
        queue.push(path.join(absDir, file));
      }
    }
  }
  const seen = new Set<string>();
  const stylexFiles: string[] = [];
  while (queue.length > 0) {
    const file = queue.pop();
    if (!file || seen.has(file)) {
      continue;
    }
    seen.add(file);
    const source = readFileSync(file, 'utf-8');
    if (
      source.includes('stylex.create(') ||
      source.includes('stylex.defineVars(') ||
      source.includes('stylex.keyframes(')
    ) {
      stylexFiles.push(file);
    }
    for (const match of source.matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/gu)) {
      const specifier = match[1];
      const target = specifier ? resolveWebImport(file, specifier) : null;
      if (target && !seen.has(target)) {
        queue.push(target);
      }
    }
  }
  return stylexFiles;
}

function extractStylexTransform(
  plugin: Plugin,
): ((code: string, id: string) => unknown) | undefined {
  const { transform } = plugin;
  if (typeof transform === 'function') {
    return (code, id) => Reflect.apply(transform, {}, [code, id]);
  }
  if (
    transform &&
    typeof transform === 'object' &&
    'handler' in transform &&
    typeof transform.handler === 'function'
  ) {
    const { handler } = transform;
    return (code, id) => Reflect.apply(handler, {}, [code, id]);
  }
  return undefined;
}

async function warmStylexPlugin(plugin: Plugin) {
  const runTransform = extractStylexTransform(plugin);
  if (!runTransform) {
    return;
  }
  for (const file of findWebStylexFiles()) {
    try {
      await runTransform(readFileSync(file, 'utf-8'), file);
    } catch {
      // Fall back to on-demand transform if a file cannot be pre-transformed.
    }
  }
}

async function waitWarmup(promise: Promise<void>, next: () => void) {
  try {
    await promise;
  } catch {
    // Fall back to on-demand transform if warmup fails.
  }
  return next();
}

function stylexWarmupPlugin(stylexPlugin: Plugin): Plugin {
  return {
    name: 'eggers-dev:stylex-warmup',
    apply: 'serve',
    enforce: 'pre',
    configureServer: (server) => {
      let warmed: Promise<void> | undefined;
      const ensureWarmed = () => {
        warmed ??= warmStylexPlugin(stylexPlugin);
        return warmed;
      };
      server.httpServer?.once('listening', () => {
        void ensureWarmed();
      });
      server.middlewares.use((req, _res, next) => {
        if (req.url?.startsWith('/virtual:stylex.css')) {
          void waitWarmup(ensureWarmed(), next);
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

  const stylexPlugin: Plugin = stylex(stylexOptions);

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
      proxy,
    },
    plugins: [
      devPublicMiddleware(devApiUrl, { publicDir: path.join(root, 'public'), apiPaths }),
      bootScriptPlugin(),
      stylexWarmupPlugin(stylexPlugin),
      stylexPlugin,
      tailwindcss(),
      chunkModules(repoRoot),
      publicAssetsPlugin(),
    ],
  };
});
