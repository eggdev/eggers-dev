import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as CheckBase from '@tools/check-base';

/**
 * Runs Semgrep Community Edition locally using the exact pinned image and
 * `--exclude-rule` list from `.github/workflows/sast.yml` so local scans
 * match CI without duplicating configuration.
 */
export const sastWorkflowFile = '.github/workflows/sast.yml';

const scannableExtension = /\.(?:[cm]?[jt]sx?|py|sh|ya?ml|jsonc?|toml|html)$/u;
const skippedSegment = /(?:^|\/)(?:node_modules|dist|out-tsc|\.git)\//u;
const skippedFile = /(?:^|\/)(?:bun\.lock|package-lock\.json|pnpm-lock\.yaml)$/u;

export type SastConfig = {
  image: string;
  excludeRules: string[];
};

export function parseSastWorkflow(yamlText: string): SastConfig {
  const image =
    /^\s*IMAGE:\s*(\S+)\s*$/mu.exec(yamlText)?.[1] ??
    /^\s*uses:\s*docker:\/\/(\S+)\s*$/mu.exec(yamlText)?.[1];
  if (!image) {
    throw new Error(`${sastWorkflowFile} does not define an IMAGE pin for Semgrep.`);
  }
  const excludeRules = [...yamlText.matchAll(/--exclude-rule\s+([A-Za-z0-9._-]+)/gu)].flatMap(
    (match) => (match[1] ? [match[1]] : []),
  );
  return { image, excludeRules: [...new Set(excludeRules)] };
}

export function sastTargetFiles(files: ReadonlyArray<string>): string[] {
  return [
    ...new Set(
      files.filter(
        (file) =>
          scannableExtension.test(file) && !skippedSegment.test(file) && !skippedFile.test(file),
      ),
    ),
  ].toSorted();
}

export function buildSemgrepArgs(
  root: string,
  config: SastConfig,
  files: ReadonlyArray<string> | 'all',
): string[] {
  const args = [
    'docker',
    'run',
    '--rm',
    '--volume',
    `${root}:/src:ro`,
    '--workdir',
    '/src',
    '--entrypoint',
    'semgrep',
    config.image,
    'scan',
    '--config',
    'p/default',
    '--error',
    '--metrics',
    'off',
    '--disable-version-check',
    ...config.excludeRules.flatMap((rule) => ['--exclude-rule', rule]),
  ];
  if (files === 'all') {
    return args;
  }
  return [...args, '--', ...files];
}

function changedFromGit(root: string): string[] {
  const base = CheckBase.findBase(root);
  if (base) {
    return CheckBase.changedFiles(root, base) ?? [];
  }
  const status = Bun.spawnSync(['git', '-C', root, 'status', '--porcelain']);
  if (status.exitCode !== 0) {
    return [];
  }
  return status.stdout
    .toString()
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3).split(' -> ').at(-1) ?? '');
}

function hasDocker(): boolean {
  if (!Bun.which('docker')) {
    return false;
  }
  return Bun.spawnSync(['docker', 'info'], { stdout: 'ignore', stderr: 'ignore' }).exitCode === 0;
}

function hasImage(image: string): boolean {
  return (
    Bun.spawnSync(['docker', 'image', 'inspect', image], {
      stdout: 'ignore',
      stderr: 'ignore',
    }).exitCode === 0
  );
}

if (import.meta.main) {
  const root = process.cwd();
  const args = process.argv.slice(2);
  const ifCached = args.includes('--if-cached');
  const scanAll = args.includes('--all');
  const explicit = args.filter((arg) => !arg.startsWith('--'));
  const config = parseSastWorkflow(readFileSync(path.join(root, sastWorkflowFile), 'utf-8'));

  let targets: string[] | 'all';
  if (scanAll) {
    targets = 'all';
  } else {
    const raw = explicit.length > 0 ? explicit : changedFromGit(root);
    targets = sastTargetFiles(raw).filter((file) => existsSync(path.join(root, file)));
    if (targets.length === 0) {
      console.log('sast: no changed files to scan.');
      process.exit(0);
    }
  }

  if (!hasDocker()) {
    if (ifCached) {
      console.log('sast: Docker is unavailable; skipping local pre-push Semgrep scan.');
      process.exit(0);
    }
    console.error('sast: Docker is required to run Semgrep locally.');
    process.exit(1);
  }
  if (ifCached && !hasImage(config.image)) {
    console.log(
      'sast: Semgrep image not cached locally; run `mise exec -- bun run sast --changed` once to pull it for local pre-push SAST.',
    );
    process.exit(0);
  }

  const command = buildSemgrepArgs(root, config, targets);
  const result = Bun.spawnSync(command, {
    cwd: root,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  process.exit(result.exitCode);
}
