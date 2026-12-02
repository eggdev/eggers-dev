import { Config } from 'effect';

/**
 * `X_BEARER_TOKEN`, optional: the app bearer token of the X API, a secret of
 * the API Worker. Without it the X source is off, and the studio says so.
 * It is redacted, so a log of the config never shows it.
 */
export const xSettings = Config.all({
  bearerToken: Config.option(Config.Redacted('X_BEARER_TOKEN')),
});
