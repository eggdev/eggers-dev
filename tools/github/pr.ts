import path from 'node:path';
import { parseArgs } from 'node:util';

import { failures, renderFailures } from '@tools/github/failures';
import { defaultBranch, duration, must, prWithHead, realClock } from '@tools/github/github';
import type { Clock } from '@tools/github/github';
import { merge } from '@tools/github/merge';
import type { Run } from '@tools/github/run';
import { prStatus, renderStatus, waitForChecks } from '@tools/github/status';
import type { PrStatus } from '@tools/github/status';
import { conventionalProblem } from '@tools/hooks/commit-msg';
import { bumpOf, changesetDir, changesetText, packageName } from '@tools/release/changeset';

/**
 * A thin layer over `gh` for pull requests: open one with a conventional
 * title, read its status, wait for its checks, read why a check failed, and
 * merge it. See .agents/skills/deliver/references/pull-requests.md.
 */
export const usage = [
  'Usage: bun run pr open --title TEXT --body-file FILE [--force]',
  '       bun run pr status <number> [--json]',
  '       bun run pr wait <number> [--timeout 30m] [--json]',
  '       bun run pr failures <number>',
  '       bun run pr merge <number> [--timeout 30m]',
].join('\n');

const root = path.resolve(import.meta.dir, '../..');

type OpenOptions = { title?: string; 'body-file'?: string; force?: boolean };

/** Writes a file at a path inside the repository. Tests pass a fake. */
export type Write = (file: string, text: string) => Promise<void>;

async function writeInRepo(file: string, text: string) {
  await Bun.write(path.join(root, file), text);
}

/**
 * Sets the body of a PR through the REST API. `gh pr edit` fails on a
 * repository that still has Projects (classic).
 */
async function setBody(run: Run, pr: string, file: string) {
  await must(run, [
    'gh',
    'api',
    '--method',
    'PATCH',
    `repos/{owner}/{repo}/pulls/${pr}`,
    '--field',
    `body=@${file}`,
    '--silent',
  ]);
}

/**
 * Adds a changeset when the branch has none: its bump comes from the
 * conventional title, and its summary is the title. Then commits it.
 */
async function ensureChangeset(
  run: Run,
  write: Write,
  base: string,
  branch: string,
  title: string,
) {
  const added = await must(run, [
    'git',
    'diff',
    '--name-only',
    '--diff-filter=A',
    `origin/${base}...HEAD`,
    '--',
    changesetDir,
  ]);
  if (
    added.split('\n').some((file) => file.endsWith('.md') && path.basename(file) !== 'README.md')
  ) {
    return;
  }
  const file = `${changesetDir}/${branch.replaceAll(/[^\w-]+/gu, '-')}.md`;
  const bump = bumpOf(title);
  await write(file, changesetText(await packageName(root), bump, title));
  await must(run, ['git', 'add', file]);
  await must(run, [
    'git',
    'commit',
    '--quiet',
    '--message',
    `chore(changeset): add a ${bump} changeset for this PR`,
    // Only the changeset. Anything else that is staged stays staged.
    '--',
    file,
  ]);
}

/**
 * Pushes the branch, then opens its PR against the default branch, or sets
 * the body of the PR that is already open. The push runs the pre-push hook.
 */
async function open(run: Run, options: OpenOptions, write: Write) {
  const { title, 'body-file': bodyFile } = options;
  if (!title || !bodyFile) {
    throw new Error(`open needs --title and --body-file.\n${usage}`);
  }
  const problem = conventionalProblem(title);
  if (problem) {
    throw new Error(`The PR title must be a conventional commit. ${problem}`);
  }
  const trunk = await defaultBranch(run);
  const branch = await must(run, ['git', 'branch', '--show-current']);
  if (!branch || branch === trunk) {
    throw new Error(
      `Switch to the branch for this PR. The current branch is ${branch || 'detached'}.`,
    );
  }
  await ensureChangeset(run, write, trunk, branch, title);
  // After a rebase the branch needs a forced push. The lease refuses it when someone else pushed.
  const push = [
    'git',
    'push',
    '--set-upstream',
    ...(options.force ? ['--force-with-lease'] : []),
    'origin',
    'HEAD',
  ];
  const pushed = await run(push, { inherit: true });
  if (!pushed.ok) {
    throw new Error(
      options.force
        ? 'The push failed. Read the git output above.'
        : 'The push failed. Read the git output above. When a check failed, fix it. After a rebase of your own branch, run open again with --force.',
    );
  }
  const existing = await prWithHead(run, branch);
  if (existing) {
    await setBody(run, String(existing.number), bodyFile);
    console.log(existing.url);
    return 0;
  }
  const create = ['gh', 'pr', 'create', '--base', trunk, '--head', branch, '--title', title];
  await must(run, [...create, '--body-file', bodyFile]);
  const opened = await prWithHead(run, branch);
  if (!opened) {
    throw new Error(`GitHub has no open PR for ${branch} after the create.`);
  }
  console.log(opened.url);
  return 0;
}

/** Runs `bun run pr <command>`. Returns the exit code. */
export async function runPr(
  args: Array<string>,
  run: Run,
  write: Write = writeInRepo,
  clock: Clock = realClock,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      title: { type: 'string' },
      'body-file': { type: 'string' },
      force: { type: 'boolean' },
      json: { type: 'boolean' },
      timeout: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  const timeout = (fallback: string) => duration(values.timeout ?? fallback);
  const print = (status: PrStatus) =>
    console.log(values.json ? JSON.stringify(status) : renderStatus(status));
  /** Each command, with the count of arguments it takes. */
  const commands: Record<string, [number, (rest: Array<string>) => Promise<number>]> = {
    open: [0, () => open(run, values, write)],
    status: [
      1,
      async ([number]) => {
        print(await prStatus(run, number));
        return 0;
      },
    ],
    wait: [
      1,
      async ([number]) => {
        const [branch, sha] = await Promise.all([
          run(['git', 'branch', '--show-current']),
          run(['git', 'rev-parse', 'HEAD']),
        ]);
        const local =
          branch.out.trim() && sha.out.trim()
            ? { branch: branch.out.trim(), sha: sha.out.trim() }
            : undefined;
        const options = { timeout: timeout('30m'), interval: 20_000, local };
        const { status, code } = await waitForChecks(run, number, clock, options);
        print(status);
        if (code === 2) {
          console.log('Timed out with checks still pending.');
        }
        return code;
      },
    ],
    failures: [
      1,
      async ([number]) => {
        const status = await prStatus(run, number);
        console.log(renderFailures(await failures(run, status.checks)));
        return 0;
      },
    ],
    merge: [
      1,
      ([number]) => merge(run, number, clock, { timeout: timeout('30m'), interval: 15_000 }),
    ],
  };
  const [command = '', ...rest] = positionals;
  const entry = Object.hasOwn(commands, command) ? commands[command] : undefined;
  if (!entry || entry[0] !== rest.length) {
    throw new Error(usage);
  }
  return await entry[1](rest);
}

const spawn: Run = async (command, options) => {
  const proc = Bun.spawn(command, {
    cwd: root,
    stdout: options?.inherit ? 'inherit' : 'pipe',
    stderr: options?.inherit ? 'inherit' : 'pipe',
  });
  const [out, err, code] = await Promise.all([
    options?.inherit ? '' : new Response(proc.stdout).text(),
    options?.inherit ? '' : new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { ok: code === 0, out, err };
};

if (import.meta.main) {
  try {
    process.exit(await runPr(process.argv.slice(2), spawn));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
