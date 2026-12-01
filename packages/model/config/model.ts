import { Config } from 'effect';

/**
 * Which provider answers each model call: `workers-ai`, the default, through
 * the `AI` binding with no key; `anthropic`, the Claude API with
 * `ANTHROPIC_API_KEY`; or `off`, which `apps/api/dev.ts` sets.
 */
export const modelProvider = Config.Literals(
  ['workers-ai', 'anthropic', 'off'],
  'MODEL_PROVIDER',
).pipe(Config.withDefault('workers-ai'));

/** `AI_GATEWAY_ID`, optional: the Cloudflare AI Gateway of each Workers AI call. */
export const workersAiSettings = Config.all({
  gatewayId: Config.option(Config.String('AI_GATEWAY_ID')),
});

/**
 * The settings of the Claude API. `ANTHROPIC_API_KEY` is the key: without it
 * the Claude model is not connected, and nothing calls the API.
 * `ANTHROPIC_BASE_URL` is optional; it can point at Cloudflare AI Gateway.
 * Development reads both from `apps/api/.env.local`, which git ignores. The
 * key is redacted, so a log of the config never shows it.
 */
export const modelSettings = Config.all({
  apiKey: Config.option(Config.Redacted('ANTHROPIC_API_KEY')),
  baseUrl: Config.option(Config.String('ANTHROPIC_BASE_URL')),
});
