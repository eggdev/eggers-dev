import { afterEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { collectRepoEvidence } from '@tools/repo-evidence';
import { addedLinesFromPatch, countModuleReuse } from '@tools/repo-evidence-git';
import { isSecretFile } from '@tools/repo-evidence-patterns';

/*
 * Offline codebase evidence indexing, secret-file exclusion, module reuse
 * counting, and squash/rebase-safe local git shipped verification.
 */

const temps: Array<string> = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'repo-evidence-'));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function git(cwd: string, args: ReadonlyArray<string>, extraEnv?: Record<string, string>): void {
  const result = Bun.spawnSync(['git', ...args], {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Alex Dev',
      GIT_AUTHOR_EMAIL: 'alex@example.com',
      GIT_COMMITTER_NAME: 'Alex Dev',
      GIT_COMMITTER_EMAIL: 'alex@example.com',
      ...extraEnv,
    },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (result.exitCode !== 0) {
    const stderr = new TextDecoder().decode(result.stderr);
    throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
  }
}

test('secret files are excluded while env templates remain readable', () => {
  expect(isSecretFile('.env')).toBe(true);
  expect(isSecretFile('.env.local')).toBe(true);
  expect(isSecretFile('.env.production')).toBe(true);
  expect(isSecretFile('server.pem')).toBe(true);
  expect(isSecretFile('private.key')).toBe(true);
  expect(isSecretFile('.npmrc')).toBe(true);
  expect(isSecretFile('credentials.json')).toBe(true);

  expect(isSecretFile('.env.example')).toBe(false);
  expect(isSecretFile('.env.sample')).toBe(false);
  expect(isSecretFile('.env.template')).toBe(false);
  expect(isSecretFile('package.json')).toBe(false);
});

test('collectRepoEvidence indexes code signals and skips secrets, skipped dirs, and symlinks', () => {
  const root = makeTempDir();
  mkdirSync(path.join(root, 'src'), { recursive: true });
  mkdirSync(path.join(root, 'node_modules/pkg'), { recursive: true });
  mkdirSync(path.join(root, '.github/workflows'), { recursive: true });

  writeFileSync(path.join(root, 'package.json'), '{"name":"demo"}\n');
  writeFileSync(
    path.join(root, 'src/server.ts'),
    [
      'import { Hono } from "hono";',
      'const app = new Hono();',
      'app.get("/health", () => new Response("ok"));',
      'export const retryPolicy = { maxRetries: 3, backoffMs: 200 };',
    ].join('\n'),
  );
  writeFileSync(
    path.join(root, 'src/schema.sql'),
    'CREATE TABLE jobs (id TEXT PRIMARY KEY);\nCREATE INDEX jobs_id_idx ON jobs(id);\n',
  );
  writeFileSync(path.join(root, '.github/workflows/ci.yml'), 'name: CI\njobs:\n  test:\n');
  // Secret file that must never be indexed even when it contains matching tokens.
  writeFileSync(path.join(root, '.env'), 'OPENAI_API_KEY=sk-secret-value\nREDIS_URL=redis://pw\n');
  writeFileSync(path.join(root, '.env.local'), 'ANTHROPIC_API_KEY=secret\n');
  writeFileSync(path.join(root, 'node_modules/pkg/index.ts'), 'const openai = "ignored";\n');
  symlinkSync(path.join(root, 'src/server.ts'), path.join(root, 'src/link.ts'));

  const index = collectRepoEvidence(root);
  expect(index.languages.TypeScript).toBe(1);
  expect(index.languages.SQL).toBe(1);
  expect(index.importantFiles).toEqual(['.github/workflows/ci.yml', 'package.json']);
  expect(index.evidenceHints.api?.some((m) => m.file === 'src/server.ts')).toBe(true);
  expect(index.evidenceHints.reliability?.some((m) => m.file === 'src/server.ts')).toBe(true);
  expect(index.evidenceHints.data?.some((m) => m.file === 'src/schema.sql')).toBe(true);
  expect(index.evidenceHints.ai_llm).toBeUndefined();
  expect(index.evidenceHints.cache).toBeUndefined();
  expect(
    Object.values(index.evidenceHints)
      .flat()
      .every(
        (match) =>
          !match.file.startsWith('.env') &&
          !match.file.startsWith('node_modules/') &&
          match.file !== 'src/link.ts',
      ),
  ).toBe(true);
});

test('addedLinesFromPatch extracts substantive lines per file', () => {
  const patch = [
    '+++ b/src/cache.ts',
    '+// short comment',
    '+export const ttlSeconds = 300;',
    '+{',
    '+export function readCacheKey(key: string): string {',
    '+++ /dev/null',
    '+should be ignored',
  ].join('\n');
  const lines = addedLinesFromPatch(patch);
  expect(lines.get('src/cache.ts')).toEqual([
    'export const ttlSeconds = 300;',
    'export function readCacheKey(key: string): string {',
  ]);
  expect(lines.size).toBe(1);
});

test('countModuleReuse counts distinct importers of created modules', () => {
  const contents = new Map<string, string>([
    ['src/shared/retry.ts', 'export const retry = () => true;\n'],
    ['src/jobs/a.ts', 'import { retry } from "../shared/retry";\nretry();\n'],
    ['src/jobs/b.ts', 'import { retry } from "../shared/retry.ts";\nretry();\n'],
    ['src/shared/retry.test.ts', 'import { retry } from "./retry";\n'],
  ]);
  const reuse = countModuleReuse(['src/shared/retry.ts', 'src/shared/retry.test.ts'], contents);
  expect(reuse).toEqual([{ file: 'src/shared/retry.ts', importers: 3 }]);
});

test('collectRepoEvidence verifies shipped commits via subject, ticket key, and line survival', () => {
  const root = makeTempDir();
  git(root, ['init', '-b', 'main']);

  mkdirSync(path.join(root, 'src/shared'), { recursive: true });
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });

  // 1. Direct commit on main (shipped by subject).
  writeFileSync(
    path.join(root, 'src/shared/retry.ts'),
    'export function runWithRetry(attempts: number): boolean {\n  return attempts > 0;\n}\n',
  );
  writeFileSync(
    path.join(root, 'src/shared/retry.test.ts'),
    'import { runWithRetry } from "./retry";\nconsole.log(runWithRetry(2));\n',
  );
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Add shared retry helper'], {
    GIT_COMMITTER_DATE: '2025-03-10T12:00:00Z',
  });

  // 2. Branch commit later squashed onto main under a different title sharing ticket PROJ-42.
  git(root, ['checkout', '-b', 'feat-ticket']);
  writeFileSync(
    path.join(root, 'src/jobs/sync.ts'),
    'import { runWithRetry } from "../shared/retry";\nexport const runSync = () => runWithRetry(3);\n',
  );
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'PROJ-42 wip sync worker'], {
    GIT_COMMITTER_DATE: '2025-04-02T12:00:00Z',
  });

  // 3. Branch commit whose substantive lines are copied into main under an unrelated message.
  git(root, ['checkout', 'main']);
  git(root, ['checkout', '-b', 'feat-lines']);
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });
  writeFileSync(
    path.join(root, 'src/jobs/report.ts'),
    [
      'import { runWithRetry } from "../shared/retry";',
      'export function generateMonthlyReport(monthKey: string): string {',
      '  return runWithRetry(2) ? "report:" + monthKey : "failed";',
      '}',
    ].join('\n'),
  );
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Draft report builder'], {
    GIT_COMMITTER_DATE: '2025-05-15T12:00:00Z',
  });

  // 4. Abandoned branch commit that never landed on main.
  git(root, ['checkout', 'main']);
  git(root, ['checkout', '-b', 'abandoned']);
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });
  writeFileSync(
    path.join(root, 'src/jobs/unused.ts'),
    'export function abandonedExperimentalPipeline(): string {\n  return "never shipped";\n}\n',
  );
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Experimental unshipped pipeline'], {
    GIT_COMMITTER_DATE: '2025-06-01T12:00:00Z',
  });

  // Land #2 (by ticket key) and #3 (by line survival) onto main as squashed commits.
  git(root, ['checkout', 'main']);
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });
  writeFileSync(
    path.join(root, 'src/jobs/sync.ts'),
    'import { runWithRetry } from "../shared/retry";\nexport const runSync = () => runWithRetry(5);\n',
  );
  git(root, ['add', 'src/jobs/sync.ts']);
  git(root, ['commit', '-m', 'Ship background sync worker (PROJ-42)'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-04-05T12:00:00Z',
  });

  writeFileSync(
    path.join(root, 'src/jobs/report.ts'),
    [
      'import { runWithRetry } from "../shared/retry";',
      'export function generateMonthlyReport(monthKey: string): string {',
      '  return runWithRetry(2) ? "report:" + monthKey : "failed";',
      '}',
    ].join('\n'),
  );
  git(root, ['add', 'src/jobs/report.ts']);
  git(root, ['commit', '-m', 'Release reporting module'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-05-20T12:00:00Z',
  });

  const index = collectRepoEvidence(root, {
    git: { authors: ['alex@example.com'], branch: 'main' },
  });
  expect(index.git).not.toBeNull();
  expect(index.git?.targetRef).toBe('main');
  expect(index.git?.dateRange).toEqual({ start: '2025-03', end: '2025-06' });
  expect(index.git?.commitCount).toBe(4);
  expect(index.git?.verifiedShippedCount).toBe(3);
  expect(index.git?.unverifiedCount).toBe(1);

  const bySubject = new Map(index.git?.commits.map((c) => [c.subject, c]));
  expect(bySubject.get('Add shared retry helper')?.shippedBy).toBe('subject');
  expect(bySubject.get('PROJ-42 wip sync worker')?.shippedBy).toBe('ticket');
  expect(bySubject.get('Draft report builder')?.shippedBy).toBe('lines');
  expect(bySubject.get('Experimental unshipped pipeline')?.shipped).toBe(false);
  expect(bySubject.get('Experimental unshipped pipeline')?.shippedBy).toBe('none');

  expect(index.git?.createdFilesSurviving).toEqual([
    'src/shared/retry.test.ts',
    'src/shared/retry.ts',
  ]);
  expect(index.git?.createdTestsSurviving).toEqual(['src/shared/retry.test.ts']);
  expect(index.git?.moduleReuse).toEqual([{ file: 'src/shared/retry.ts', importers: 3 }]);
});

