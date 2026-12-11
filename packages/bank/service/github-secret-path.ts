/*
 * Worker-safe secret-path and generated-directory filters for GitHub tree reads.
 * Mirrors `tools/repo-evidence-patterns.ts` without `node:path` so the API
 * Worker never fetches or inspects credential files from a repository.
 */

const secretDirs = new Set([
  '.aws',
  '.azure',
  '.docker',
  '.gcp',
  '.gnupg',
  '.kube',
  '.secrets',
  '.ssh',
  '.terraform',
  'secrets',
]);

const skippedDirs = new Set([
  '.git',
  '.hg',
  '.svn',
  '.idea',
  '.vscode',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.next',
  '.nuxt',
  '.turbo',
  '.nx',
  '.cache',
  '.wrangler',
  'node_modules',
  'dist',
  'build',
  'out-tsc',
  'target',
  'out',
  'coverage',
  'vendor',
  '.venv',
  'venv',
  ...secretDirs,
]);

const secretFileNames = new Set([
  '.npmrc',
  '.netrc',
  '.pypirc',
  'credentials.json',
  'token.json',
  'kubeconfig',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
]);

const secretFilePatterns: ReadonlyArray<RegExp> = [
  /^\.(?:ht|pg)pass(?:wd)?$/u,
  /^id_(?:rsa|ed25519|ecdsa|dsa)(?:\..+)?$/su,
  /^service[-_]?account.*\.json$/su,
  /(?:credentials?|secrets?(?!ariat)).*\.json$/su,
];

const secretExts = new Set(['.pem', '.key', '.p12', '.pfx', '.jks', '.kdbx', '.gpg', '.asc']);

function extOf(baseName: string): string {
  const dot = baseName.lastIndexOf('.');
  return dot <= 0 ? '' : baseName.slice(dot);
}

/** True when a repository path may hold credentials and must never be fetched or quoted. */
export function isGithubSecretPath(relPath: string): boolean {
  const normalized = relPath.replaceAll('\\', '/').replace(/^\.\//u, '');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) {
    return false;
  }
  const lower = segments.map((segment) => segment.toLowerCase());
  const dirs = lower.slice(0, -1);
  if (dirs.some((segment) => secretDirs.has(segment))) {
    return true;
  }
  for (let index = 0; index < dirs.length - 1; index += 1) {
    if (dirs[index] === '.config' && dirs[index + 1] === 'gcloud') {
      return true;
    }
  }
  const baseName = lower.at(-1) ?? '';
  if (secretFileNames.has(baseName)) {
    return true;
  }
  if (secretFilePatterns.some((pattern) => pattern.test(baseName))) {
    return true;
  }
  if (secretExts.has(extOf(baseName))) {
    return true;
  }
  if (/^\.env(?:\.|$)/u.test(baseName) || baseName.endsWith('.env')) {
    return !/\.(?:example|sample|template)$/u.test(baseName);
  }
  return false;
}

/** True when a tree path sits inside vendor/build/secret directories and should be skipped. */
export function isSkippedTreePath(relPath: string): boolean {
  if (isGithubSecretPath(relPath)) {
    return true;
  }
  const segments = relPath.replaceAll('\\', '/').split('/').filter(Boolean);
  return segments.slice(0, -1).some((segment) => skippedDirs.has(segment.toLowerCase()));
}
