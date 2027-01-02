import { expect, test } from 'bun:test';

import * as CheckWorkflows from '@tools/check-workflows';
import * as Journeys from '@tools/journeys/journeys';
import { parse } from 'yaml';

const sha = '3d3c42e5aac5ba805825da76410c181273ba90b1';
const file = '.github/workflows/ci.yml';

test('journey shards give IPv4 a second to connect and keep all three devices', async () => {
  type Step = { env?: Record<string, string>; run?: string };
  const { jobs }: { jobs: { journeys_shard: { steps: Step[] } } } = parse(
    await Bun.file(new URL(`../${file}`, import.meta.url)).text(),
  );
  const step = jobs.journeys_shard.steps.find((s) =>
    s.run?.includes('tools/journeys/run.ts --all'),
  );
  const env = step?.env ?? {};
  const node = Bun.spawnSync(
    ['node', '-p', 'require("node:net").getDefaultAutoSelectFamilyAttemptTimeout()'],
    { env: { PATH: process.env['PATH'], NODE_OPTIONS: env['NODE_OPTIONS'] ?? '' } },
  );
  expect(node.exitCode).toBe(0);
  expect(node.stdout.toString().trim()).toBe('1000');
  expect(env['JOURNEY_WORKERS']).toBeUndefined();
  expect(env['JOURNEY_REQUIRE_NONEMPTY']).toBe('1');
  expect(Journeys.activeWebDevices(env).map((device) => device.name)).toEqual([
    'Phone',
    'Tablet',
    'Desktop',
  ]);
});

test('a failed shard keeps its diagnostics outside the journey aggregate on retry', async () => {
  type Step = {
    if?: string;
    uses?: string;
    with?: { name?: string; path?: string; pattern?: string };
  };
  type Job = { steps: Step[] };
  const { jobs }: { jobs: { journeys: Job; journeys_shard: Job } } = parse(
    await Bun.file(new URL(`../${file}`, import.meta.url)).text(),
  );
  const download = jobs.journeys.steps.find((step) =>
    step.uses?.startsWith('actions/download-artifact@'),
  );
  const pattern = new Bun.Glob(download?.with?.pattern ?? '');
  const uploads = jobs.journeys_shard.steps.filter((step) =>
    step.uses?.startsWith('actions/upload-artifact@'),
  );
  const inputs = uploads.filter((step) => pattern.match(step.with?.name ?? ''));

  expect(inputs).toHaveLength(1);
  expect(inputs[0]).toMatchObject({
    if: 'success()',
    with: { path: 'test-results/journeys/measures', 'if-no-files-found': 'error' },
  });
  const traces = uploads.find((step) => step.with?.path === 'test-results/journeys');
  expect(traces?.if).toBe('failure()');
});

/** A workflow whose one job runs `steps`, or calls `uses` as a reusable workflow. */
function workflow({ steps = [], uses }: { steps?: string[]; uses?: string }) {
  const job = uses
    ? `    uses: ${uses}`
    : [
        '    runs-on: ubuntu-26.04',
        '    steps:',
        ...steps.map((step) => `      - uses: ${step}`),
      ].join('\n');
  return ['on: pull_request', 'permissions: { contents: read }', 'jobs:', '  build:', job].join(
    '\n',
  );
}

test('a SHA pin, a local path and a Docker digest pass', () => {
  const source = workflow({
    steps: [
      `actions/checkout@${sha} # v7.0.1`,
      './.github/actions/setup',
      `docker://alpine@sha256:${'a'.repeat(64)}`,
    ],
  });
  expect(CheckWorkflows.findWorkflowErrors(file, source)).toEqual([]);
  expect(
    CheckWorkflows.findWorkflowErrors(file, workflow({ uses: './.github/workflows/doctor.yml' })),
  ).toEqual([]);
});

test('a tag, a branch, a short SHA or a Docker tag fails and names the fix', () => {
  const errors = CheckWorkflows.findWorkflowErrors(
    file,
    workflow({
      steps: [
        'actions/checkout@v7',
        'github/codeql-action/init@main',
        `actions/cache@${sha.slice(0, 7)}`,
        'docker://alpine:3',
      ],
    }),
  );
  expect(errors).toHaveLength(4);
  expect(errors[0]).toContain('`actions/checkout@<sha> # v7`');
  expect(errors[0]).toContain('gh api repos/actions/checkout/git/ref/tags/v7');
  expect(errors[1]).toContain('gh api repos/github/codeql-action/git/ref/tags/main');
  expect(errors[3]).toContain('sha256');
});

test('a reusable workflow from another repository needs a SHA pin too', () => {
  const uses = 'acme/template/.github/workflows/check.yml';
  expect(CheckWorkflows.findWorkflowErrors(file, workflow({ uses: `${uses}@main` }))).toEqual([
    expect.stringContaining('job `build` uses'),
  ]);
  expect(CheckWorkflows.findWorkflowErrors(file, workflow({ uses: `${uses}@${sha}` }))).toEqual([]);
});
