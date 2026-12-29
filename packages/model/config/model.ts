import { Config } from 'effect';

/**
 * Which provider answers each model call: `workers-ai`, the default, through
 * the `AI` binding with no key; `anthropic`, the Claude API with
 * `ANTHROPIC_API_KEY`; `google`, the Gemini OpenAI-compatible API with
 * `GEMINI_API_KEY` or `GOOGLE_API_KEY`; `openai`, an OpenAI-compatible HTTP
 * server with `OPENAI_BASE_URL` (defaulting fallback to `workers-ai`); or
 * `off`, which dev sets.
 */
export const modelProvider = Config.Literals(
  ['workers-ai', 'anthropic', 'google', 'openai', 'off'],
  'MODEL_PROVIDER',
).pipe(Config.withDefault('workers-ai'));

/**
 * Optional explicit fallback provider: `workers-ai`, `google`, or `off`.
 * When unset, `openai` defaults to `workers-ai`, and other providers default
 * to `google` (auto-enabled when a Gemini key is set).
 */
export const modelFallbackProvider = Config.option(
  Config.Literals(['workers-ai', 'google', 'off'], 'MODEL_FALLBACK_PROVIDER'),
);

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

/**
 * The settings of Google Gemini (used either as `MODEL_PROVIDER=google` or as
 * automatic fallback when a key is present). Accepts `GEMINI_API_KEY` or
 * `GOOGLE_API_KEY` (both redacted). `GOOGLE_MODEL` optionally overrides the
 * default model ID.
 */
export const googleSettings = Config.all({
  geminiApiKey: Config.option(Config.Redacted('GEMINI_API_KEY')),
  googleApiKey: Config.option(Config.Redacted('GOOGLE_API_KEY')),
  model: Config.option(Config.String('GOOGLE_MODEL')),
});

/**
 * The settings of an OpenAI-compatible HTTP provider (`MODEL_PROVIDER=openai`),
 * such as self-hosted Spark `muse-glimmer-1.5-30b` behind Cloudflare Access.
 * `OPENAI_BASE_URL` is normalized to strip trailing slashes and append
 * `/chat/completions` when not already present. Credentials are redacted.
 */
export const openaiSettings = Config.all({
  baseUrl: Config.option(Config.String('OPENAI_BASE_URL')),
  model: Config.option(Config.String('OPENAI_MODEL')),
  apiKey: Config.option(Config.Redacted('OPENAI_API_KEY')),
  cfAccessClientId: Config.option(Config.Redacted('OPENAI_CF_ACCESS_CLIENT_ID')),
  cfAccessClientSecret: Config.option(Config.Redacted('OPENAI_CF_ACCESS_CLIENT_SECRET')),
});

/**
 * Which rapid-decision provider answers scraping and triage calls: `laya`, the
 * default self-hosted container, or `off`, which `apps/api/dev.ts` sets unless
 * `LAYA_BASE_URL` opts in.
 */
export const decisionProvider = Config.Literals(['laya', 'off'], 'DECISION_PROVIDER').pipe(
  Config.withDefault('laya'),
);

/** Optional `LAYA_BASE_URL` overriding the Cloudflare Container binding in local dev or tests. */
export const layaSettings = Config.all({
  baseUrl: Config.option(Config.String('LAYA_BASE_URL')),
});
