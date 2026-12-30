/**
 * The model of a dev run: `off` by default unless the caller's `MODEL_PROVIDER`
 * explicitly opts in with `workers-ai` or with `openai` backed by a loopback
 * `OPENAI_BASE_URL`. A Claude key in `apps/api/.env.local` does not reach the
 * Worker, since Wrangler passes only the secrets that its config requires.
 */
export function isLoopbackHttpUrl(raw: string | undefined): boolean {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed || !URL.canParse(trimmed)) {
    return false;
  }
  const parsed = new URL(trimmed);
  return (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    (parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]')
  );
}

export function devProvider(
  env: globalThis.Record<string, string | undefined>,
): 'workers-ai' | 'openai' | 'off' {
  if (env['MODEL_PROVIDER'] === 'workers-ai') {
    return 'workers-ai';
  }
  if (env['MODEL_PROVIDER'] === 'openai' && isLoopbackHttpUrl(env['OPENAI_BASE_URL'])) {
    return 'openai';
  }
  return 'off';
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
 * Cloudflare login and costs neurons. Loopback `openai` passes only its public
 * local endpoint and disables cloud fallbacks.
 */
export function devModelFlags(env: globalThis.Record<string, string | undefined>): string[] {
  const provider = devProvider(env);
  if (provider === 'workers-ai') {
    return [];
  }
  if (provider === 'openai') {
    return [
      '--local',
      '--var',
      `OPENAI_BASE_URL:${(env['OPENAI_BASE_URL'] ?? '').trim()}`,
      '--var',
      'MODEL_FALLBACK_PROVIDER:off',
    ];
  }
  return ['--local'];
}
