import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { stringify } from 'yaml';

const root = path.resolve(import.meta.dir, '../..');

type OxlintDiagnostic = {
  readonly code: string;
  readonly filename: string;
  readonly message: string;
  readonly labels: ReadonlyArray<{ readonly span: { readonly line: number } }>;
};

/**
 * Writes `files` into a temporary directory, runs `oxlint --format json`
 * asynchronously, and returns diagnostics with normalized relative filenames.
 */
export async function runOxlint(
  files: Record<string, string>,
  options: {
    readonly config?: string;
    readonly targets?: ReadonlyArray<string>;
    readonly cwd?: boolean;
    readonly env?: Record<string, string | undefined>;
    readonly prepare?: (directory: string) => Promise<void> | void;
  } = {},
): Promise<OxlintDiagnostic[]> {
  const directory = await mkdtemp(path.join(tmpdir(), 'lint-rule-'));
  try {
    await Promise.all(
      Object.entries(files).map(async ([name, source]) => {
        const filePath = path.join(directory, name);
        await mkdir(path.dirname(filePath), { recursive: true });
        await writeFile(filePath, source);
      }),
    );
    await options.prepare?.(directory);
    const configArg = options.config ?? path.resolve(root, 'oxlint.config.ts');
    const targets = options.targets ?? ['.'];
    const targetArgs = options.cwd ? targets : targets.map((t) => path.resolve(directory, t));
    const proc = Bun.spawn(
      [
        path.resolve(root, 'node_modules/.bin/oxlint'),
        '-c',
        configArg,
        '--format',
        'json',
        ...targetArgs,
      ],
      {
        ...(options.cwd ? { cwd: directory } : {}),
        env: options.env ? { ...process.env, ...options.env } : process.env,
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );
    const [stdout] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    const result: { diagnostics: OxlintDiagnostic[] } = JSON.parse(stdout);
    return result.diagnostics.map((item) => ({
      ...item,
      filename: path.relative(directory, path.resolve(directory, item.filename)),
    }));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/**
 * Writes the files into a new directory, lints it, and lists `path rule` for
 * each diagnostic from `plugins`. A `repo-imports` rule shows its name alone;
 * any other shows as `plugin/rule`.
 */
export async function lint(
  files: Record<string, string>,
  plugins: ReadonlyArray<string> = ['repo-imports'],
): Promise<string[]> {
  const diagnostics = await runOxlint(files);
  return diagnostics
    .filter((item) => plugins.some((plugin) => item.code.startsWith(`${plugin}(`)))
    .map((item) => {
      const [, plugin, rule] = /^(.+)\((.+)\)$/u.exec(item.code) ?? [];
      const name = plugin === 'repo-imports' ? rule : `${plugin}/${rule}`;
      return `${item.filename} ${name}`;
    })
    .toSorted();
}

/** A package primitive whose code root is `packages/<id>/`. */
const primitive = (id: string, vendors: { vendor: string; imports: string }[] = []) => ({
  id,
  group: 'platform',
  name: id,
  kind: 'package',
  summary: `The ${id} package.`,
  code: [`packages/${id}/`],
  docs: [],
  vendors,
});

/** A filled primitives registry, as kickoff writes it for a project. */
export const fixtureRegistry = {
  version: 1,
  groups: [{ id: 'platform', name: 'Platform' }],
  primitives: [
    primitive('sync', [{ vendor: 'Automerge', imports: '^@automerge/' }]),
    primitive('identity', [
      {
        vendor: 'Better Auth',
        imports: '^(?:@better-auth/|better-auth(?:/|$)|better-call(?:/|$))',
      },
    ]),
    primitive('billing', [{ vendor: 'Stripe', imports: '^stripe(?:/|$)' }]),
    primitive('document-extraction', [{ vendor: 'unpdf', imports: '^unpdf(?:/|$)' }]),
    primitive('storage'),
    primitive('design-system'),
  ],
  languages: [
    {
      imports: '^drizzle-orm(?:/|$)',
      where: '`repo/` and `@repo/storage`',
      primitives: ['storage'],
      packagePaths: ['repo/'],
    },
    {
      imports: '^one(?:/|$)',
      where: '`apps/app/app/**` and the config files in `apps/app/`',
      files: ['/apps/app/app/', '/apps/app/[^/]+\\.config\\.[cm]?[jt]s$'],
    },
    {
      imports: '^react(?:-native)?(?:/|$)',
      where: '`ui/`, features, `@repo/design-system` and `apps/app`',
      primitives: ['design-system'],
      packagePaths: ['ui/'],
      files: ['/apps/app/', '/features/'],
    },
  ],
  invariants: [],
};
export const fixtureRegistryYaml = stringify(fixtureRegistry);

/** A server app's package.json. Only a server app imports server code. */
export const serverApp = JSON.stringify({ nx: { tags: ['platform:server'] } });
