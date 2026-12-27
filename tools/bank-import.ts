import { parseArgs } from 'node:util';

import * as Import from '@repo/bank/contract/import';
import * as ImportReport from '@repo/bank/contract/import-report';
import type { ImportRoleSummary, ReportItem } from '@repo/bank/contract/import-report';
import * as RoleKind from '@repo/bank/contract/role-kind';
import { Schema } from 'effect';

/*
 * The machine import: sends each bank-import block of a file to the studio,
 * which imports it as the import screen does with its default ticks, and
 * prints what went in and what stayed out. See
 * docs/contributing/architecture/owner-imports-work.md#the-machine-import.
 *
 *   bun tools/bank-import.ts mined.md --dry-run      shows what each block would add
 *   bun tools/bank-import.ts mined.md --role <id>    imports onto that role
 *   bun tools/bank-import.ts --list-roles            lists the roles of the bank
 *
 * It authenticates with a Cloudflare Access service token from
 * `BANK_IMPORT_CLIENT_ID` and `BANK_IMPORT_CLIENT_SECRET`, which it never prints.
 */

/**
 * The blocks of a file: the whole text when it parses as JSON, else the body
 * of each ```bank-import fence, in order, else the whole text, so the studio
 * says why it is not a block.
 */
export function blocksOf(text: string): ReadonlyArray<string> {
  try {
    JSON.parse(text);
    return [text.trim()];
  } catch {
    const fences = Import.fencesOf(text).filter((fence) => fence.language === 'bank-import');
    return fences.length > 0 ? fences.map((fence) => fence.body.trim()) : [text.trim()];
  }
}

/** What the studio answers, as far as the report reads it. */
const itemFields = {
  kind: Schema.Literals(ImportReport.reportItemKinds),
  label: Schema.String,
  project: Schema.optionalKey(Schema.String),
  id: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.String),
};
const bodySchema = Schema.Struct({
  reason: Schema.optionalKey(Schema.String),
  problem: Schema.optionalKey(Schema.String),
  dryRun: Schema.optionalKey(Schema.Boolean),
  roles: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: Schema.String,
        kind: Schema.Literals(RoleKind.roleKinds),
        employer: Schema.String,
        title: Schema.String,
        start: Schema.String,
        end: Schema.String,
      }),
    ),
  ),
  home: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ id: Schema.String, employer: Schema.String })),
  ),
  ignored: Schema.optionalKey(Schema.Array(Schema.String)),
  items: Schema.optionalKey(
    Schema.Array(
      Schema.Union([
        Schema.Struct({ ...itemFields, added: Schema.Boolean }),
        Schema.Struct({ ...itemFields, wouldAdd: Schema.Boolean }),
      ]),
    ),
  ),
});

export type ImportAnswer = { readonly status: number; readonly body: typeof bodySchema.Type };

type Env = Readonly<Record<string, string | undefined>>;

/** Sends one block to the studio with the service token. */
async function sendBlock(
  request: {
    readonly text: string;
    readonly roleId?: string;
    readonly dryRun: boolean;
  },
  url: string,
  env: Env,
  send: typeof fetch = fetch,
): Promise<ImportAnswer> {
  const id = env['BANK_IMPORT_CLIENT_ID'] ?? '';
  const secret = env['BANK_IMPORT_CLIENT_SECRET'] ?? '';
  if (id === '' || secret === '') {
    throw new Error(
      'BANK_IMPORT_CLIENT_ID and BANK_IMPORT_CLIENT_SECRET are not set. Run the import through op-env-run, with the bank-import service token.',
    );
  }
  const target = new URL('/studio/bank-import', url);
  if (target.protocol !== 'https:' && target.hostname !== 'localhost') {
    throw new Error(`The token goes only to https:// or localhost, not ${target.origin}.`);
  }
  const response = await send(target, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'CF-Access-Client-Id': id,
      'CF-Access-Client-Secret': secret,
    },
    body: JSON.stringify(request),
    redirect: 'manual',
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    if (!response.ok) {
      return { status: response.status, body: { reason: text.slice(0, 200) } };
    }
  }
  if (
    !Schema.is(bodySchema)(body) ||
    (response.ok && !body.problem && !body.items && !body.roles)
  ) {
    throw new Error('Invalid bank import response from the studio.');
  }
  return { status: response.status, body };
}

