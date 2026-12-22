import { expect, test } from 'bun:test';

import { compareManifests } from '@repo/sync/contract/compatibility';
import * as Define from '@repo/sync/contract/define';
import * as Fields from '@repo/sync/contract/fields';
import * as Groups from '@repo/sync/contract/groups';
import { job } from '@repo/sync/contract/job';
import type { JobDeclaration } from '@repo/sync/contract/job';
import * as Manifest from '@repo/sync/contract/manifest';
import * as Record2 from '@repo/sync/contract/record';
import { route } from '@repo/sync/contract/route';
import type { RouteDeclaration } from '@repo/sync/contract/route';

const spaceGroup = Groups.defineGroup('space');
const note = Record2.record('Note', {
  fields: { id: 'string', spaceId: 'string' },
  groups: [spaceGroup.by('spaceId')],
});

/** A drafts contract with the given jobs and routes, and no other parts. */
function contractOf(jobs: ReadonlyArray<JobDeclaration>, routes: ReadonlyArray<RouteDeclaration>) {
  return Define.defineContract('drafts', {
    records: [note],
    commands: [],
    loads: [],
    jobs,
    routes,
  });
}

/** The changes from one drafts contract to another, as `door id` strings. */
function between(
  before: { jobs?: ReadonlyArray<JobDeclaration>; routes?: ReadonlyArray<RouteDeclaration> },
  after: { jobs?: ReadonlyArray<JobDeclaration>; routes?: ReadonlyArray<RouteDeclaration> },
) {
  return compareManifests(
    Manifest.manifestOf([contractOf(before.jobs ?? [], before.routes ?? [])]),
    Manifest.manifestOf([contractOf(after.jobs ?? [], after.routes ?? [])]),
  ).map((change) => `${change.door} ${change.id}`);
}

const count = (
  payload: globalThis.Record<string, ReturnType<typeof Fields.text> | 'string' | 'string?'>,
) => job('drafts/count', { payload });
const importNote = (
  body: globalThis.Record<string, 'string' | 'string?'> | 'none',
  says = 'A tester posts.',
) => route('drafts/import', { method: 'POST', path: '/webhooks/drafts', body, says });

test('a job or a route with a bad name or no sentence of its use fails when it is declared', () => {
  expect(() => job('count', { payload: {} })).toThrow('kebab case');
  expect(() => job('drafts/Count', { payload: {} })).toThrow('kebab case');
  expect(() => route('import', { method: 'POST', path: '/x', body: 'none', says: 'Who.' })).toThrow(
    'kebab case',
  );
  expect(() =>
    route('drafts/import', { method: 'POST', path: '/x', body: 'none', says: '  ' }),
  ).toThrow('has no `says`');
});

test('a contract with a job or a route of another contract, or a repeated one, fails', () => {
  expect(() => contractOf([job('other/count', { payload: {} })], [])).toThrow(
    'The job other/count is in the contract drafts',
  );
  expect(() =>
    contractOf([], [route('other/x', { method: 'GET', path: '/x', body: 'none', says: 'Who.' })]),
  ).toThrow('The route other/x is in the contract drafts');
  expect(() => contractOf([count({}), count({})], [])).toThrow('declares drafts/count twice');
  const twin = { method: 'POST', path: '/webhooks/drafts', body: 'none', says: 'Who.' } as const;
  expect(() => contractOf([], [route('drafts/a', twin), route('drafts/b', twin)])).toThrow(
    'has the method POST and the path /webhooks/drafts',
  );
});

test('the manifest lists each job and route sorted, and the digest leaves them out', () => {
  const plain = Manifest.manifestOf([contractOf([], [])]);
  const full = Manifest.manifestOf([
    contractOf(
      [count({ spaceId: 'string', title: Fields.text({ max: 10 }) })],
      [
        importNote({ eventId: 'string' }),
        route('drafts/a-ping', { method: 'GET', path: '/ping', body: 'none', says: 'A monitor.' }),
      ],
    ),
  ]);
  expect(full.jobs).toEqual([
    {
      name: 'drafts/count',
      contract: 'drafts',
      payload: { spaceId: 'string', title: { kind: 'string', min: 0, max: 10 } },
    },
  ]);
  expect(full.routes.map((entry) => entry.name)).toEqual(['drafts/a-ping', 'drafts/import']);
  expect(full.routes[1]).toEqual({
    name: 'drafts/import',
    contract: 'drafts',
    method: 'POST',
    path: '/webhooks/drafts',
    body: { eventId: 'string' },
    says: 'A tester posts.',
  });
  expect(full.routes[0]?.body).toBe('none');
  expect(full.digest).toBe(plain.digest);
});

