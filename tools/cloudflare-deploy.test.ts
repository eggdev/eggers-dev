import { expect, test } from 'bun:test';

import { deploy, deploySteps, requiredSecrets, secretsProblem } from '@tools/cloudflare-deploy';
import type { Step } from '@tools/cloudflare-deploy';

const line = (step: Step) => `(${step.cwd}) ${step.command.join(' ')}`;

test('a deploy builds the web Worker, then deploys the API before the web client', () => {
  expect(deploySteps(false).map(line)).toEqual([
    '(apps/app) bun run build:web',
    '(apps/api) bunx wrangler deploy',
    '(apps/app) bunx wrangler deploy --config dist/worker/wrangler.json',
  ]);
  expect(deploySteps(false)[0]?.env).toEqual({ WEB_DEPLOY: 'cloudflare' });
});

test('a dry run passes --dry-run to each Wrangler deploy, so nothing uploads', () => {
  const wrangler = deploySteps(true).filter((step) => step.command[1] === 'wrangler');
  expect(wrangler).toHaveLength(2);
  for (const step of wrangler) {
    expect(step.command.at(-1)).toBe('--dry-run');
  }
});

test('a failed step stops the deploy with its exit code, so the web client never ships alone', async () => {
  const ran: Array<string> = [];
  const lines: Array<string> = [];
  const code = await deploy(
    deploySteps(false),
    (step) => {
      ran.push(line(step));
      return Promise.resolve(step.cwd === 'apps/api' ? 7 : 0);
    },
    (text) => lines.push(text),
  );
  expect(code).toBe(7);
  expect(ran).toEqual(['(apps/app) bun run build:web', '(apps/api) bunx wrangler deploy']);
  expect(lines.at(-1)).toContain('Nothing after it ran.');
});

test('a deploy whose steps all pass exits 0', async () => {
  expect(
    await deploy(
      deploySteps(false),
      () => Promise.resolve(0),
      () => null,
    ),
  ).toBe(0);
});

test('the required secrets come from the config of the API Worker: the three of Access and the X token, and no model key with Workers AI', async () => {
  expect(requiredSecrets(await Bun.file('apps/api/wrangler.jsonc').text())).toEqual([
    'ACCESS_TEAM_DOMAIN',
    'ACCESS_AUD',
    'ACCESS_OWNER_EMAIL',
    'X_BEARER_TOKEN',
  ]);
});

/** A config of the API Worker with this model provider and one required secret. */
const configWith = (provider: string) =>
  JSON.stringify({ vars: { MODEL_PROVIDER: provider }, secrets: { required: ['ACCESS_AUD'] } });

test('with MODEL_PROVIDER anthropic, the Claude secrets are required too', () => {
  expect(requiredSecrets(configWith('anthropic'))).toEqual([
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_BASE_URL',
    'ACCESS_AUD',
  ]);
  expect(requiredSecrets(configWith('workers-ai'))).toEqual(['ACCESS_AUD']);
});

/** The JSON that `wrangler secret list` prints for these secret names. */
const listed = (names: Array<string>) =>
  JSON.stringify(names.map((name) => ({ name, type: 'secret_text' })));

test('a Worker that holds each required secret passes the check', () => {
  expect(secretsProblem(listed(['A', 'B', 'EXTRA']), ['A', 'B'])).toBeNull();
});

test('a missing secret stops the deploy, and the message names each one', () => {
  const problem = secretsProblem(listed(['A']), ['A', 'ACCESS_AUD', 'ANTHROPIC_API_KEY']);
  expect(problem).toContain('lacks the secrets ACCESS_AUD, ANTHROPIC_API_KEY');
  expect(secretsProblem('[]', ['A'])).toContain('lacks the secrets A');
  expect(secretsProblem('[]', ['ACCESS_TEAM_DOMAIN'])).toContain(
    'ACCESS_TEAM_DOMAIN is the team domain from Zero Trust > Settings, as `<team>.cloudflareaccess.com`',
  );
});

test('output that is not a JSON list of secrets stops the deploy too', () => {
  expect(secretsProblem('You are not signed in.', ['A'])).toContain('printed no JSON list');
});
