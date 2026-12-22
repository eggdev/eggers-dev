/**
 * The model of a dev run: `off`, unless the caller's `MODEL_PROVIDER` opts in
 * with `workers-ai`. A Claude key in `apps/api/.env.local` does not reach the
 * Worker, since Wrangler passes only the secrets that its config requires.
 */
export function devProvider(
  env: globalThis.Record<string, string | undefined>,
): 'workers-ai' | 'off' {
  return env['MODEL_PROVIDER'] === 'workers-ai' ? 'workers-ai' : 'off';
}

/**
 * Rapid-triage classifier of a dev run: `off` unless the caller opts in with
 * `DECISION_PROVIDER=laya` and points `LAYA_BASE_URL` at a running server.
 */
export function devDecisionProvider(
  env: globalThis.Record<string, string | undefined>,
): 'laya' | 'off' {
  const baseUrl = (env['LAYA_BASE_URL'] ?? '').trim();
  return env['DECISION_PROVIDER'] === 'laya' && baseUrl !== '' ? 'laya' : 'off';
}

/**
 * The flags of `wrangler dev` for the model. A run that is not `workers-ai`
 * is `--local`, so the `AI` binding starts no remote session, which needs a
 * Cloudflare login and costs neurons.
 */
export function devModelFlags(env: globalThis.Record<string, string | undefined>): string[] {
  return devProvider(env) === 'workers-ai' ? [] : ['--local'];
}
