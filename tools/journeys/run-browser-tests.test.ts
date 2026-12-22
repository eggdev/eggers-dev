import { expect, test } from 'bun:test';
import path from 'node:path';

import * as RunBrowserTests from '@tools/journeys/run-browser-tests';

const repo = path.resolve(import.meta.dir, '../..');

test('discoverBrowserTests finds browser tests under packages/', () => {
  const found = RunBrowserTests.discoverBrowserTests(repo);
  expect(found.length).toBeGreaterThan(0);
  expect(found.every((file) => file.endsWith('.browser.test.ts'))).toBe(true);
});

test('runBrowserTests skips cleanly with --if-browser and fails strictly without it when Chromium is missing', () => {
  const logs: string[] = [];
  const skipCode = RunBrowserTests.runBrowserTests(repo, {
    ifBrowser: true,
    discover: () => ['packages/journeys/testing/journey.browser.test.ts'],
    findChromium: () => null,
    log: (line) => logs.push(line),
  });
  expect(skipCode).toBe(0);
  expect(logs[0]).toContain('skipping browser unit tests');

  logs.length = 0;
  const failCode = RunBrowserTests.runBrowserTests(repo, {
    ifBrowser: false,
    discover: () => ['packages/journeys/testing/journey.browser.test.ts'],
    findChromium: () => null,
    log: (line) => logs.push(line),
  });
  expect(failCode).toBe(1);
  expect(logs[0]).toContain('tools/ci-runner/chromium.sh');
});

test('runBrowserTests executes discovered browser tests with the 60s test budget', () => {
  let captured: string[] = [];
  const code = RunBrowserTests.runBrowserTests(repo, {
    ifBrowser: true,
    discover: () => ['packages/a.browser.test.ts', 'packages/b.browser.test.ts'],
    findChromium: () => '/usr/bin/chromium',
    exec: (cmd) => {
      captured = cmd;
      return 0;
    },
  });
  expect(code).toBe(0);
  expect(captured.slice(1)).toEqual([
    'tools/test-budget.ts',
    '60',
    '--',
    process.execPath,
    'test',
    './packages/a.browser.test.ts',
    './packages/b.browser.test.ts',
  ]);
});
