import { expect, test } from 'bun:test';

import { deploy, deploySteps } from '@tools/cloudflare-deploy';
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
