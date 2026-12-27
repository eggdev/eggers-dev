import { existsSync } from 'node:fs';

import { chromium } from '@playwright/test';

/**
 * Discovers and runs `*.browser.test.ts` suites under `packages/` with the
 * shared 60-second test budget.
 * - `--browser-state` prints `present` or `missing` for Nx cache keying.
 * - `--if-browser` skips cleanly when Chromium is absent (e.g., hosted CI
 *   `validate` runners). Without it, missing Chromium fails loudly.
 */
export function discoverBrowserTests(root: string): string[] {
  const result = Bun.spawnSync([
    'git',
    '-C',
    root,
    'ls-files',
    '--',
    'packages/*.browser.test.ts',
    'packages/**/*.browser.test.ts',
  ]);
  if (result.exitCode !== 0) {
    throw new Error(`git ls-files failed: ${result.stderr.toString().trim()}`);
  }
  return result.stdout
    .toString()
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .toSorted();
}

export function resolveChromiumPath(): string | null {
  try {
    const executable = chromium.executablePath();
    return executable && existsSync(executable) ? executable : null;
  } catch {
    // Let the caller report the missing browser prerequisite.
    return null;
  }
}

export function runBrowserTests(
  root: string,
  options: {
    ifBrowser: boolean;
    discover?: (dir: string) => string[];
    findChromium?: () => string | null;
    exec?: (command: string[], cwd: string) => number;
    log?: (line: string) => void;
  },
): number {
  const log = options.log ?? console.log;
  const files = (options.discover ?? discoverBrowserTests)(root);
  if (files.length === 0) {
    log('test-browser: no browser test files found.');
    return 0;
  }
  const browser = (options.findChromium ?? resolveChromiumPath)();
  if (!browser) {
    if (options.ifBrowser) {
      log('test-browser: Chromium is not installed here; skipping browser unit tests.');
      return 0;
    }
    log('test-browser: Chromium is not installed. Run tools/ci-runner/chromium.sh first.');
    return 1;
  }
  const command = [
    process.execPath,
    'tools/test-budget.ts',
    '60',
    '--',
    process.execPath,
    'test',
    ...files.map((file) => `./${file}`),
  ];
  const exec =
    options.exec ??
    ((cmd, cwd) => Bun.spawnSync(cmd, { cwd, stdout: 'inherit', stderr: 'inherit' }).exitCode);
  return exec(command, root);
}

if (import.meta.main) {
  const args = new Set(process.argv.slice(2));
  if (args.has('--browser-state')) {
    console.log(resolveChromiumPath() ? 'present' : 'missing');
    process.exit(0);
  }
  process.exit(runBrowserTests(process.cwd(), { ifBrowser: args.has('--if-browser') }));
}