test('a job that goes is one-way, and a job that comes is two-way', () => {
  expect(between({ jobs: [count({})] }, {})).toEqual(['one-way job-removed:drafts/count']);
  expect(between({}, { jobs: [count({})] })).toEqual(['two-way job-added:drafts/count']);
});

test('a job payload takes an optional field two-way, and a required field, a removed or a narrowed one one-way', () => {
  const before = { jobs: [count({ spaceId: 'string' })] };
  expect(between(before, { jobs: [count({ spaceId: 'string', note: 'string?' })] })).toEqual([
    'two-way job-payload-added:drafts/count.note',
  ]);
  expect(between(before, { jobs: [count({ spaceId: 'string', note: 'string' })] })).toEqual([
    'one-way job-payload-added:drafts/count.note',
  ]);
  expect(between(before, { jobs: [count({})] })).toEqual([
    'one-way job-payload-removed:drafts/count.spaceId',
  ]);
  const titled = { jobs: [count({ title: Fields.text({ max: 10 }) })] };
  expect(between(titled, { jobs: [count({ title: Fields.text({ max: 20 }) })] })).toEqual([
    'two-way job-payload-widened:drafts/count.title',
  ]);
  expect(between(titled, { jobs: [count({ title: Fields.text({ max: 5 }) })] })).toEqual([
    'one-way job-payload-changed:drafts/count.title',
  ]);
});

test('a route that goes is one-way, and one that comes is two-way', () => {
  expect(between({ routes: [importNote('none')] }, {})).toEqual([
    'one-way route-removed:drafts/import',
  ]);
  expect(between({}, { routes: [importNote('none')] })).toEqual([
    'two-way route-added:drafts/import',
  ]);
});

test('a route that changes its method or its path is moved, one-way', () => {
  const before = { routes: [importNote('none')] };
  const moved = route('drafts/import', {
    method: 'PUT',
    path: '/webhooks/drafts',
    body: 'none',
    says: 'A tester posts.',
  });
  const repathed = route('drafts/import', {
    method: 'POST',
    path: '/hooks/drafts',
    body: 'none',
    says: 'A tester posts.',
  });
  expect(between(before, { routes: [moved] })).toEqual(['one-way route-moved:drafts/import']);
  expect(between(before, { routes: [repathed] })).toEqual(['one-way route-moved:drafts/import']);
});

test('a route body goes from none to fields one-way, and back two-way, and its fields follow the job rule', () => {
  expect(
    between({ routes: [importNote('none')] }, { routes: [importNote({ eventId: 'string' })] }),
  ).toEqual(['one-way route-body-changed:drafts/import']);
  expect(
    between({ routes: [importNote({ eventId: 'string' })] }, { routes: [importNote('none')] }),
  ).toEqual(['two-way route-body-changed:drafts/import']);
  const body = { routes: [importNote({ eventId: 'string' })] };
  expect(
    between(body, { routes: [importNote({ eventId: 'string', organizationId: 'string' })] }),
  ).toEqual(['one-way route-body-added:drafts/import.organizationId']);
  expect(between(body, { routes: [importNote({ eventId: 'string', note: 'string?' })] })).toEqual([
    'two-way route-body-added:drafts/import.note',
  ]);
  expect(
    between(
      { routes: [importNote({ eventId: 'string?' })] },
      { routes: [importNote({ eventId: 'string' })] },
    ),
  ).toEqual(['one-way route-body-changed:drafts/import.eventId']);
});

test('a change of what a route says alone is two-way', () => {
  expect(
    between(
      { routes: [importNote('none', 'A tester posts.')] },
      { routes: [importNote('none', 'A partner posts.')] },
    ),
  ).toEqual(['two-way route-described:drafts/import']);
});

test('a declared part that no contract lists is found, and a plain value is not a part', () => {
  const sweep = job('drafts/sweep', { payload: { spaceId: 'string' } });
  const tally = job('drafts/count', { payload: { spaceId: 'string' } });
  const contract = Define.defineContract('drafts', {
    records: [note],
    commands: [],
    loads: [],
    jobs: [tally],
  });
  const exported = [contract, note, tally, sweep, 5, 'limit', null, { name: 'not a part' }];
  expect(Define.unlistedParts(exported, contract)).toEqual([
    { kind: 'job', name: 'drafts/sweep', list: 'jobs' },
  ]);
  // With no contract, each part is unlisted.
  expect(Define.unlistedParts(exported).map((part) => part.name)).toEqual([
    'Note',
    'drafts/count',
    'drafts/sweep',
  ]);
});
