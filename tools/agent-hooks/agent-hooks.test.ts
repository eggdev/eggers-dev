import { expect, test } from 'bun:test';
import path from 'node:path';

import { afterEdit } from '@tools/agent-hooks/after-edit';
import { endOfTurn } from '@tools/agent-hooks/end-of-turn';
import * as GuardGuardrails from '@tools/agent-hooks/guard-guardrails';
import * as InjectDesignContext from '@tools/agent-hooks/inject-design-context';
import * as Payload from '@tools/agent-hooks/payload';
import type { Run } from '@tools/agent-hooks/payload';
import { inRepo } from '@tools/testing/in-repo';
import { Option } from 'effect';

const repo = path.resolve(import.meta.dir, '../..');
const list = JSON.stringify({ patterns: ['oxlint.config.ts', 'tools/lint/**'] });

/** The hook-specific part of a hook's JSON answer. */
const decision = (stdout = '') => JSON.parse(stdout).hookSpecificOutput;

/** A runner that records each command and answers from `answers`, in order. */
function fakeRunner(answers: { exitCode: number; output: string }[]) {
  const commands: string[] = [];
  const runner: Run = (command) => {
    commands.push(
      [
        path.basename(Option.getOrThrow(Option.fromUndefinedOr(command[0]))),
        ...command.slice(1),
      ].join(' '),
    );
    return answers.shift() ?? { exitCode: 0, output: '' };
  };
  return { commands, runner };
}

test('edited files come from Claude Code file paths and Codex patches, inside the repository only', () => {
  expect(
    Payload.editedFiles(
      { tool_name: 'Write', tool_input: { file_path: '/repo/tools/a.ts' } },
      '/repo',
    ),
  ).toEqual(['tools/a.ts']);
  const patch = [
    '*** Begin Patch',
    '*** Add File: tools/new.ts',
    '*** Update File: oxlint.config.ts',
    '*** Move to: tools/moved.ts',
    '*** Delete File: tools/old.ts',
    '*** End Patch',
  ].join('\n');
  expect(
    Payload.editedFiles(
      { tool_name: 'apply_patch', tool_input: { command: patch }, cwd: '/repo' },
      '/repo',
    ),
  ).toEqual(['tools/new.ts', 'oxlint.config.ts', 'tools/moved.ts', 'tools/old.ts']);
  expect(
    Payload.editedFiles(
      { tool_name: 'Edit', tool_input: { file_path: '/elsewhere/x.ts' } },
      '/repo',
    ),
  ).toEqual([]);
});

test('a guardrail edit asks in Claude Code and is refused in Codex, only after kickoff', async () => {
  const payload = { tool_name: 'Edit', tool_input: { file_path: 'tools/lint/class-policy.mjs' } };
  const during = await inRepo({ [GuardGuardrails.guardrailList]: list, 'KICKOFF.md': '' }, (root) =>
    GuardGuardrails.guardGuardrails({ ...payload, cwd: root }, { agent: 'claude', root }),
  );
  expect(during).toEqual({ exitCode: 0 });
  const after = await inRepo({ [GuardGuardrails.guardrailList]: list }, (root) => ({
    claude: GuardGuardrails.guardGuardrails({ ...payload, cwd: root }, { agent: 'claude', root }),
    codex: GuardGuardrails.guardGuardrails({ ...payload, cwd: root }, { agent: 'codex', root }),
    other: GuardGuardrails.guardGuardrails(
      { tool_name: 'Edit', tool_input: { file_path: 'tools/check-x.ts' }, cwd: root },
      { agent: 'claude', root },
    ),
  }));
  expect(decision(after.claude.stdout).permissionDecision).toBe('ask');
  expect(decision(after.codex.stdout).permissionDecision).toBe('deny');
  expect(decision(after.codex.stdout).permissionDecisionReason).toContain('wait for their answer');
  expect(after.other).toEqual({ exitCode: 0 });
});

test('after an edit, a lint problem goes back to the agent with exit 2, and a clean file is silent', () => {
  const failing = fakeRunner([
    { exitCode: 0, output: '' },
    { exitCode: 1, output: 'tools/a.ts:1:1: error no-var' },
  ]);
  const outcome = afterEdit(
    { tool_name: 'Write', tool_input: { file_path: path.join(repo, 'package.json') } },
    repo,
    failing.runner,
  );
  expect(outcome.exitCode).toBe(2);
  expect(outcome.stderr).toContain('tools/a.ts:1:1: error no-var');
  expect(failing.commands).toEqual([
    'oxfmt --no-error-on-unmatched-pattern package.json',
    'bun tools/agent-hooks/check-files.ts package.json',
    'gitleaks dir --redact --no-banner --config .gitleaks.toml package.json',
  ]);
  const lintFailing = fakeRunner([
    { exitCode: 0, output: '' },
    { exitCode: 1, output: 'tools/a.ts:1:1: error no-var' },
  ]);
  const linted = afterEdit(
    { tool_name: 'Write', tool_input: { file_path: path.join(repo, 'oxlint.config.ts') } },
    repo,
    lintFailing.runner,
  );
  expect(lintFailing.commands).toEqual([
    'oxfmt --no-error-on-unmatched-pattern oxlint.config.ts',
    'oxlint oxlint.config.ts',
    'bun tools/agent-hooks/check-files.ts oxlint.config.ts',
    'gitleaks dir --redact --no-banner --config .gitleaks.toml oxlint.config.ts',
  ]);
  expect(linted.exitCode).toBe(2);
  expect(linted.stderr).toContain('tools/a.ts:1:1: error no-var');
  const clean = fakeRunner([]);
  expect(
    afterEdit(
      { tool_name: 'Edit', tool_input: { file_path: path.join(repo, 'oxlint.config.ts') } },
      repo,
      clean.runner,
    ),
  ).toEqual({ exitCode: 0 });
});

