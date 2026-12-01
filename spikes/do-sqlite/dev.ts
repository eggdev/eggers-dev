import path from 'node:path';

/**
 * The `dev` command of the API in the spike. `tools/dev.ts` starts it through
 * portless, which names the port and the host in `PORT` and `HOST`. Wrangler
 * reads neither, so this script passes them as flags. Each setting that
 * `tools/dev.ts` computes, such as `SYNC_ORIGINS`, goes in as a `--var`. The
 * SQLite file of the Durable Object stays in `.data/`, as PGlite's did.
 */
const root = path.join(import.meta.dirname, '../..');
const vars = ['SYNC_ORIGINS'].flatMap((name) =>
  process.env[name] ? ['--var', `${name}:${process.env[name]}`] : [],
);
const wrangler = Bun.spawn(
  [
    path.join(root, 'node_modules/.bin/wrangler'),
    'dev',
    '--port',
    process.env.PORT ?? '4000',
    '--ip',
    process.env.HOST ?? '127.0.0.1',
    '--persist-to',
    path.join(root, '.data/spike-do'),
    '--show-interactive-dev-session=false',
    ...vars,
  ],
  {
    cwd: import.meta.dirname,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    stdout: 'inherit',
    stderr: 'inherit',
  },
);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => wrangler.kill(signal));
}
process.exitCode = await wrangler.exited;
