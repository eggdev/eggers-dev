import path from 'node:path';

import { devDecisionProvider, devModelFlags, devProvider } from '@/dev-model';

/**
 * The `dev` command of the API: the Worker and its Durable Object on the
 * local Workers runtime, through `wrangler dev`. `tools/dev.ts` starts it
 * through portless, which names the port and the host in `PORT` and `HOST`.
 * Wrangler reads neither, so this script passes them as flags.
 *
 * - The SQLite file of the object stays in `.data/durable-object` of the
 *   checkout, so each worktree has its own data, and a restart keeps it.
 * - The development identity: `NODE_ENV=development` and `API_IDENTITY=dev`.
 * - Wrangler takes each variable and secret that `wrangler.jsonc` names from
 *   the environment first, then from `apps/api/.env.local`. So
 *   `SYNC_ORIGINS`, which `tools/dev.ts` computes, reaches the Worker. No
 *   value goes on the command line, where `ps` would show it.
 * - The model is off, with `MODEL_PROVIDER=off`, unless the caller opts in
 *   with `MODEL_PROVIDER=workers-ai`. See `src/dev-model.ts`.
 *
 * Wrangler runs in a process group of its own, and a stop signal reaches the
 * whole group, so no workerd process outlives the run.
 */
const root = path.join(import.meta.dirname, '../..');

/** The environment of `wrangler dev`: the caller's, with the development identity. */
export function devEnv(
  env: Record<string, string | undefined>,
): Record<string, string | undefined> {
  return {
    ...env,
    NODE_ENV: 'development',
    API_IDENTITY: 'dev',
    MODEL_PROVIDER: devProvider(env),
    DECISION_PROVIDER: devDecisionProvider(env),
    WRANGLER_SEND_METRICS: 'false',
  };
}

/** The command line of `wrangler dev` for this checkout. */
export function devCommand(env: Record<string, string | undefined>): Array<string> {
  return [
    path.join(root, 'node_modules/.bin/wrangler'),
    'dev',
    '--port',
    env.PORT ?? '4000',
    '--ip',
    env.HOST ?? '127.0.0.1',
    '--persist-to',
    path.join(root, '.data/durable-object'),
    '--show-interactive-dev-session=false',
    ...devModelFlags(env),
  ];
}

if (import.meta.main) {
  const wrangler = Bun.spawn(devCommand(process.env), {
    cwd: import.meta.dirname,
    env: devEnv(process.env),
    stdout: 'inherit',
    stderr: 'inherit',
    detached: true,
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => process.kill(-wrangler.pid, signal));
  }
  process.exitCode = await wrangler.exited;
}