test('after an edit to a design file, the design-system validator runs before the lint', async () => {
  const outcome = await inRepo(
    {
      '.clutch/design-system.json': JSON.stringify({ packageRoots: ['packages/kit'] }),
      'packages/kit/ui/button.meta.ts': 'export const buttonMeta = {};',
      'features/notes/web/screen.ts': 'export const view = 1;',
      'docs/design/buttons.md': '# Buttons',
    },
    (root) => {
      const failing = fakeRunner([
        { exitCode: 0, output: '' },
        {
          exitCode: 2,
          output: 'packages/kit/ui/button.meta.ts: The meta has no `component` name.',
        },
      ]);
      const edit = (file: string) => ({
        tool_name: 'Edit',
        tool_input: { file_path: path.join(root, file) },
      });
      const meta = afterEdit(edit('packages/kit/ui/button.meta.ts'), root, failing.runner);
      const quiet = fakeRunner([]);
      afterEdit(edit('features/notes/web/screen.ts'), root, quiet.runner);
      afterEdit(edit('docs/design/buttons.md'), root, quiet.runner);
      return { meta, commands: failing.commands, quiet: quiet.commands };
    },
  );
  expect(outcome.commands).toEqual([
    'oxfmt --no-error-on-unmatched-pattern packages/kit/ui/button.meta.ts',
    'bun tools/check-design-system.ts --hook packages/kit/ui/button.meta.ts',
    'oxlint packages/kit/ui/button.meta.ts',
    'bun tools/agent-hooks/check-files.ts packages/kit/ui/button.meta.ts',
    'gitleaks dir --redact --no-banner --config .gitleaks.toml packages/kit/ui/button.meta.ts',
  ]);
  expect(outcome.meta.exitCode).toBe(2);
  expect(outcome.meta.stderr).toContain('The meta has no `component` name.');
  expect(outcome.quiet).toEqual([
    'oxfmt --no-error-on-unmatched-pattern features/notes/web/screen.ts',
    'oxlint features/notes/web/screen.ts',
    'bun tools/agent-hooks/check-files.ts features/notes/web/screen.ts',
    'gitleaks dir --redact --no-banner --config .gitleaks.toml features/notes/web/screen.ts',
    'oxfmt --no-error-on-unmatched-pattern docs/design/buttons.md',
    'bun tools/check-design-system.ts --hook docs/design/buttons.md',
    'bun tools/agent-hooks/check-files.ts docs/design/buttons.md',
    'gitleaks dir --redact --no-banner --config .gitleaks.toml docs/design/buttons.md',
  ]);
});

test('the end of a turn runs the checks once, and never loops', () => {
  const continued = fakeRunner([]);
  expect(endOfTurn({ stop_hook_active: true }, repo, continued.runner)).toEqual({ exitCode: 0 });
  expect(continued.commands).toEqual([]);
  const clean = fakeRunner([{ exitCode: 0, output: '' }]);
  expect(endOfTurn({}, repo, clean.runner)).toEqual({ exitCode: 0 });
  expect(clean.commands).toEqual(['git status --porcelain']);
  const failing = fakeRunner([
    { exitCode: 0, output: ' M tools/a.ts\n' },
    { exitCode: 0, output: 'abc123\n' },
    { exitCode: 0, output: '' },
    { exitCode: 1, output: 'check-terms failed' },
  ]);
  const outcome = endOfTurn({}, repo, failing.runner);
  expect(failing.commands).toEqual([
    'git status --porcelain',
    'git merge-base HEAD origin/HEAD',
    'nx affected -t typecheck lint --base=abc123 --outputStyle=static',
    'nx run-many -t checks-fast --outputStyle=static',
  ]);
  expect(outcome.exitCode).toBe(2);
  expect(outcome.stderr).toContain('check-terms failed');
});

/** Runs a real entry script in `cwd` with the payload on stdin. */
function hook(name: string, agent: string, payload: object, cwd = repo) {
  const result = Bun.spawnSync(['bun', path.join(repo, '.agents/hooks', `${name}.ts`), agent], {
    cwd,
    stdin: new TextEncoder().encode(JSON.stringify(payload)),
  });
  return { exitCode: result.exitCode, stdout: result.stdout.toString() };
}

