import path from 'node:path';

import ts from 'typescript';
import { parse } from 'yaml';

/**
 * Ensures every destructive cloud CLI invocation (`neon branches delete`,
 * `neon functions delete`, `wrangler delete`, `wrangler r2 bucket delete`,
 * `wrangler d1 delete`, `wrangler kv namespace delete`) in `tools/` and
 * `.github/workflows/` sits beside a name guard in the same function or step.
 */
const deleteCommands: ReadonlyArray<ReadonlyArray<string>> = [
  ['neon', 'branches', 'delete'],
  ['neon', 'functions', 'delete'],
  ['wrangler', 'r2', 'bucket', 'delete'],
  ['wrangler', 'kv', 'namespace', 'delete'],
  ['wrangler', 'd1', 'delete'],
  ['wrangler', 'delete'],
];

const shellDeletePattern =
  /\b(?:neon\s+(?:branches|functions)\s+delete|wrangler\s+(?:r2\s+bucket|kv\s+namespace|d1)?\s*delete)\b/gu;
const shellGuardPattern = /\bcase\s+|=~|\[\[[^\]]*==|\bgrep\s+-[a-zA-Z]*E/u;
const guardName =
  /^(?:guard\w*|dryRunBranch|previewSlug|isPreviewOf|isDefault|checked\w*|assert\w*)$/u;
const guardMethod = /^(?:startsWith|test|match)$/u;

const skipPath = /(?:^|\/)(?:node_modules|out-tsc|dist)\//u;
const testFile = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;

function matchesDeleteArray(elements: ReadonlyArray<string>): string | null {
  for (const cmd of deleteCommands) {
    if (cmd.every((part, index) => elements[index] === part)) {
      return cmd.join(' ');
    }
  }
  return null;
}

function checkWorkflow(file: string, content: string): string[] {
  const problems: string[] = [];
  const workflow = parse(content) as {
    jobs?: Record<string, { steps?: { name?: string; run?: string }[] }>;
  } | null;
  for (const [jobName, job] of Object.entries(workflow?.jobs ?? {})) {
    for (const [index, step] of (job?.steps ?? []).entries()) {
      const run = step?.run;
      if (typeof run !== 'string') {
        continue;
      }
      for (const match of run.matchAll(shellDeletePattern)) {
        const before = run.slice(0, match.index);
        if (!shellGuardPattern.test(before)) {
          problems.push(
            `${file}: job \`${jobName}\` step ${index + 1} runs \`${match[0]}\` without a name guard earlier in the step (case, =~, ==, or grep -E).`,
          );
        }
      }
    }
  }
  return problems;
}

function checkShell(file: string, content: string): string[] {
  const problems: string[] = [];
  for (const match of content.matchAll(shellDeletePattern)) {
    const before = content.slice(0, match.index);
    if (!shellGuardPattern.test(before)) {
      const line = before.split('\n').length;
      problems.push(
        `${file}:${line}: runs \`${match[0]}\` without a name guard earlier in the script (case, =~, ==, or grep -E).`,
      );
    }
  }
  return problems;
}

function containsGuard(part: ts.Node): boolean {
  if (ts.isFunctionLike(part) || ts.isBlock(part)) {
    return false;
  }
  if (ts.isCallExpression(part)) {
    const callee = part.expression;
    if (ts.isIdentifier(callee) && guardName.test(callee.text)) {
      return true;
    }
    if (
      ts.isPropertyAccessExpression(callee) &&
      (guardName.test(callee.name.text) || guardMethod.test(callee.name.text))
    ) {
      return true;
    }
  }
  return ts.forEachChild(part, containsGuard) ?? false;
}

function hasGuard(node: ts.Node): boolean {
  // Inspect preceding statements in this scope, never a sibling function or block.
  for (let current = node; current.parent; current = current.parent) {
    const { parent } = current;
    if (
      ts.isIfStatement(parent) &&
      parent.thenStatement === current &&
      containsGuard(parent.expression)
    ) {
      return true;
    }
    if (ts.isBlock(parent) || ts.isSourceFile(parent)) {
      for (const statement of parent.statements) {
        if (statement === current) {
          break;
        }
        if (containsGuard(statement)) {
          return true;
        }
      }
    }
    if (ts.isFunctionLike(parent)) {
      break;
    }
  }
  return false;
}

function checkTypeScript(file: string, content: string): string[] {
  const problems: string[] = [];
  const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true);
  const visit = (node: ts.Node) => {
    if (ts.isArrayLiteralExpression(node)) {
      const strings = node.elements
        .slice(0, 4)
        .map((el) => (ts.isStringLiteralLike(el) ? el.text : ''));
      const matched = matchesDeleteArray(strings);
      if (matched && !hasGuard(node)) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        problems.push(
          `${file}:${line}: runs \`${matched}\` without a name guard in the enclosing function.`,
        );
      }
    } else if (ts.isStringLiteralLike(node) && shellDeletePattern.test(node.text)) {
      shellDeletePattern.lastIndex = 0;
      if (!hasGuard(node)) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        problems.push(
          `${file}:${line}: invokes a cloud delete command without a name guard in the enclosing function.`,
        );
      }
    }
    shellDeletePattern.lastIndex = 0;
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return problems;
}

export function findUnguardedDeletes(file: string, content: string): string[] {
  if (/\.ya?ml$/u.test(file)) {
    return checkWorkflow(file, content);
  }
  if (file.endsWith('.sh')) {
    return checkShell(file, content);
  }
  return checkTypeScript(file, content);
}

export async function checkDestructiveAutomation(root: string): Promise<string[]> {
  const problems: string[] = [];
  for (const pattern of ['tools/**/*.{ts,mjs,sh}', '.github/workflows/*.{yml,yaml}']) {
    for await (const file of new Bun.Glob(pattern).scan({ cwd: root })) {
      if (
        skipPath.test(file) ||
        testFile.test(file) ||
        file === 'tools/check-destructive-automation.ts'
      ) {
        continue;
      }
      const content = await Bun.file(path.join(root, file)).text();
      if (!/neon|wrangler/u.test(content)) {
        continue;
      }
      problems.push(...findUnguardedDeletes(file, content));
    }
  }
  return problems.toSorted();
}

if (import.meta.main) {
  const problems = await checkDestructiveAutomation(process.cwd());
  if (problems.length > 0) {
    console.error(['Destructive automation check failed.', '', ...problems].join('\n'));
    process.exit(1);
  }
  console.log('Every cloud delete command in tools/ and workflows has a name guard.');
}
