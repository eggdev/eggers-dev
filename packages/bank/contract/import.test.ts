import { expect, test } from 'bun:test';

import * as Checks from '@repo/bank/contract/checks';
import * as BankImport from '@repo/bank/contract/import';
import * as ImportTesting from '@repo/bank/testing/import';

/** The mined block with some fields changed, as JSON. */
const changed = (change: (block: typeof ImportTesting.minedBlock) => unknown) =>
  JSON.stringify(change(structuredClone(ImportTesting.minedBlock)));

/** The problems of the mined role with some fields changed. */
const roleWith = (fields: globalThis.Record<string, unknown>) =>
  ImportTesting.blockOf(changed((mined) => ({ ...mined, role: { ...mined.role, ...fields } }))).role
    ?.problems;

/** The mined project with some fields changed. */
const projectWith = (fields: globalThis.Record<string, unknown>) =>
  ImportTesting.blockOf(
    changed((mined) => ({ ...mined, projects: [{ ...mined.projects[0], ...fields }] })),
  ).projects[0];

/** The problems of the mined school with some fields changed. */
const schoolWith = (fields: globalThis.Record<string, unknown>) =>
  ImportTesting.blockOf(
    changed((mined) => ({ ...mined, education: [{ ...mined.education[0], ...fields }] })),
  ).education[0]?.problems;

/** The mined certification with some fields changed. */
const certificationWith = (fields: globalThis.Record<string, unknown>) =>
  ImportTesting.blockOf(
    changed((mined) => ({ ...mined, certifications: [{ ...mined.certifications[0], ...fields }] })),
  ).certifications[0];

/** The problem of a text that must not read. */
function problemOf(text: string): string {
  const read = BankImport.readImport(text);
  return read.ok ? 'it read' : read.problem;
}

test('a bare block reads, with each item as written and no problem', () => {
  const block = ImportTesting.blockOf(JSON.stringify(ImportTesting.minedBlock));
  expect(block.source).toBe('quillby-routing');
  expect(block.role?.problems).toEqual([]);
  expect(block.role?.value).toMatchObject({
    employer: 'Quillby',
    title: 'Member of Technical Staff',
  });
  const [project] = block.projects;
  expect(project?.problems).toEqual([]);
  expect(project?.value.context).toBe('Couriers waited 40 seconds for a route.');
  expect(project?.facts.map((fact) => fact.value.text)).toEqual([
    'Cut route time from 40 s to 2 s.',
    'Saved about 300 courier hours a week.',
  ]);
  expect(block.education[0]?.problems).toEqual([]);
  expect(block.certifications[0]?.problems).toEqual([]);
});

test('a fenced block reads from its ```bank-import or ```json fence, with prose around it', () => {
  const json = JSON.stringify(ImportTesting.minedBlock, null, 2);
  const fenced = `Here is what I found.\n\n\`\`\`bank-import\n${json}\n\`\`\`\n\nThat is all.`;
  expect(ImportTesting.blockOf(fenced).source).toBe('quillby-routing');
  expect(ImportTesting.blockOf(`\`\`\`json\n${json}\n\`\`\``).source).toBe('quillby-routing');
  // A bank-import fence wins over an earlier json fence.
  expect(BankImport.jsonOf('```json\n{"a":1}\n```\n```bank-import\n{"b":2}\n```')).toBe('{"b":2}');
  expect(BankImport.jsonOf('  {"version": 1}  ')).toBe('{"version": 1}');
});

test('a block of another version, or of none, is refused with a plain sentence', () => {
  expect(problemOf(changed((block) => ({ ...block, version: 2 })))).toBe(
    'This block is version 2. The studio reads version 1 only, so ask the mining agent for a version 1 block.',
  );
  expect(problemOf(changed((block) => ({ ...block, version: undefined })))).toBe(
    'This block has no version. The studio reads blocks with "version": 1.',
  );
  expect(problemOf(changed((block) => ({ ...block, version: '1' })))).toContain('version "1"');
});

test('text that is not a block is refused, and nothing is read', () => {
  expect(problemOf('')).toBe('Paste a bank-import block first.');
  expect(problemOf('{"version": 1,')).toStartWith('This is not valid JSON.');
  expect(problemOf('[1, 2]')).toBe(
    'This is not a bank-import block. A block is one object in { }.',
  );
  expect(problemOf('{"version": 1, "projects": {}}')).toBe(
    '"projects" is not a list. Put its items in [ ].',
  );
  expect(problemOf('{"version": 1}')).toBe(
    'This block holds nothing to add: no role, project, school or certification.',
  );
});

