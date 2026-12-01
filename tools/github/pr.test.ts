import { expect, test } from 'bun:test';

import { fake, fakeClock, noWrite, trunk } from '@tools/github/fake-run';
import { runPr } from '@tools/github/pr';
import type { Result } from '@tools/github/run';

const quiet = async <T>(work: () => Promise<T>) => {
  const original = console.log;
  console.log = () => {};
  try {
    return await work();
  } finally {
    console.log = original;
  }
};

const open = ['open', '--title', 'fix: a small change', '--body-file', 'body.md'];
const changeset: [string, Partial<Result>] = [
  'git diff --name-only --diff-filter=A',
  { out: '.changeset/x.md\n' },
];
const opened = (url = 'https://github.com/o/r/pull/12'): [string, Partial<Result>] => [
  'gh pr list --state open --head fix/x',
  { out: JSON.stringify([{ number: 12, baseRefName: 'main', url, isDraft: false }]) },
];

test('open pushes the branch, then creates the PR against the default branch', async () => {
  const gh = fake([
    trunk,
    ['git branch --show-current', { out: 'fix/x\n' }],
    changeset,
    ['gh pr list --state open --head fix/x', [{ out: '[]' }, opened()[1]]],
  ]);
  expect(await quiet(() => runPr(open, gh.run, noWrite))).toBe(0);
  const push = gh.calls.indexOf('git push --set-upstream origin HEAD');
  const create = gh.calls.findIndex((call) => call.startsWith('gh pr create --base main'));
  expect(push).toBeGreaterThan(-1);
  expect(create).toBeGreaterThan(push);
});

test('open on a branch with a PR sets its body and creates nothing', async () => {
  const gh = fake([trunk, ['git branch --show-current', { out: 'fix/x\n' }], changeset, opened()]);
  expect(await quiet(() => runPr(open, gh.run, noWrite))).toBe(0);
  expect(gh.calls).toContain(
    'gh api --method PATCH repos/{owner}/{repo}/pulls/12 --field body=@body.md --silent',
  );
  expect(gh.calls.some((call) => call.startsWith('gh pr create'))).toBe(false);
});

test('open refuses a title that is not a conventional commit, before any push', async () => {
  const gh = fake([trunk]);
  await expect(
    runPr(['open', '--title', 'Small change', '--body-file', 'b.md'], gh.run, noWrite),
  ).rejects.toThrow('The PR title must be a conventional commit.');
  expect(gh.calls).toEqual([]);
});

const pr = (rollup: Array<object>, extra: object = {}) => ({
  out: JSON.stringify({
    number: 7,
    url: 'https://github.com/o/r/pull/7',
    state: 'OPEN',
    headRefOid: 'abc1234',
    baseRefName: 'main',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN',
    reviewRequests: [],
    latestReviews: [],
    statusCheckRollup: rollup,
    ...extra,
  }),
});
const status = (state: string) => ({ __typename: 'StatusContext', context: 'validate', state });

test('merge waits for green checks, then merges with a merge commit', async () => {
  const gh = fake([
    ['gh pr view 7 --json mergeCommit', { out: 'def5678\n' }],
    ['gh pr view 7', [pr([status('PENDING')]), pr([status('PENDING')]), pr([status('SUCCESS')])]],
  ]);
  const clock = fakeClock();
  expect(await quiet(() => runPr(['merge', '7'], gh.run, noWrite, clock))).toBe(0);
  expect(gh.calls).toContain('gh pr merge 7 --merge');
  expect(clock.slept).toBe(15_000);
});

test('merge refuses a PR with a failed check, and merges nothing', async () => {
  const gh = fake([['gh pr view 7', pr([status('FAILURE')])]]);
  await expect(runPr(['merge', '7'], gh.run, noWrite, fakeClock())).rejects.toThrow(
    '#7 has 1 failed check(s).',
  );
  expect(gh.calls.some((call) => call.startsWith('gh pr merge'))).toBe(false);
});

test('merge names the reviewer when GitHub still wants a review', async () => {
  const waiting = pr([status('SUCCESS')], {
    reviewDecision: 'REVIEW_REQUIRED',
    reviewRequests: [{ login: 'owner' }],
  });
  const gh = fake([['gh pr view 7', waiting]]);
  await expect(runPr(['merge', '7'], gh.run, noWrite, fakeClock())).rejects.toThrow(
    '#7 needs an approving review from @owner',
  );
});

test('merge of a merged PR reports its merge commit and changes nothing', async () => {
  const merged = { out: JSON.stringify({ state: 'MERGED', mergeCommit: { oid: 'def5678' } }) };
  const gh = fake([['gh pr view 7', merged]]);
  expect(await quiet(() => runPr(['merge', '7'], gh.run, noWrite))).toBe(0);
  expect(gh.calls.some((call) => call.startsWith('gh pr merge'))).toBe(false);
});