test('rejects flag-like git ref arguments', () => {
  const root = makeTempDir();
  git(root, ['init', '-b', 'main']);
  expect(() =>
    collectRepoEvidence(root, { git: { authors: ['alex@example.com'], branch: '--all' } }),
  ).toThrow(/branch must not start with '-'/u);
});

test('repo-evidence scanner and resume skills stay telemetry-free and offline', () => {
  const repoRoot = path.resolve(import.meta.dir, '..');
  for (const rel of [
    'tools/repo-evidence.ts',
    'tools/repo-evidence-git.ts',
    'tools/repo-evidence-patterns.ts',
  ]) {
    const source = readFileSync(path.join(repoRoot, rel), 'utf-8');
    expect(source).not.toMatch(
      /\bfetch\s*\(|node:https?|XMLHttpRequest|WebSocket|posthog|huggingface/iu,
    );
  }

  const resumxSkill = readFileSync(path.join(repoRoot, '.agents/skills/resumx/SKILL.md'), 'utf-8');
  const resumxGuide = readFileSync(
    path.join(repoRoot, '.agents/skills/resumx/resources/writing-resume.md'),
    'utf-8',
  );
  expect(resumxSkill).toContain('RESUMX_TELEMETRY=0 DO_NOT_TRACK=1');
  expect(resumxGuide).toContain('RESUMX_TELEMETRY=0 DO_NOT_TRACK=1');
  expect(resumxSkill).not.toContain('resumx.dev/#import');

  for (const skill of ['repo-resume-miner', 'resume-evidence']) {
    const doc = readFileSync(path.join(repoRoot, '.agents/skills', skill, 'SKILL.md'), 'utf-8');
    expect(doc).toMatch(/zero telemetry/iu);
    expect(doc).toContain('tools/repo-evidence.ts');
  }
});