test('unknown keys are ignored, and the role, schools and certifications may be absent', () => {
  const block = ImportTesting.blockOf(
    JSON.stringify({
      version: 1,
      mood: 'sunny',
      role: null,
      projects: [{ name: 'Side project', extra: true, facts: [{ text: 'It ran.' }] }],
    }),
  );
  expect(block.role).toBeNull();
  expect(block.education).toEqual([]);
  expect(block.certifications).toEqual([]);
  expect(block.projects[0]?.problems).toEqual([]);
  // A fact with no tier is for the bank, and no question.
  expect(block.projects[0]?.facts[0]?.value).toEqual({
    text: 'It ran.',
    private: false,
    tier: 'bank',
    question: '',
  });
});

test('a role that ends at "confirm" is refused, and so is any end that is not a month', () => {
  const block = ImportTesting.blockOf(
    changed((mined) => ({ ...mined, role: { ...mined.role, end: 'confirm' } })),
  );
  expect(block.role?.problems).toEqual([
    'The end is "confirm". Put in the month you left, as YYYY-MM, or leave it empty if you still work there.',
  ]);
  const current = ImportTesting.blockOf(
    changed((mined) => ({ ...mined, role: { ...mined.role, end: '' } })),
  );
  expect(current.role?.problems).toEqual([]);
  const short = ImportTesting.blockOf(
    changed((mined) => ({ ...mined, role: { ...mined.role, end: '2022-8' } })),
  );
  expect(short.role?.problems).toHaveLength(1);
});

test('a role is checked with the bank rules: months, their order, the website, the employer and each length', () => {
  expect(roleWith({ start: '2019-13' })).toEqual([
    'The start is "2019-13". Put in the month you started, as YYYY-MM, such as 2021-03.',
  ]);
  expect(roleWith({ start: '1900-01' })).toEqual([
    'The start is "1900-01". Choose a year from 1950 to 2100.',
  ]);
  expect(roleWith({ start: '2023-01' })).toEqual([
    'The end comes before the start. Choose an end on or after the start.',
  ]);
  expect(roleWith({ website: 'mail@quillby.example' })).toEqual([Checks.notAWebsite]);
  expect(roleWith({ employer: ' ' })).toEqual(['Write the employer.']);
  expect(roleWith({ title: 'x'.repeat(161) })).toEqual([
    'The title has 161 characters. It takes at most 160.',
  ]);
  expect(roleWith({ private: 'yes' })).toEqual(['"private" is not true or false.']);
  expect(roleWith({ location: 7 })).toEqual(['"location" is not text. Put its value in quotes.']);
  // The website is stored as its origin, as the role screen stores it.
  expect(ImportTesting.blockOf(JSON.stringify(ImportTesting.minedBlock)).role?.value.website).toBe(
    'https://www.quillby.example',
  );
});

test('a project, its technologies and its facts are checked with the bank limits', () => {
  expect(projectWith({ name: '' })?.problems).toEqual(['Give the project a name.']);
  expect(projectWith({ result: 'r'.repeat(4001) })?.problems).toEqual([
    'The result has 4001 characters. It takes at most 4000.',
  ]);
  expect(projectWith({ teamSize: 6 })?.problems).toEqual([
    '"teamSize" is not text. Put its value in quotes.',
  ]);
  const technologies = projectWith({
    technologies: ['Postgres', 'PostgreSQL', '  ', 'x'.repeat(61), 3],
  })?.technologies;
  expect(technologies?.map((item) => [item.value.name, item.problems])).toEqual([
    ['PostgreSQL', []],
    ['PostgreSQL', ['PostgreSQL is in this project twice.']],
    ['  ', ['This technology has no name. Write it, such as PostgreSQL.']],
    ['x'.repeat(61), ['This technology has 61 characters. It takes at most 60.']],
    ['', ['This technology is not text.']],
  ]);
  const facts = projectWith({
    facts: [{ text: '' }, { text: 'f'.repeat(501) }, { text: 'Fine.', tier: 'maybe' }, 'loose'],
  })?.facts;
  expect(facts?.map((fact) => fact.problems)).toEqual([
    ['This fact has no text.'],
    ['The fact has 501 characters. It takes at most 500.'],
    ['The tier is "maybe". Write "bank" or "bank+question".'],
    ['This fact is not an object in { }.'],
  ]);
});