/** The roles of the bank as a table, newest first. */
export function rolesTable(roles: ReadonlyArray<ImportRoleSummary>): string {
  if (roles.length === 0) {
    return 'The bank has no role yet.';
  }
  const rows = [
    ['ID', 'Kind', 'Employer', 'Title', 'Months'],
    ...roles.map((role) => [
      role.id,
      role.kind,
      role.employer,
      role.title,
      `${role.start || '?'} to ${role.end || 'now'}`,
    ]),
  ];
  const widths = rows[0]?.map((_, column) =>
    Math.max(...rows.map((row) => (row[column] ?? '').length)),
  );
  return rows
    .map((row) =>
      row
        .map((cell, column) => cell.padEnd(widths?.[column] ?? 0))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

/** Whether an item went in, or would. */
const isAdded = (item: ReportItem) => ('added' in item ? item.added : item.wouldAdd);

/** The report of one block's answer, and whether it went through. */
function reportOf(
  answer: ImportAnswer,
  heading: string,
): { readonly text: string; readonly ok: boolean } {
  const { body } = answer;
  if (answer.status !== 200) {
    return {
      text: `${heading}: the studio answered ${String(answer.status)}. ${body.reason ?? ''}`.trim(),
      ok: false,
    };
  }
  if (body.problem !== undefined) {
    return { text: `${heading}: not read. ${body.problem}`, ok: false };
  }
  const items = body.items ?? [];
  const added = items.filter(isAdded).length;
  const verb = body.dryRun ? 'would add' : 'added';
  const lines = [
    `${heading}: ${verb} ${String(added)}, ${String(items.length - added)} left out.`,
    ...(body.home ? [`  Into your role at ${body.home.employer} (${body.home.id}).`] : []),
    ...(body.ignored ?? []).map((sentence) => `  ${sentence}`),
    ...items.map((item) => {
      const indent = item.project === undefined ? '' : '  ';
      const label = item.label.trim() || '(empty)';
      const line = `  ${isAdded(item) ? '+' : '-'} ${indent}${item.kind} ${label}`;
      return isAdded(item) ? line : `${line}\n      ${item.reason ?? ''}`;
    }),
  ];
  return { text: lines.join('\n'), ok: true };
}

/** Sends each block in turn and prints its report. True when every block went through. */
export async function importFile(
  text: string,
  options: {
    readonly url: string;
    readonly roleId?: string;
    readonly dryRun: boolean;
  },
  env: Env,
  print: (line: string) => void,
  send: typeof fetch = fetch,
): Promise<boolean> {
  const blocks = blocksOf(text);
  let ok = true;
  for (const [index, block] of blocks.entries()) {
    const answer = await sendBlock(
      {
        text: block,
        dryRun: options.dryRun,
        ...(options.roleId === undefined ? {} : { roleId: options.roleId }),
      },
      options.url,
      env,
      send,
    );
    const report = reportOf(answer, `Block ${String(index + 1)} of ${String(blocks.length)}`);
    print(report.text);
    if (answer.status === 404 && answer.body.roles) {
      print(rolesTable(answer.body.roles));
    }
    ok &&= report.ok;
  }
  return ok;
}

/** Lists the roles: a dry run of an empty block, which the studio answers with every role. */
export async function listRoles(
  url: string,
  env: Env,
  send: typeof fetch = fetch,
): Promise<{ readonly text: string; readonly ok: boolean }> {
  const answer = await sendBlock({ text: '', dryRun: true }, url, env, send);
  if (answer.status !== 200 || !answer.body.roles) {
    return reportOf(answer, 'Roles');
  }
  return { text: rolesTable(answer.body.roles), ok: true };
}

const print = (line: string) => process.stdout.write(`${line}\n`);

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: {
      role: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      'list-roles': { type: 'boolean', default: false },
      url: { type: 'string', default: 'https://eggers.dev' },
    },
  });
  if (values['list-roles']) {
    const listed = await listRoles(values.url, process.env);
    print(listed.text);
    process.exit(listed.ok ? 0 : 1);
  }
  const [file] = positionals;
  if (file === undefined) {
    process.stderr.write(
      'Usage: bun tools/bank-import.ts <file> [--role <id>] [--dry-run] [--url https://eggers.dev]\n       bun tools/bank-import.ts --list-roles\n',
    );
    process.exit(2);
  }
  const ok = await importFile(
    await Bun.file(file).text(),
    {
      url: values.url,
      dryRun: values['dry-run'],
      ...(values.role === undefined ? {} : { roleId: values.role }),
    },
    process.env,
    print,
  );
  process.exit(ok ? 0 : 1);
}
