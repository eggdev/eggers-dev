import { expect, test } from 'bun:test';

import { readJobLog } from '@tools/github/failures';
import { fake, fakeClock, noWrite } from '@tools/github/fake-run';
import { runPr } from '@tools/github/pr';
import type { Result } from '@tools/github/run';
import { prStatus } from '@tools/github/status';

const head = 'abc1234def';
const check = (name: string, conclusion: string, status = 'COMPLETED') => ({
  __typename: 'CheckRun',
  name,
  status,
  conclusion,
  detailsUrl: `https://github.com/o/r/actions/runs/1/job/${name.length}`,
});
const view = (rollup: Array<object>) => ({
  out: JSON.stringify({
    number: 7,
    url: 'https://github.com/o/r/pull/7',
    state: 'OPEN',
    headRefOid: head,
    baseRefName: 'main',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN',
    statusCheckRollup: rollup,
  }),
});
const rules: [string, Partial<Result>] = [
  'gh api repos/{owner}/{repo}/rules/branches/main',
  { out: '["validate","journeys"]' },
];

test('status reads the checks, the required checks and the merge state', async () => {
  const gh = fake([
    ['gh pr view 7', view([check('validate', 'SUCCESS'), check('journeys', 'SUCCESS')])],
    rules,
  ]);
  const status = await prStatus(gh.run, '7');
  expect(status).toMatchObject({
    counts: { pass: 2, fail: 0, pending: 0 },
    review: 'none required',
    ready: true,
  });
});

test('a required check that has not started is pending, so the PR is not ready', async () => {
  const gh = fake([['gh pr view 7', view([check('journeys', 'SUCCESS')])], rules]);
  const status = await prStatus(gh.run, '7');
  expect(status.required[0]).toMatchObject({ name: 'validate', state: 'pending' });
  expect(status).toMatchObject({ counts: { pending: 1 }, ready: false });
});

test('wait polls until no check is pending, and stops at the timeout', async () => {
  const pending = view([check('validate', '', 'IN_PROGRESS'), check('journeys', 'SUCCESS')]);
  const done = view([check('validate', 'FAILURE'), check('journeys', 'SUCCESS')]);
  const gh = fake([['gh pr view 7', [pending, pending, done]], rules]);
  const clock = fakeClock();
  expect(await runPr(['wait', '7', '--json'], gh.run, noWrite, clock)).toBe(1);
  expect(clock.slept).toBe(40_000);

  const stuck = fake([['gh pr view 7', pending], rules]);
  expect(await runPr(['wait', '7', '--timeout', '60s'], stuck.run, noWrite, fakeClock())).toBe(2);
});

const nxLog = [
  '2026-10-30T18:42:59.5Z ##[group]Run bun run validate',
  '2026-10-30T18:43:00.0Z \u001B[32m✔\u001B[39m  nx run clutch:lint',
  '2026-10-30T18:43:10.3Z ##[group]❌ > nx run clutch:check-changeset',
  '2026-10-30T18:43:10.3Z ',
  '2026-10-30T18:43:10.3Z Changeset check failed.',
  '2026-10-30T18:43:10.4Z ##[endgroup]',
  '2026-10-30T18:43:49.2Z Failed tasks:',
  '2026-10-30T18:43:49.2Z ',
  '2026-10-30T18:43:49.2Z - clutch:check-changeset',
  '2026-10-30T18:43:49.2Z ',
  '2026-10-30T18:43:49.2Z  full log: /home/runner/.nx/cache/terminalOutputs/123',
  '2026-10-30T18:43:49.3Z ##[error]Process completed with exit code 130.',
  '2026-10-30T18:43:50.0Z Post job cleanup.',
].join('\n');

test('a job log names the failed step and each failed Nx task with its own output', () => {
  const read = readJobLog(nxLog);
  expect(read.step).toBe('bun run validate');
  expect(read.tasks).toEqual([
    { name: 'clutch:check-changeset', output: 'Changeset check failed.' },
  ]);
  expect(read.tail).toContain('##[error]Process completed with exit code 130.');
  expect(read.tail).not.toContain('\u001B[');
  expect(read.tail).not.toContain('Post job cleanup');
});