test('a school and a certification are checked with the bank rules', () => {
  expect(schoolWith({ school: '' })).toEqual(['Write the school.']);
  expect(schoolWith({ end: '2013-01' })).toEqual([
    'The end comes before the start. Choose an end on or after the start.',
  ]);
  expect(schoolWith({ start: 'fall 2014' })).toEqual([
    'The start is "fall 2014". Put in the month it started, as YYYY-MM, or leave it empty.',
  ]);
  expect(certificationWith({ year: '21' })?.problems).toEqual([
    'Type the year with four digits, such as 2021.',
  ]);
  expect(certificationWith({ link: 'not a link' })?.problems).toEqual([Checks.notALink]);
  expect(certificationWith({ expires: 'never' })?.problems).toEqual([
    'The expiry is "never". Put in the month it expires, as YYYY-MM, or leave it empty if it does not expire.',
  ]);
  // The link is stored whole, with https:// before a bare one.
  expect(certificationWith({})?.value.link).toBe('https://credly.example/badges/1');
});

test('three backticks inside a text never end the block, bare or fenced', () => {
  const block = structuredClone(ImportTesting.minedBlock);
  const context = 'We ran ```make deploy``` by hand,\n```\nthen scripted it.';
  const withTicks = { ...block, projects: [{ ...block.projects[0], context }] };
  const bare = JSON.stringify(withTicks, null, 2);
  expect(ImportTesting.blockOf(bare).projects[0]?.value.context).toBe(context);
  const fenced = `Notes first.\n\n\`\`\`bank-import\n${bare}\n\`\`\`\n`;
  expect(ImportTesting.blockOf(fenced).projects[0]?.value.context).toBe(context);
  // A fence opens only on a line of its own: three backticks inside a sentence are text.
  expect(BankImport.jsonOf('See ```bank-import below.\n```bank-import\n{"a":1}\n```')).toBe(
    '{"a":1}',
  );
});

test('a certification link is checked with https:// before it, against the limit of the command', () => {
  const host = 'credly.example/';
  const bare = `${host}${'b'.repeat(500 - host.length)}`;
  expect(bare).toHaveLength(500);
  expect(certificationWith({ link: bare })?.problems).toEqual([
    'The link has 508 characters with https:// before it. It takes at most 500.',
  ]);
  const fits = `${host}${'b'.repeat(492 - host.length)}`;
  expect(certificationWith({ link: fits })?.problems).toEqual([]);
  expect(certificationWith({ link: fits })?.value.link).toHaveLength(500);
});

test('a role reads its kind: missing is a job, "side" is a side project, and anything else is a problem', () => {
  expect(ImportTesting.blockOf(JSON.stringify(ImportTesting.minedBlock)).role?.value.kind).toBe(
    'job',
  );
  const side = ImportTesting.blockOf(
    changed((mined) => ({
      ...mined,
      role: {
        kind: 'side',
        employer: 'Basketball',
        title: 'Creator',
        website: 'basketball.example',
        start: '2024-03',
      },
    })),
  ).role;
  expect(side?.problems).toEqual([]);
  expect(side?.value).toMatchObject({
    kind: 'side',
    employer: 'Basketball',
    title: 'Creator',
    website: 'https://basketball.example',
    legalName: '',
    standardTitle: '',
    location: '',
    end: '',
  });
  expect(roleWith({ kind: 'job' })).toEqual([]);
  expect(roleWith({ kind: 'hobby' })).toEqual([
    'The kind is "hobby". Write "job" for work at an employer, or "side" for a side project of your own.',
  ]);
  expect(roleWith({ kind: 2 })).toEqual([
    'The kind is 2. Write "job" for work at an employer, or "side" for a side project of your own.',
  ]);
  // A side role names its project, and its months say so.
  expect(roleWith({ kind: 'side', employer: ' ' })).toEqual([
    'Write the name of the side project.',
  ]);
  expect(roleWith({ kind: 'side', start: 'March' })).toEqual([
    'The start is "March". Put in the month the side project started, as YYYY-MM, such as 2021-03.',
  ]);
});

test('a side role keeps its whole link, path and query, and a job keeps the origin', () => {
  const store = 'apps.apple.com/us/app/orbit/id123456?l=en';
  const side = ImportTesting.blockOf(
    changed((mined) => ({
      ...mined,
      role: { kind: 'side', employer: 'Orbit', website: store },
    })),
  ).role;
  expect(side?.problems).toEqual([]);
  expect(side?.value.website).toBe(`https://${store}`);
  expect(
    ImportTesting.blockOf(
      changed((mined) => ({ ...mined, role: { ...mined.role, website: store } })),
    ).role?.value.website,
  ).toBe('https://apps.apple.com');
  expect(roleWith({ kind: 'side', website: 'not a link' })).toEqual([Checks.notASideLink]);
});
