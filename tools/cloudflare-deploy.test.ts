import { expect, test } from 'bun:test';

import * as CloudflareDeploy from '@tools/cloudflare-deploy';
import type { Step } from '@tools/cloudflare-deploy';

const line = (step: Step) => `(${step.cwd}) ${step.command.join(' ')}`;

test('a deploy builds the web Worker, then deploys the API before the web client', () => {
  expect(CloudflareDeploy.deploySteps(false).map(line)).toEqual([
    '(apps/web) bun run build:web',
    '(apps/api) bunx wrangler deploy',
    '(apps/web) bunx wrangler deploy',
  ]);
});

test('a dry run passes --dry-run to each Wrangler deploy, so nothing uploads', () => {
  const wrangler = CloudflareDeploy.deploySteps(true).filter(
    (step) => step.command[1] === 'wrangler',
  );
  expect(wrangler).toHaveLength(2);
  for (const step of wrangler) {
    expect(step.command.at(-1)).toBe('--dry-run');
  }
});

test('a failed step stops the deploy with its exit code, so the web client never ships alone', async () => {
  const ran: string[] = [];
  const lines: string[] = [];
  const slept: number[] = [];
  const code = await CloudflareDeploy.deploy(
    CloudflareDeploy.deploySteps(false),
    (step) => {
      ran.push(line(step));
      return Promise.resolve(step.cwd === 'apps/api' ? 7 : 0);
    },
    (text) => lines.push(text),
    {
      sleep: (ms) => {
        slept.push(ms);
        return Promise.resolve();
      },
    },
  );
  expect(code).toBe(7);
  expect(ran).toEqual([
    '(apps/web) bun run build:web',
    '(apps/api) bunx wrangler deploy',
    '(apps/api) bunx wrangler deploy',
    '(apps/api) bunx wrangler deploy',
  ]);
  expect(slept).toEqual([5000, 15_000]);
  expect(lines.at(-1)).toContain('Nothing after it ran.');
});

test('retries transient wrangler deploy failures with 5s then 15s backoff and succeeds on a later attempt', async () => {
  const ran: string[] = [];
  const lines: string[] = [];
  const slept: number[] = [];
  let apiAttempts = 0;
  const code = await CloudflareDeploy.deploy(
    CloudflareDeploy.deploySteps(false),
    (step) => {
      ran.push(line(step));
      if (step.cwd === 'apps/api') {
        apiAttempts += 1;
        return Promise.resolve(apiAttempts < 3 ? 1 : 0);
      }
      return Promise.resolve(0);
    },
    (text) => lines.push(text),
    {
      sleep: (ms) => {
        slept.push(ms);
        return Promise.resolve();
      },
    },
  );
  expect(code).toBe(0);
  expect(ran).toEqual([
    '(apps/web) bun run build:web',
    '(apps/api) bunx wrangler deploy',
    '(apps/api) bunx wrangler deploy',
    '(apps/api) bunx wrangler deploy',
    '(apps/web) bunx wrangler deploy',
  ]);
  expect(slept).toEqual([5000, 15_000]);
  expect(lines.some((entry) => entry.includes('retrying in 5s'))).toBe(true);
  expect(lines.some((entry) => entry.includes('retrying in 15s'))).toBe(true);
});

test('non-wrangler steps and dry-run deploys do not retry on failure', async () => {
  const ranBuild: string[] = [];
  const buildCode = await CloudflareDeploy.deploy(
    CloudflareDeploy.deploySteps(false),
    (step) => {
      ranBuild.push(line(step));
      return Promise.resolve(1);
    },
    () => null,
    { sleep: () => Promise.resolve() },
  );
  expect(buildCode).toBe(1);
  expect(ranBuild).toEqual(['(apps/web) bun run build:web']);

  const ranDry: string[] = [];
  const dryCode = await CloudflareDeploy.deploy(
    CloudflareDeploy.deploySteps(true),
    (step) => {
      ranDry.push(line(step));
      return Promise.resolve(step.cwd === 'apps/api' ? 1 : 0);
    },
    () => null,
    { sleep: () => Promise.resolve() },
  );
  expect(dryCode).toBe(1);
  expect(ranDry).toEqual([
    '(apps/web) bun run build:web',
    '(apps/api) bunx wrangler deploy --dry-run',
  ]);
});

test('a deploy whose steps all pass exits 0', async () => {
  expect(
    await CloudflareDeploy.deploy(
      CloudflareDeploy.deploySteps(false),
      () => Promise.resolve(0),
      () => null,
    ),
  ).toBe(0);
});