test('the entry scripts read stdin and answer each tool in its own format', async () => {
  for (const agent of ['claude', 'codex']) {
    expect(hook('end-of-turn', agent, { hook_event_name: 'Stop', stop_hook_active: true })).toEqual(
      { exitCode: 0, stdout: '' },
    );
  }
  const answers = await inRepo({ [GuardGuardrails.guardrailList]: list }, (root) =>
    ['claude', 'codex'].map((agent) =>
      hook(
        'guard-guardrails',
        agent,
        { tool_name: 'Edit', tool_input: { file_path: path.join(root, 'oxlint.config.ts') } },
        root,
      ),
    ),
  );
  expect(
    answers.map((answer) => JSON.parse(answer.stdout).hookSpecificOutput.permissionDecision),
  ).toEqual(['ask', 'deny']);
  expect(answers.map((answer) => answer.exitCode)).toEqual([0, 0]);
});

test('the dev-server entry script denies a direct start for both tools', () => {
  const answers = ['claude', 'codex'].map((agent) =>
    hook('guard-dev-servers', agent, {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'cd apps/web && bunx vite' },
    }),
  );
  expect(
    answers.map((answer) => JSON.parse(answer.stdout).hookSpecificOutput.permissionDecision),
  ).toEqual(['deny', 'deny']);
  expect(
    hook('guard-dev-servers', 'claude', {
      tool_name: 'Bash',
      tool_input: { command: 'mise exec -- bun run dev' },
    }),
  ).toEqual({ exitCode: 0, stdout: '' });
});

test('after an edit to a design-context file, check-design-context runs', async () => {
  const files = [
    'docs/design/genome.md',
    'docs/design/archetypes.md',
    'docs/design/taste/001-context.md',
    'docs/design/specimens/sheet.yaml',
    'packages/design-system/ui/motion.ts',
    'packages/jobs/contract/presentation.ts',
  ];
  await inRepo(Object.fromEntries(files.map((file) => [file, 'x'])), (root) => {
    for (const file of files) {
      const failing = fakeRunner([
        { exitCode: 0, output: '' },
        { exitCode: 1, output: `${file}: design context problem` },
      ]);
      const outcome = afterEdit(
        { tool_name: 'Edit', tool_input: { file_path: path.join(root, file) } },
        root,
        failing.runner,
      );
      expect(failing.commands).toContain('bun tools/check-design-context.ts');
      expect(outcome.exitCode).toBe(2);
      expect(outcome.stderr).toContain('design context problem');
    }
  });
});

test('injectDesignContext infers surface and platform, and skips missing CLI', async () => {
  expect(InjectDesignContext.uiEditTarget(['tools/check-terms.ts'])).toBeNull();
  expect(InjectDesignContext.uiEditTarget(['features/studio/web/jobs.test.ts'])).toBeNull();
  expect(InjectDesignContext.uiEditTarget(['features/studio/web/jobs.ts'])).toEqual({
    surface: 'studio',
    platform: 'web',
  });
  expect(InjectDesignContext.uiEditTarget(['apps/web/src/app.ts'])).toEqual({
    surface: 'shell',
    platform: 'web',
  });
  expect(InjectDesignContext.uiEditTarget(['packages/design-system/ui/sheet.ts'])).toEqual({
    surface: 'design-system',
    platform: 'all',
  });

  await inRepo(
    {
      'docs/design/genome.md': '## Visual thesis\n',
      'features/studio/web/jobs.ts': '',
    },
    (root) => {
      const cacheDir = path.join(root, '.cache-hooks');
      const runner = fakeRunner([{ exitCode: 0, output: '# Design context\n\nCrisp.' }]);
      expect(
        InjectDesignContext.injectDesignContext(
          {
            tool_name: 'Edit',
            session_id: 'session-no-cli',
            tool_input: { file_path: path.join(root, 'features/studio/web/jobs.ts') },
          },
          { agent: 'claude', root },
          { runner: runner.runner, cacheDir },
        ),
      ).toEqual({ exitCode: 0 });
      expect(runner.commands).toEqual([]);
    },
  );
});

test('a successful design context runs once per session and target', async () => {
  await inRepo({ 'docs/design/genome.md': '# Design', 'apps/cli/src/main.ts': '' }, (root) => {
    const runner = fakeRunner([
      { exitCode: 0, output: 'Crisp.' },
      { exitCode: 0, output: 'Next.' },
    ]);
    const edit = (session: string) =>
      InjectDesignContext.injectDesignContext(
        {
          tool_name: 'Edit',
          session_id: session,
          tool_input: { file_path: path.join(root, 'features/studio/web/jobs.ts') },
        },
        { agent: 'claude', root },
        { runner: runner.runner, cacheDir: path.join(root, '.cache-hooks') },
      );
    expect(edit('first').stdout).toContain('Crisp.');
    expect(edit('first')).toEqual({ exitCode: 0 });
    expect(edit('second').stdout).toContain('Next.');
    const command =
      'bun apps/cli/src/main.ts design context --surface studio --platform web --task edit';
    expect(runner.commands).toEqual([command, command]);
  });
});
