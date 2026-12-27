import { expect, test } from 'bun:test';

import * as BankImport from '@tools/bank-import';
import type { ImportAnswer } from '@tools/bank-import';

/*
 * The machine import's command line: the blocks of a file, the request of
 * each one with the service token, and the report. The studio is a fake.
 */

const env = {
  BANK_IMPORT_CLIENT_ID: 'id.access',
  BANK_IMPORT_CLIENT_SECRET: 'secret-value',
};

const one = '{ "version": 1, "source": "one", "projects": [{ "name": "A" }] }';
const two = '{ "version": 1, "source": "two", "projects": [{ "name": "B" }] }';

test('a file gives each bank-import fence in order, and a bare block whole', () => {
  const markdown = [
    '# Mined work',
    '',
    'The first repository:',
    '',
    '```bank-import',
    one,
    '```',
    '',
    'A note in json, which is not a block:',
    '',
    '```json',
    '{ "note": true }',
    '```',
    '',
    '```bank-import',
    two,
    '```',
    '',
  ].join('\n');
  expect(BankImport.blocksOf(markdown)).toEqual([one, two]);
  expect(BankImport.blocksOf(`\n${one}\n`)).toEqual([one]);
  // With no fence, the whole text goes, so the studio says why it is not a block.
  expect(BankImport.blocksOf('not a block')).toEqual(['not a block']);
});

/** A fake studio that answers each request with the next answer, and keeps each request. */
function fakeStudio(answers: ReadonlyArray<ImportAnswer>) {
  const requests: { url: string; headers: Headers; body: unknown }[] = [];
  const send = ((input: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    });
    const answer = answers[requests.length - 1] ?? { status: 500, body: {} };
    return Promise.resolve(Response.json(answer.body, { status: answer.status }));
  }) as typeof fetch;
  return { send, requests };
}

const roles = [
  {
    id: 'r1',
    kind: 'job',
    employer: 'Quillby',
    title: 'Engineer',
    start: '2019-04',
    end: '',
  },
] as const;

test('each block goes in turn with the service token, and the report says what stayed out and why', async () => {
  const studio = fakeStudio([
    {
      status: 200,
      body: {
        dryRun: false,
        roles,
        home: { id: 'r1', employer: 'Quillby' },
        ignored: [],
        items: [
          { kind: 'project', label: 'A', added: true, id: 'p1' },
          {
            kind: 'fact',
            label: 'Cut costs 30%.',
            project: 'A',
            added: false,
            reason: 'Already in your bank: “cut costs 30%” (Billing)',
          },
        ],
      },
    },
    {
      status: 200,
      body: { dryRun: false, roles, problem: 'This is not valid JSON.' },
    },
  ]);
  const lines: string[] = [];
  const ok = await BankImport.importFile(
    `\`\`\`bank-import\n${one}\n\`\`\`\n\n\`\`\`bank-import\n${two}\n\`\`\``,
    { url: 'https://studio.example', roleId: 'r1', dryRun: false },
    env,
    (line) => lines.push(line),
    studio.send,
  );
  expect(ok).toBe(false);
  expect(studio.requests.map((request) => request.body)).toEqual([
    { text: one, dryRun: false, roleId: 'r1' },
    { text: two, dryRun: false, roleId: 'r1' },
  ]);
  const [first] = studio.requests;
  expect(first?.url).toBe('https://studio.example/studio/bank-import');
  expect(first?.headers.get('CF-Access-Client-Id')).toBe('id.access');
  expect(first?.headers.get('CF-Access-Client-Secret')).toBe('secret-value');
  expect(lines).toEqual([
    [
      'Block 1 of 2: added 1, 1 left out.',
      '  Into your role at Quillby (r1).',
      '  + project A',
      '  -   fact Cut costs 30%.',
      '      Already in your bank: “cut costs 30%” (Billing)',
    ].join('\n'),
    'Block 2 of 2: not read. This is not valid JSON.',
  ]);
  expect(lines.join('\n')).not.toContain('secret-value');
});

test('an unknown role prints the roles, and --list-roles prints them from an empty dry run', async () => {
  const studio = fakeStudio([
    {
      status: 404,
      body: { reason: 'No role in the bank has the ID "r9".', roles },
    },
    {
      status: 200,
      body: {
        dryRun: true,
        roles,
        problem: 'Paste a bank-import block first.',
      },
    },
  ]);
  const lines: string[] = [];
  const ok = await BankImport.importFile(
    one,
    { url: 'https://studio.example', roleId: 'r9', dryRun: true },
    env,
    (line) => lines.push(line),
    studio.send,
  );
  expect(ok).toBe(false);
  expect(lines).toEqual([
    'Block 1 of 1: the studio answered 404. No role in the bank has the ID "r9".',
    BankImport.rolesTable(roles),
  ]);
  const listed = await BankImport.listRoles('https://studio.example', env, studio.send);
  expect(studio.requests[1]?.body).toEqual({ text: '', dryRun: true });
  expect(listed).toEqual({ text: BankImport.rolesTable(roles), ok: true });
  expect(listed.text).toBe(
    ['ID  Kind  Employer  Title     Months', 'r1  job   Quillby   Engineer  2019-04 to now'].join(
      '\n',
    ),
  );
});

test('with no service token in the environment, nothing is sent', async () => {
  const studio = fakeStudio([]);
  await expect(BankImport.listRoles('https://studio.example', {}, studio.send)).rejects.toThrow(
    'BANK_IMPORT_CLIENT_ID and BANK_IMPORT_CLIENT_SECRET are not set.',
  );
  expect(studio.requests).toEqual([]);
});

test('the token goes only to https or localhost', async () => {
  const studio = fakeStudio([]);
  await expect(BankImport.listRoles('http://studio.example', env, studio.send)).rejects.toThrow(
    'The token goes only to https:// or localhost, not http://studio.example.',
  );
  expect(studio.requests).toEqual([]);
});

test('malformed successful imports cannot report zero changes as a success', async () => {
  for (const answer of [{}, { items: [{ label: 42 }] }, { roles: 'bad' }]) {
    const send = Object.assign(() => Promise.resolve(Response.json(answer)), {
      preconnect: () => {},
    });
    await expect(BankImport.listRoles('https://studio.example', env, send)).rejects.toThrow(
      'Invalid bank import response',
    );
  }
});
