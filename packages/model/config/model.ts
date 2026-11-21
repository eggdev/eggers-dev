import { Config } from 'effect';

/**
 * The settings of the Claude API. `ANTHROPIC_API_KEY` is the key: without it
 * the model is not connected, and nothing calls the API.
 * `ANTHROPIC_BASE_URL` is optional; production points it at Cloudflare AI
 * Gateway. Development reads both from `apps/api/.env.local`, which git
 * ignores. The key is redacted, so a log of the config never shows it.
 */
export const modelSettings = Config.all({
  apiKey: Config.option(Config.Redacted('ANTHROPIC_API_KEY')),
  baseUrl: Config.option(Config.String('ANTHROPIC_BASE_URL')),
});
