/**
 * The model of a dev run: `off`, unless the caller's `MODEL_PROVIDER` opts in
 * with `workers-ai`. A Claude key in `apps/api/.env.local` does not reach the
 * Worker, since Wrangler passes only the secrets that its config requires.
 */
export function devProvider(env: Record<string, string | undefined>): 'workers-ai' | 'off' {
  return env.MODEL_PROVIDER === 'workers-ai' ? 'workers-ai' : 'off';
}

/**
 * The flags of `wrangler dev` for the model. A run that is not `workers-ai`
 * is `--local`, so the `AI` binding starts no remote session, which needs a
 * Cloudflare login and costs neurons.
 */
export function devModelFlags(env: Record<string, string | undefined>): Array<string> {
  return devProvider(env) === 'workers-ai' ? [] : ['--local'];
}
