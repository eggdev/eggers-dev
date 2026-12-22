import { afterEach, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as RepoEvidence from '@tools/repo-evidence';
import * as RepoEvidencePatterns from '@tools/repo-evidence-patterns';
import * as RepoEvidenceReuse from '@tools/repo-evidence-reuse';
import * as RepoEvidenceShipped from '@tools/repo-evidence-shipped';

/*
 * Offline codebase scanning, path-aware secret exclusions, safe report output,
 * module reuse resolution, and telemetry/offline hygiene checks.
 */

const temps: string[] = [];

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

test('isSecretPath blocks credential directories, key files, and secret envs', () => {
  expect(RepoEvidencePatterns.isSecretPath('.env')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('apps/api/.env.local')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('.ENV.PRODUCTION')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('.docker/config.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('.aws/cli/cache/example.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('.ssh/id_ed25519')).toBe(true);
  expect(
    RepoEvidencePatterns.isSecretPath('.config/gcloud/application_default_credentials.json'),
  ).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('certs/server.pem')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('private.key')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('.npmrc')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('credentials.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('app-secret.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('secret.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('my_credentials_prod.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('secret.prod.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('app-secret-\nprod.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('service-account-\nprod.json')).toBe(true);
  expect(RepoEvidencePatterns.isSecretPath('id_rsa.\nbackup')).toBe(true);

  expect(RepoEvidencePatterns.isSecretPath('.env.example')).toBe(false);
  expect(RepoEvidencePatterns.isSecretPath('apps/api/.env.sample')).toBe(false);
  expect(RepoEvidencePatterns.isSecretPath('.env.template')).toBe(false);
  expect(RepoEvidencePatterns.isSecretPath('package.json')).toBe(false);
  expect(RepoEvidencePatterns.isSecretPath('secretariat.json')).toBe(false);
  expect(RepoEvidencePatterns.isSecretPath('src/auth/login.ts')).toBe(false);
});

test('collectRepoEvidence skips secret directories, secret files, skipped dirs, and symlinks', () => {
  const root = makeTempDir();
  mkdirSync(path.join(root, 'src'), { recursive: true });
  mkdirSync(path.join(root, 'node_modules/pkg'), { recursive: true });
  mkdirSync(path.join(root, '.github/workflows'), { recursive: true });
  mkdirSync(path.join(root, '.docker'), { recursive: true });
  mkdirSync(path.join(root, '.aws/cli/cache'), { recursive: true });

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
  // Secret files and directories containing matching tokens must never be read.
  writeFileSync(path.join(root, '.env'), 'OPENAI_API_KEY=sk-secret-value\nREDIS_URL=redis://pw\n');
  writeFileSync(path.join(root, '.docker/config.json'), '{"auths":{"docker":"secret-token"}}\n');
  writeFileSync(
    path.join(root, '.aws/cli/cache/example.json'),
    '{"OpenAI":"secret","retry":"aws-secret-token"}\n',
  );
  writeFileSync(path.join(root, 'node_modules/pkg/index.ts'), 'const openai = "ignored";\n');
  symlinkSync(path.join(root, 'src/server.ts'), path.join(root, 'src/link.ts'));

  const index = RepoEvidence.collectRepoEvidence(root);
  expect(index.languages['TypeScript']).toBe(1);
  expect(index.languages['SQL']).toBe(1);
  expect(index.importantFiles).toEqual(['.github/workflows/ci.yml', 'package.json']);
  expect(index.evidenceHints['api']?.some((m) => m.file === 'src/server.ts')).toBe(true);
  expect(index.evidenceHints['reliability']?.some((m) => m.file === 'src/server.ts')).toBe(true);
  expect(index.evidenceHints['data']?.some((m) => m.file === 'src/schema.sql')).toBe(true);
  expect(index.evidenceHints['ai_llm']).toBeUndefined();
  expect(index.evidenceHints['cache']).toBeUndefined();
  expect(
    Object.values(index.evidenceHints)
      .flat()
      .every(
        (match) =>
          !RepoEvidencePatterns.isSecretPath(match.file) &&
          !match.file.startsWith('node_modules/') &&
          match.file !== 'src/link.ts',
      ),
  ).toBe(true);
});

test('ticketKeysOf ignores cross-repo owner/repo#N references', () => {
  expect(RepoEvidenceShipped.ticketKeysOf('Fix #12 and PROJ-42')).toEqual(['PROJ-42', '#12']);
  expect(RepoEvidenceShipped.ticketKeysOf('See other/repo#1 and org/service#99')).toEqual([]);
  expect(RepoEvidenceShipped.ticketKeysOf('Revert #10')).toEqual(['#10']);
});

test('addedLinesFromPatch ignores secret files and short/comment lines', () => {
  const patch = [
    '+++ b/.env',
    '+OPENAI_API_KEY=sk-never-read-this-line',
    '+++ b/src/cache.ts',
    '+// short comment',
    '+export const ttlSeconds = 300;',
    '+{',
    '+export function readCacheKey(key: string): string {',
    '+++ /dev/null',
    '+should be ignored',
  ].join('\n');
  const lines = RepoEvidenceShipped.addedLinesFromPatch(patch);
  expect(lines.get('.env')).toBeUndefined();
  expect(lines.get('src/cache.ts')).toEqual([
    'export const ttlSeconds = 300;',
    'export function readCacheKey(key: string): string {',
  ]);
  expect(lines.size).toBe(1);
});

test('countModuleReuse resolves relative, index, JSONC tsconfig aliases, and Python imports without bare guesses', () => {
  const root = makeTempDir();
  // Valid JSONC tsconfig with comments, trailing commas, wildcard alias, and exact alias.
  writeFileSync(
    path.join(root, 'tsconfig.json'),
    [
      '{',
      '  // comment',
      '  "compilerOptions": {',
      '    "baseUrl": ".",',
      '    "paths": {',
      '      "@shared/*": ["src/shared/*",],',
      '      "utils": ["src/utils.ts",],',
      '    },',
      '  },',
      '}',
    ].join('\n'),
  );
  const contents = new Map<string, string>([
    ['src/shared/index.ts', 'export const retry = () => true;\n'],
    ['src/utils.ts', 'export const u = 1;\n'],
    ['lib/utils.ts', 'export const u = 2;\n'],
    ['src/jobs/a.ts', 'import { retry } from "../shared";\nimport x from "utilsExtra";\n'],
    ['src/jobs/b.ts', 'import { retry } from "../shared/index";\nimport u from "utils";\n'],
    ['src/jobs/c.ts', 'import { retry } from "@shared/index";\n'],
    ['pkg/core/helper.py', 'def run():\n    return 1\n'],
    ['pkg/core/worker.py', 'from .helper import run\n'],
    ['pkg/app/main.py', 'from ..core import helper\n'],
  ]);
  const reuse = RepoEvidenceReuse.countModuleReuse(
    ['src/shared/index.ts', 'src/utils.ts', 'lib/utils.ts', 'pkg/core/helper.py'],
    contents,
    root,
  );
  // Exact alias "utils" matches ONLY "utils" (not "utilsExtra") and never credits lib/utils.ts.
  expect(reuse).toEqual([
    { file: 'src/shared/index.ts', importers: 3 },
    { file: 'pkg/core/helper.py', importers: 2 },
    { file: 'src/utils.ts', importers: 1 },
  ]);
});

test('countModuleReuse preserves quoted comma and bracket in a JSONC alias target', () => {
  const root = makeTempDir();
  writeFileSync(
    path.join(root, 'tsconfig.json'),
    '{"compilerOptions": {"paths": {"@tool": ["dir,]/tool.ts",],},},}',
  );
  const contents = new Map([['app.ts', 'import { tool } from "@tool";\n']]);
  expect(RepoEvidenceReuse.countModuleReuse(['dir,]/tool.ts'], contents, root)).toEqual([
    { file: 'dir,]/tool.ts', importers: 1 },
  ]);
  expect(RepoEvidenceReuse.countModuleReuse(['dir,]/tool.ts'], contents, root, [])).toEqual([]);
});

test('countModuleReuse ignores symlinked tsconfig.json', () => {
  const root = makeTempDir();
  const outside = makeTempDir();
  writeFileSync(
    path.join(outside, 'secret-tsconfig.json'),
    JSON.stringify({ compilerOptions: { paths: { '@leak/*': ['src/*'] } } }),
  );
  symlinkSync(path.join(outside, 'secret-tsconfig.json'), path.join(root, 'tsconfig.json'));
  const contents = new Map<string, string>([
    ['src/core.ts', 'export const x = 1;\n'],
    ['src/app.ts', 'import { x } from "@leak/core";\n'],
  ]);
  expect(RepoEvidenceReuse.countModuleReuse(['src/core.ts'], contents, root)).toEqual([]);
});

test('writeReportSafely creates mode 0600 files and refuses symlinks, overwrites, and .git writes', () => {
  const root = makeTempDir();
  const report = path.join(root, 'output/nested/out.json');
  RepoEvidence.writeReportSafely(report, '{"ok":true}\n');
  expect(readFileSync(report, 'utf-8')).toBe('{"ok":true}\n');
  expect(statSync(report).mode & 0o777).toBe(0o600);

  // Refuses overwriting existing file.
  expect(() => RepoEvidence.writeReportSafely(report, '{"ok":false}\n')).toThrow(/already exists/u);

  // Refuses following symlink.
  const target = path.join(root, 'real.txt');
  writeFileSync(target, 'keep');
  const link = path.join(root, 'link.json');
  symlinkSync(target, link);
  expect(() => RepoEvidence.writeReportSafely(link, '{"overwrite":true}\n')).toThrow(/symlink/u);
  expect(readFileSync(target, 'utf-8')).toBe('keep');

  // Refuses writing inside .git directly or via a symlinked parent directory.
  expect(() => RepoEvidence.writeReportSafely(path.join(root, '.git/report.json'), '{}')).toThrow(
    /\.git/u,
  );
  const gitDir = path.join(root, '.git');
  mkdirSync(gitDir, { recursive: true });
  const parentLink = path.join(root, 'sneaky-parent');
  symlinkSync(gitDir, parentLink);
  expect(() => RepoEvidence.writeReportSafely(path.join(parentLink, 'report.json'), '{}')).toThrow(
    /\.git/u,
  );
  expect(() =>
    RepoEvidence.writeReportSafely(path.join(parentLink, 'nested/deeper/report.json'), '{}'),
  ).toThrow('Refusing to write output inside a .git directory.');
  expect(existsSync(path.join(gitDir, 'nested'))).toBe(false);
});

test('repo-evidence scanner and resume skills stay telemetry-free and offline', () => {
  const repoRoot = path.resolve(import.meta.dir, '..');
  for (const rel of [
    'tools/repo-evidence.ts',
    'tools/repo-evidence-git.ts',
    'tools/repo-evidence-shipped.ts',
    'tools/repo-evidence-reuse.ts',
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
  expect(resumxSkill).not.toContain('https://example.com/logo.svg');

  for (const skill of ['repo-resume-miner', 'resume-evidence']) {
    const doc = readFileSync(path.join(repoRoot, '.agents/skills', skill, 'SKILL.md'), 'utf-8');
    expect(doc).toMatch(/zero telemetry/iu);
    expect(doc).toContain('tools/repo-evidence.ts');
  }
});
