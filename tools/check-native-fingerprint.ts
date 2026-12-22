import * as CheckBase from '@tools/check-base';

/**
 * Ensures `apps/<app>/native-fingerprint.json` changes only alongside a real
 * native input change (native folders, app config, plugins, patches, or
 * root/app manifests and lockfile). See docs/contributing/setup/native.md#native-builds.
 */
const fingerprintFile = /^apps\/([^/]+)\/native-fingerprint\.json$/u;

function isNativeInput(file: string, app: string): boolean {
  if (
    file === 'package.json' ||
    file === 'bun.lock' ||
    file.startsWith('patches/') ||
    /^packages\/[^/]+\/(?:ios|android)\//u.test(file)
  ) {
    return true;
  }
  const prefix = `apps/${app}/`;
  if (!file.startsWith(prefix)) {
    return false;
  }
  const rest = file.slice(prefix.length);
  return (
    rest.startsWith('ios/') ||
    rest.startsWith('android/') ||
    rest.startsWith('modules/') ||
    rest === 'app.json' ||
    rest === 'eas.json' ||
    rest === 'package.json' ||
    /^app\.config\.[^/]+$/u.test(rest) ||
    /^fingerprint\.config\.[^/]+$/u.test(rest)
  );
}

export function checkNativeFingerprintForDiff(files: ReadonlyArray<string>): string[] {
  const problems: string[] = [];
  for (const file of files) {
    const match = fingerprintFile.exec(file);
    if (!match) {
      continue;
    }
    const app = match[1];
    if (!app) {
      continue;
    }
    if (!files.some((candidate) => candidate !== file && isNativeInput(candidate, app))) {
      problems.push(
        `${file}: changed with no native code, config, dependency, or patch change in this diff. Revert ${file} unless a native input changed. See docs/contributing/setup/native.md#native-builds.`,
      );
    }
  }
  return problems;
}

export function checkNativeFingerprint(root: string, base: string | null): string[] {
  if (!base) {
    return [];
  }
  const diff = Bun.spawnSync(['git', '-C', root, 'diff', '--name-only', '--no-renames', base]);
  if (diff.exitCode !== 0) {
    throw new Error(`git diff against ${base} failed: ${diff.stderr.toString().trim()}`);
  }
  const untracked = Bun.spawnSync([
    'git',
    '-C',
    root,
    'ls-files',
    '--others',
    '--exclude-standard',
  ]);
  const files = [
    ...new Set([
      ...diff.stdout.toString().split('\n').filter(Boolean),
      ...(untracked.exitCode === 0 ? untracked.stdout.toString().split('\n').filter(Boolean) : []),
    ]),
  ];
  return checkNativeFingerprintForDiff(files);
}

if (import.meta.main) {
  const root = process.cwd();
  const base = CheckBase.findBase(root, process.env['CHECK_BASE']);
  const problems = checkNativeFingerprint(root, base);
  if (problems.length > 0) {
    console.error(['Native fingerprint check failed.', '', ...problems].join('\n'));
    process.exit(1);
  }
  console.log('No native fingerprint changed without a native input change.');
}