test('the required secrets come from the config of the API Worker: the three of Access and the X token, and no model key with Workers AI', async () => {
  expect(
    CloudflareDeploy.requiredSecrets(await Bun.file('apps/api/wrangler.jsonc').text()),
  ).toEqual(['ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'ACCESS_OWNER_EMAIL', 'X_BEARER_TOKEN']);
});

/** A config of the API Worker with this model provider and one required secret. */
const configWith = (provider: string) =>
  JSON.stringify({ vars: { MODEL_PROVIDER: provider }, secrets: { required: ['ACCESS_AUD'] } });

test('with MODEL_PROVIDER anthropic, the Claude secrets are required too', () => {
  expect(CloudflareDeploy.requiredSecrets(configWith('anthropic'))).toEqual([
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_BASE_URL',
    'ACCESS_AUD',
  ]);
  expect(CloudflareDeploy.requiredSecrets(configWith('workers-ai'))).toEqual(['ACCESS_AUD']);
});

/** The JSON that `wrangler secret list` prints for these secret names. */
const listed = (names: string[]) =>
  JSON.stringify(names.map((name) => ({ name, type: 'secret_text' })));

test('a Worker that holds each required secret passes the check', () => {
  expect(CloudflareDeploy.secretsProblem(listed(['A', 'B', 'EXTRA']), ['A', 'B'])).toBeNull();
});

test('a missing secret stops the deploy, and the message names each one', () => {
  const problem = CloudflareDeploy.secretsProblem(listed(['A']), [
    'A',
    'ACCESS_AUD',
    'ANTHROPIC_API_KEY',
  ]);
  expect(problem).toContain('lacks the secrets ACCESS_AUD, ANTHROPIC_API_KEY');
  expect(CloudflareDeploy.secretsProblem('[]', ['A'])).toContain('lacks the secrets A');
  expect(CloudflareDeploy.secretsProblem('[]', ['ACCESS_TEAM_DOMAIN'])).toContain(
    'ACCESS_TEAM_DOMAIN is the team domain from Zero Trust > Settings, as `<team>.cloudflareaccess.com`',
  );
});

test('output that is not a JSON list of secrets stops the deploy too', () => {
  expect(CloudflareDeploy.secretsProblem('You are not signed in.', ['A'])).toContain(
    'printed no JSON list',
  );
});

const sampleSha = '4096e4f84b0be59da44ab4a33d5736828d51f0c3';

test('deploySteps stamps BUILD_SHA into the web build and both Wrangler deploys when a SHA is resolved', () => {
  const steps = CloudflareDeploy.deploySteps(false, sampleSha);
  expect(steps).toEqual([
    { command: ['bun', 'run', 'build:web'], cwd: 'apps/web', env: { BUILD_SHA: sampleSha } },
    { command: ['bunx', 'wrangler', 'deploy', '--var', `BUILD_SHA:${sampleSha}`], cwd: 'apps/api' },
    { command: ['bunx', 'wrangler', 'deploy', '--var', `BUILD_SHA:${sampleSha}`], cwd: 'apps/web' },
  ]);
  expect(CloudflareDeploy.resolveDeploySha({ DEPLOY_SHA: sampleSha.toUpperCase() }, () => '')).toBe(
    sampleSha,
  );
  expect(CloudflareDeploy.resolveDeploySha({ DEPLOY_SHA: 'not-a-sha' }, () => '')).toBeNull();
});

test('verifyLiveDeployment passes only when exact Web + API SHAs and all Access/MCP canaries hold', async () => {
  let rollout = 0;
  let studioStatus = 302;
  let mcpStatus = 403;
  let apiSha = sampleSha;
  let webSha = sampleSha;

  const server = Bun.serve({
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === '/public/version') {
        rollout += 1;
        const reported = rollout === 1 ? '0000000000000000000000000000000000000000' : apiSha;
        return Response.json({ service: 'eggers-dev-api', revision: reported });
      }
      if (pathname === '/version') {
        return Response.json({
          service: 'eggers-dev-web',
          revision: webSha,
          apiRevision: apiSha,
        });
      }
      if (pathname === '/') {
        return new Response('<!doctype html><html><body>Eggers.dev</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      if (pathname === '/studio') {
        return new Response('', {
          status: studioStatus,
          headers: { location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login' },
        });
      }
      if (pathname === '/studio/mcp' && request.method === 'POST') {
        return new Response('Forbidden', { status: mcpStatus });
      }
      return new Response('not found', { status: 404 });
    },
  });

  try {
    const url = server.url.origin;
    const logs: string[] = [];
    expect(
      await CloudflareDeploy.verifyLiveDeployment(url, sampleSha, {
        log: (l) => logs.push(l),
        waitMs: 500,
        pollMs: 10,
      }),
    ).toBe(0);
    expect(logs.at(-1)).toContain(`web=${sampleSha}, api=${sampleSha}`);

    // Fail closed on short/invalid SHA.
    expect(
      await CloudflareDeploy.verifyLiveDeployment(url, '4096e4f', {
        log: () => {},
        waitMs: 0,
      }),
    ).toBe(1);

    // Fail closed if API Worker reports stale SHA.
    apiSha = '1111111111111111111111111111111111111111';
    expect(
      await CloudflareDeploy.verifyLiveDeployment(url, sampleSha, {
        log: () => {},
        waitMs: 20,
        pollMs: 5,
      }),
    ).toBe(1);
    apiSha = sampleSha;

    // Fail closed if Web Worker reports stale SHA.
    webSha = '2222222222222222222222222222222222222222';
    expect(
      await CloudflareDeploy.verifyLiveDeployment(url, sampleSha, {
        log: () => {},
        waitMs: 20,
        pollMs: 5,
      }),
    ).toBe(1);
    webSha = sampleSha;

    // Fail closed if Studio leaks 200 to a stranger.
    studioStatus = 200;
    expect(
      await CloudflareDeploy.verifyLiveDeployment(url, sampleSha, {
        log: () => {},
        waitMs: 0,
      }),
    ).toBe(1);
    studioStatus = 403;
    expect(
      await CloudflareDeploy.verifyLiveDeployment(url, sampleSha, {
        log: () => {},
        waitMs: 0,
      }),
    ).toBe(0);

    // Fail closed if unauthenticated POST /studio/mcp does not return 403.
    mcpStatus = 200;
    expect(
      await CloudflareDeploy.verifyLiveDeployment(url, sampleSha, {
        log: () => {},
        waitMs: 0,
      }),
    ).toBe(1);
  } finally {
    server.stop(true);
  }
});
