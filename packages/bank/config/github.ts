import { Config } from 'effect';

/**
 * `GITHUB_TOKEN`, optional: a fine-grained GitHub personal access token with
 * read-only Contents and Metadata access. Public repositories mine without it;
 * private repositories require it. Redacted so logs never print the token.
 */
export const githubSettings = Config.all({
  token: Config.option(Config.Redacted('GITHUB_TOKEN')),
});
