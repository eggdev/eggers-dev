import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as AgentHooksPayload from '@tools/agent-hooks/payload';
import type { Outcome, Payload, Run } from '@tools/agent-hooks/payload';
import { Schema } from 'effect';

const lintable = /\.[cm]?[jt]sx?$/u;
const styles = /\.css$/u;
const formattable = /\.(?:[cm]?[jt]sx?|jsonc?|md|ya?ml|css)$/u;
const workflowFile = /^\.github\/workflows\/.+\.ya?ml$/u;
const presentationFile = /^packages\/[^/]+\/contract\/presentation\.ts$/u;

/** Whether an edited file feeds `tools/design-tokens.ts`. */
const isTokenSource = (file: string) =>
  file === 'packages/design-system/ui/theme.css' ||
  (file.startsWith('packages/design-system/ui/styles/') &&
    file.endsWith('.ts') &&
    !file.endsWith('.test.ts'));

/** Files validated by `tools/check-design-context.ts` on edit. */
function designContextFiles(files: ReadonlyArray<string>): string[] {
  return files.filter(
    (file) =>
      file === 'docs/design/genome.md' ||
      file === 'docs/design/archetypes.md' ||
      file.startsWith('docs/design/taste/') ||
      file.startsWith('docs/design/specimens/') ||
      file === 'packages/design-system/ui/motion.ts' ||
      presentationFile.test(file),
  );
}

/**
 * The edited files that the design-system validator reads: metadata, the
 * design docs, and the packages that hold the system, as the index that
 * tools/check-design-system.ts writes names them.
 */
function designFiles(files: ReadonlyArray<string>, root: string) {
  const index = path.join(root, '.clutch/design-system.json');
  const parsed: unknown = existsSync(index) ? JSON.parse(readFileSync(index, 'utf-8')) : {};
  const { packageRoots = [] } = Schema.decodeUnknownSync(
    Schema.Struct({
      packageRoots: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
  )(parsed);
  return files.filter(
    (file) =>
      file.endsWith('.meta.ts') ||
      file === 'DESIGN.md' ||
      file.startsWith('docs/design/') ||
      packageRoots.some((dir) => file.startsWith(`${dir}/`)),
  );
}

function runStep(runner: Run, command: string[], root: string, problems: string[]) {
  const result = runner(command, root);
  if (result.exitCode !== 0) {
    problems.push(result.output);
  }
}

/**
 * After an edit, check the edited files only, so the agent sees a problem
 * before its next edit: the design-system validator for a design file (it
 * also refreshes the index the design lint reads), then the lint. Silent on
 * success. On a problem, exit 2: Claude Code and Codex both show stderr to the
 * agent after the tool ran.
 */
export function afterEdit(
  payload: Payload,
  root: string,
  runner: Run = AgentHooksPayload.run,
): Outcome {
  const files = AgentHooksPayload.editedFiles(payload, root).filter(
    (file) => !file.split('/').includes('node_modules') && existsSync(path.join(root, file)),
  );
  if (files.length === 0) {
    return { exitCode: 0 };
  }
  const problems: string[] = [];
  const toFormat = files.filter((file) => formattable.test(file));
  if (toFormat.length) {
    const result = runner(
      [path.join(root, 'node_modules/.bin/oxfmt'), '--no-error-on-unmatched-pattern', ...toFormat],
      root,
    );
    // Defer JS/TS syntax errors to oxlint so the agent gets one diagnostic.
    if (result.exitCode !== 0 && toFormat.every((file) => !lintable.test(file))) {
      problems.push(result.output);
    }
  }
  if (files.some(isTokenSource)) {
    runStep(runner, ['bun', 'tools/design-tokens.ts', '--check'], root, problems);
  }
  const design = designFiles(files, root);
  if (design.length) {
    runStep(runner, ['bun', 'tools/check-design-system.ts', '--hook', ...design], root, problems);
  }
  if (designContextFiles(files).length) {
    runStep(runner, ['bun', 'tools/check-design-context.ts'], root, problems);
  }
  const code = files.filter((file) => lintable.test(file));
  if (code.length) {
    runStep(runner, [path.join(root, 'node_modules/.bin/oxlint'), ...code], root, problems);
  }
  const css = files.filter((file) => styles.test(file));
  if (css.length) {
    runStep(runner, [path.join(root, 'node_modules/.bin/stylelint'), ...css], root, problems);
  }
  runStep(runner, ['bun', 'tools/agent-hooks/check-files.ts', ...files], root, problems);
  const workflows = files.filter((file) => workflowFile.test(file));
  if (workflows.length) {
    runStep(runner, ['actionlint', ...workflows], root, problems);
  }
  for (const file of files) {
    runStep(
      runner,
      ['gitleaks', 'dir', '--redact', '--no-banner', '--config', '.gitleaks.toml', file],
      root,
      problems,
    );
  }
  if (!problems.length) {
    return { exitCode: 0 };
  }
  return {
    exitCode: 2,
    stderr: [
      'Lint found problems in the file you edited. Fix them before your next edit.',
      'Each message names the fix and the page that owns the rule.',
      '',
      AgentHooksPayload.tail(problems.join('\n'), 60),
      '',
    ].join('\n'),
  };
}