test('failures reads the log of each failed job only', async () => {
  const gh = fake([
    ['gh pr view 7', view([check('validate', 'FAILURE'), check('journeys', 'SUCCESS')])],
    rules,
    ['gh api repos/{owner}/{repo}/actions/jobs/8/logs', { out: nxLog }],
  ]);
  const logged: Array<string> = [];
  const original = console.log;
  console.log = (text: string) => logged.push(text);
  try {
    expect(await runPr(['failures', '7'], gh.run, noWrite)).toBe(0);
  } finally {
    console.log = original;
  }
  expect(gh.calls.filter((call) => call.includes('/logs'))).toEqual([
    'gh api repos/{owner}/{repo}/actions/jobs/8/logs --allow-escape-sequences',
  ]);
  expect(logged.join('\n')).toContain(
    '-- Nx task clutch:check-changeset failed:\nChangeset check failed.',
  );
});

test('failures reports a job log that GitHub no longer has', async () => {
  const gh = fake([
    ['gh pr view 7', view([check('validate', 'CANCELLED'), check('journeys', 'SUCCESS')])],
    rules,
    ['gh api repos/{owner}/{repo}/actions/jobs/8/logs', { ok: false, err: 'gh: HTTP 404' }],
  ]);
  const logged: Array<string> = [];
  const original = console.log;
  console.log = (text: string) => logged.push(text);
  try {
    expect(await runPr(['failures', '7'], gh.run, noWrite)).toBe(0);
  } finally {
    console.log = original;
  }
  expect(logged.join('\n')).toContain('The log is not available: gh: HTTP 404');
});
test('failures reports a job that never started, with its annotation', async () => {
  const gh = fake([
    ['gh pr view 7', view([check('validate', 'CANCELLED'), check('journeys', 'SUCCESS')])],
    rules,
    ['gh api repos/{owner}/{repo}/actions/jobs/8/logs', { ok: false, err: 'gh: HTTP 404' }],
    [
      'gh api repos/{owner}/{repo}/check-runs/8/annotations',
      { out: 'The job was not started because recent account payments have failed.\n' },
    ],
  ]);
  const logged: Array<string> = [];
  const original = console.log;
  console.log = (text: string) => logged.push(text);
  try {
    expect(await runPr(['failures', '7'], gh.run, noWrite)).toBe(0);
  } finally {
    console.log = original;
  }
  expect(logged.join('\n')).toContain(
    'The log is not available: gh: HTTP 404\nAnnotations:\nThe job was not started because recent account payments have failed.',
  );
});

test('wait keeps waiting while GitHub still shows an older head than the checkout', async () => {
  const old = {
    ...JSON.parse(view([check('validate', 'SUCCESS'), check('journeys', 'SUCCESS')]).out),
    headRefName: 'fix/x',
  };
  const fresh = { ...old, headRefOid: 'new9999' };
  const gh = fake([
    ['gh pr view 7', [{ out: JSON.stringify(old) }, { out: JSON.stringify(fresh) }]],
    rules,
    ['git branch --show-current', { out: 'fix/x\n' }],
    ['git rev-parse HEAD', { out: 'new9999\n' }],
  ]);
  const clock = fakeClock();
  const original = console.log;
  console.log = () => {};
  try {
    expect(await runPr(['wait', '7'], gh.run, noWrite, clock)).toBe(0);
  } finally {
    console.log = original;
  }
  // The first poll saw the old head, so wait slept once before it trusted the checks.
  expect(clock.slept).toBe(20_000);
});

test('a required code-owner review keeps a green PR from ready', async () => {
  const blocked = {
    ...JSON.parse(view([check('validate', 'SUCCESS'), check('journeys', 'SUCCESS')]).out),
    reviewDecision: 'REVIEW_REQUIRED',
  };
  const gh = fake([['gh pr view 7', { out: JSON.stringify(blocked) }], rules]);
  expect(await prStatus(gh.run, '7')).toMatchObject({ review: 'REVIEW_REQUIRED', ready: false });
});

test('a merge state that a rule blocks keeps a green PR from ready', async () => {
  const blocked = {
    ...JSON.parse(view([check('validate', 'SUCCESS'), check('journeys', 'SUCCESS')]).out),
    mergeStateStatus: 'BLOCKED',
  };
  const gh = fake([['gh pr view 7', { out: JSON.stringify(blocked) }], rules]);
  expect(await prStatus(gh.run, '7')).toMatchObject({ review: 'BLOCKED by a rule', ready: false });
});
