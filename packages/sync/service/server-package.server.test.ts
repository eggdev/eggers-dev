import { afterAll, expect, test } from 'bun:test';

import { serverChange } from '@repo/sync/commands/server-change.server';
import { command } from '@repo/sync/contract/command';
import { defineContract } from '@repo/sync/contract/define';
import { job } from '@repo/sync/contract/job';
import { route } from '@repo/sync/contract/route';
import { defineJob } from '@repo/sync/service/jobs';
import { defineRoute } from '@repo/sync/service/routes';
import { serverOf, serverPackage } from '@repo/sync/service/server-package.server';
import { removeTypeFixtures, typeErrors } from '@repo/sync/testing/type-errors';
import { Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const create = command('drafts/create', {
  input: {},
  waits: 'server',
  access: 'organization',
  refuses: [],
});
const other = command('drafts/other', {
  input: {},
  waits: 'server',
  access: 'organization',
  refuses: [],
});
const countDeclaration = job('drafts/count', { payload: {} });
const count = defineJob(countDeclaration, () => Effect.void);
const importDeclaration = route('drafts/import', {
  method: 'POST',
  path: '/webhooks/drafts',
  body: 'none',
  says: 'An outside system posts one note.',
});
const answer = defineRoute(importDeclaration, () => Effect.succeed(HttpServerResponse.text('ok')));
const createServer = serverChange(create, { run: () => Effect.succeed([]) });
const otherServer = serverChange(other, { run: () => Effect.succeed([]) });
const drafts = defineContract('drafts', {
  records: [],
  commands: [create],
  loads: [],
  jobs: [countDeclaration],
  routes: [importDeclaration],
});

test('a server package keeps its contract and each list, and serverOf gives each part', () => {
  const good = serverPackage(drafts, { changes: [createServer], jobs: [count], routes: [answer] });
  expect(good.kind).toBe('server-package');
  expect(good.contract.name).toBe('drafts');
  expect(good.jobs.map((declared) => declared.name)).toEqual(['drafts/count']);
  expect(good.migrate).toBeNull();
  const cards = defineContract('cards', { records: [], commands: [], loads: [] });
  const parts = serverOf([good, serverPackage(cards, { changes: [] })]);
  expect(parts.contracts.map((contract) => contract.name)).toEqual(['drafts', 'cards']);
  expect(parts.serverChanges.map((change) => change.name)).toEqual(['drafts/create']);
  expect(parts.jobs.map((declared) => declared.name)).toEqual(['drafts/count']);
  expect(parts.routes.map((declared) => declared.name)).toEqual(['drafts/import']);
  expect(parts.migrations).toEqual([]);
});

test('a server package with a missing or an extra half throws when it loads', () => {
  // The type of each list also rejects these. The test goes around it to prove
  // that a JavaScript caller still fails loudly.
  expect(() => Reflect.apply(serverPackage, null, [drafts, { changes: [] }])).toThrow(
    'drafts/create is declared and has no server change in the list',
  );
  expect(() =>
    Reflect.apply(serverPackage, null, [drafts, { changes: [createServer], routes: [answer] }]),
  ).toThrow('drafts/count is declared and has no job in the list');
  expect(() =>
    Reflect.apply(serverPackage, null, [drafts, { changes: [createServer], jobs: [count] }]),
  ).toThrow('drafts/import is declared and has no route in the list');
  expect(() =>
    Reflect.apply(serverPackage, null, [
      drafts,
      { changes: [createServer, otherServer], jobs: [count], routes: [answer] },
    ]),
  ).toThrow('drafts/other is not a server change of this contract');
});

afterAll(removeTypeFixtures);

test('a missing server change, a missing job, a missing route and an undeclared change do not compile', async () => {
  const errors = await typeErrors(`import { command } from '@repo/sync/contract/command';
import { defineContract } from '@repo/sync/contract/define';
import { job } from '@repo/sync/contract/job';
import { route } from '@repo/sync/contract/route';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { defineJob } from '@repo/sync/service/jobs';
import { defineRoute } from '@repo/sync/service/routes';
import { serverPackage } from '@repo/sync/service/server-package.server';
import { Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const create = command('drafts/create', { input: {}, waits: 'server', access: 'organization', refuses: [] });
const other = command('drafts/other', { input: {}, waits: 'server', access: 'organization', refuses: [] });
const countDeclaration = job('drafts/count', { payload: {} });
const count = defineJob(countDeclaration, () => Effect.void);
const importDeclaration = route('drafts/import', { method: 'POST', path: '/webhooks/drafts', body: 'none', says: 'An outside system posts one note.' });
const answer = defineRoute(importDeclaration, () => Effect.succeed(HttpServerResponse.text('ok')));
const createServer = serverChange(create, { run: () => Effect.succeed([]) });
const otherServer = serverChange(other, { run: () => Effect.succeed([]) });
const drafts = defineContract('drafts', {
  records: [],
  commands: [create],
  loads: [],
  jobs: [countDeclaration],
  routes: [importDeclaration],
});
export const good = serverPackage(drafts, { changes: [createServer], jobs: [count], routes: [answer] });
export const missingChange = serverPackage(drafts, { changes: [], jobs: [count], routes: [answer] });
export const missingJob = serverPackage(drafts, { changes: [createServer], jobs: [], routes: [answer] });
export const missingRoute = serverPackage(drafts, { changes: [createServer], jobs: [count], routes: [] });
export const undeclaredChange = serverPackage(drafts, {
  changes: [createServer, otherServer],
  jobs: [count],
  routes: [answer],
});
`);
  expect(errors).toHaveLength(4);
  expect(errors[0]).toContain('readonly missingHalfOf: "drafts/create"');
  expect(errors[1]).toContain('readonly missingHalfOf: "drafts/count"');
  expect(errors[2]).toContain('readonly missingHalfOf: "drafts/import"');
  expect(errors[3]).toContain('readonly notDeclaredBy: "drafts/other"');
}, 60_000);
