import { expect, test } from 'bun:test';

const source = await Bun.file(new URL('../.github/workflows/sast.yml', import.meta.url)).text();
const { jobs } = Bun.YAML.parse(source) as {
  jobs: {
    codeql: { strategy: { matrix: { language: Array<string> } } };
    sast: { needs: Array<string>; steps: Array<{ run: string }> };
  };
};

test('the required gate covers every CodeQL language and the fallback scanner', () => {
  expect(jobs.codeql.strategy.matrix.language.toSorted()).toEqual([
    'actions',
    'javascript-typescript',
    'python',
  ]);
  expect(jobs.sast.needs.toSorted()).toEqual(['codeql', 'prepare']);
  const decide = (prepare: string, enabled: string, codeql: string) =>
    Bun.spawnSync(['bash', '-eu', '-c', jobs.sast.steps[0].run], {
      env: { PATH: process.env.PATH, PREPARE: prepare, EXPECT_CODEQL: enabled, CODEQL: codeql },
    }).exitCode;
  expect(decide('success', 'true', 'success')).toBe(0);
  expect(decide('success', 'false', 'skipped')).toBe(0);
  for (const result of ['failure', 'cancelled', 'skipped', '']) {
    expect(decide('success', 'true', result)).not.toBe(0);
    expect(decide(result, 'false', 'skipped')).not.toBe(0);
  }
  expect(decide('success', '', 'skipped')).not.toBe(0);
  expect(decide('success', 'false', 'failure')).not.toBe(0);
});
