import { expect, test } from 'bun:test';

import type { Access } from '@repo/sync/contract/command';
import * as Command from '@repo/sync/contract/command';
import { compareManifests } from '@repo/sync/contract/compatibility';
import * as Define from '@repo/sync/contract/define';
import type { Contract } from '@repo/sync/contract/define';
import * as Fields2 from '@repo/sync/contract/fields';
import type { Fields } from '@repo/sync/contract/fields';
import * as Groups from '@repo/sync/contract/groups';
import * as Manifest from '@repo/sync/contract/manifest';
import * as Record from '@repo/sync/contract/record';

const spaceGroup = Groups.defineGroup('space');
const organizationGroup = Groups.defineGroup('org');
const note = Record.record('Note', {
  fields: { id: 'string', spaceId: 'string', title: 'string' },
  groups: [spaceGroup.by('spaceId')],
});
const renameInput = { id: 'string', title: Fields2.text({ max: 200 }), at: 'now' } as const;
const rename = Command.command('projects/rename', {
  input: renameInput,
  waits: 'local',
  access: 'group',
  refuses: ['title-taken'],
});
const space = Record.record('Space', {
  fields: { id: 'string', name: 'string' },
  groups: [organizationGroup.ofScope],
});
const projects = Define.defineContract('projects', {
  records: [note],
  commands: [rename],
  loads: [Record.load('projects/of-role', note, spaceGroup)],
});

/** The changes from the projects contract to one with other parts, as `door id` strings. */
function changesTo(parts: Pick<Contract, 'records' | 'commands' | 'loads'>) {
  const next = Define.defineContract('projects', parts);
  return compareManifests(Manifest.manifestOf([projects]), Manifest.manifestOf([next])).map(
    (change) => `${change.door} ${change.id}`,
  );
}

const base = { waits: 'local', access: 'group', refuses: ['title-taken'] } as const;

/** The changes between two inputs of the rename command, as `door id` strings. */
function inputChanges(before: Fields, after: Fields): string[] {
  const old = Define.defineContract('projects', {
    records: [note],
    commands: [Command.command('projects/rename', { ...base, input: before })],
    loads: projects.loads,
  });
  const next = Define.defineContract('projects', {
    records: [note],
    commands: [Command.command('projects/rename', { ...base, input: after })],
    loads: projects.loads,
  });
  return compareManifests(Manifest.manifestOf([old]), Manifest.manifestOf([next])).map(
    (change) => `${change.door} ${change.id}`,
  );
}

/** A rename command with the access and the permission given. */
function renameAs(who: Access, permission?: string) {
  return Command.command('projects/rename', {
    input: renameInput,
    waits: 'local',
    access: who,
    ...(permission === undefined ? {} : { permission }),
    refuses: ['title-taken'],
  });
}

test('the same manifest has no change', () => {
  expect(
    compareManifests(Manifest.manifestOf([projects]), Manifest.manifestOf([projects])),
  ).toEqual([]);
});

test('a change that an installed build survives is two-way', () => {
  const pinned = Record.record('Note', {
    fields: { id: 'string', spaceId: 'string', title: 'string', pinned: 'boolean?' },
    groups: [spaceGroup.by('spaceId')],
  });
  const wider = Command.command('projects/rename', {
    ...base,
    input: { id: 'string', title: Fields2.text({ max: 300 }), at: 'now', note: 'string?' },
    waits: 'server',
    refuses: [],
  });
  const archive = Command.command('projects/archive', { ...base, input: { id: 'string' } });
  expect(changesTo({ records: [pinned, space], commands: [wider, archive], loads: [] })).toEqual([
    'two-way command-added:projects/archive',
    'two-way command-input-added:projects/rename.note',
    'two-way command-input-changed:projects/rename.title',
    'two-way command-refusals-changed:projects/rename',
    'two-way command-waits-changed:projects/rename',
    'two-way load-removed:projects/of-role',
    'two-way record-added:Space',
    'two-way record-field-added:Note.pinned',
  ]);
});

test('a change that strands an installed build is one-way', () => {
  const moved = Record.record('Note', {
    fields: { id: 'string', spaceId: 'string', title: 'number', rank: 'number' },
    groups: [organizationGroup.ofScope],
  });
  const stricter = Command.command('projects/rename', {
    ...base,
    input: { id: 'string', title: Fields2.text({ max: 100 }), at: 'now', reason: 'string' },
    access: 'organization',
  });
  expect(changesTo({ records: [moved], commands: [stricter], loads: projects.loads })).toEqual([
    'one-way command-access-changed:projects/rename',
    'one-way command-input-added:projects/rename.reason',
    'one-way command-input-changed:projects/rename.title',
    'one-way record-field-added:Note.rank',
    'one-way record-field-changed:Note.title',
    'one-way record-groups-changed:Note',
  ]);
  expect(changesTo({ records: [], commands: [], loads: [] })).toEqual([
    'one-way command-removed:projects/rename',
    'two-way load-removed:projects/of-role',
    'one-way record-removed:Note',
  ]);
});

test('a record changes two-way only by an added field that may be left out', () => {
  const parts = { records: [note], commands: [rename], loads: projects.loads };
  const withRank = Record.record('Note', {
    fields: { id: 'string', spaceId: 'string', title: 'string', rank: 'number' },
    groups: [spaceGroup.by('spaceId')],
  });
  const withoutTitle = Record.record('Note', {
    fields: { id: 'string', spaceId: 'string' },
    groups: [spaceGroup.by('spaceId')],
  });
  const retitled = Record.record('Note', {
    fields: { id: 'string', spaceId: 'string', title: 'string?' },
    groups: [spaceGroup.by('spaceId')],
  });
  expect(changesTo({ ...parts, records: [withRank] })).toEqual([
    'one-way record-field-added:Note.rank',
  ]);
  expect(changesTo({ ...parts, records: [withoutTitle] })).toEqual([
    'one-way record-field-removed:Note.title',
  ]);
  expect(changesTo({ ...parts, records: [retitled] })).toEqual([
    'one-way record-field-changed:Note.title',
  ]);
});

test('a command input takes each old value in two-way changes, and fewer values in one-way ones', () => {
  expect(inputChanges({ amount: 'integer' }, { amount: 'number' })).toEqual([
    'two-way command-input-changed:projects/rename.amount',
  ]);
  expect(inputChanges({ amount: 'number' }, { amount: 'integer' })).toEqual([
    'one-way command-input-changed:projects/rename.amount',
  ]);
  expect(inputChanges({ title: 'string' }, { title: 'string?' })).toEqual([
    'two-way command-input-changed:projects/rename.title',
  ]);
  expect(inputChanges({ title: 'string?' }, { title: 'string' })).toEqual([
    'one-way command-input-changed:projects/rename.title',
  ]);
  expect(inputChanges({ title: 'string' }, { title: 'json' })).toEqual([
    'two-way command-input-changed:projects/rename.title',
  ]);
  expect(inputChanges({ title: 'number' }, { title: 'string' })).toEqual([
    'one-way command-input-changed:projects/rename.title',
  ]);
  expect(
    inputChanges({ status: Fields2.oneOf('a', 'b') }, { status: Fields2.oneOf('a', 'b', 'c') }),
  ).toEqual(['two-way command-input-changed:projects/rename.status']);
  expect(
    inputChanges({ status: Fields2.oneOf('a', 'b', 'c') }, { status: Fields2.oneOf('a', 'b') }),
  ).toEqual(['one-way command-input-changed:projects/rename.status']);
  expect(
    inputChanges(
      { title: Fields2.text({ max: 5, min: 2 }) },
      { title: Fields2.text({ max: 5, min: 1 }) },
    ),
  ).toEqual(['two-way command-input-changed:projects/rename.title']);
  expect(
    inputChanges(
      { title: Fields2.text({ max: 5, min: 2 }) },
      { title: Fields2.text({ max: 5, min: 3 }) },
    ),
  ).toEqual(['one-way command-input-changed:projects/rename.title']);
  expect(
    inputChanges({ title: Fields2.text({ max: 5 }) }, { title: Fields2.text({ max: 10 }) }),
  ).toEqual(['two-way command-input-changed:projects/rename.title']);
  expect(
    inputChanges({ title: Fields2.text({ max: 10 }) }, { title: Fields2.text({ max: 5 }) }),
  ).toEqual(['one-way command-input-changed:projects/rename.title']);
});

test('a list or a shape widens when its parts widen, and a new required shape field is one-way', () => {
  expect(
    inputChanges(
      { lines: Fields2.list(Fields2.shape({ label: 'string' })) },
      { lines: Fields2.list(Fields2.shape({ label: 'string', note: 'string?' })) },
    ),
  ).toEqual(['two-way command-input-changed:projects/rename.lines']);
  expect(
    inputChanges(
      { lines: Fields2.list(Fields2.shape({ label: 'string' })) },
      { lines: Fields2.list(Fields2.shape({ label: 'string', cents: 'integer' })) },
    ),
  ).toEqual(['one-way command-input-changed:projects/rename.lines']);
  expect(inputChanges({ tags: Fields2.list('string') }, { tags: Fields2.list('json') })).toEqual([
    'two-way command-input-changed:projects/rename.tags',
  ]);
});

test('a change of who may run a command, or of its permission, is one-way', () => {
  expect(
    compareManifests(
      Manifest.manifestOf([projects]),
      Manifest.manifestOf([
        Define.defineContract('projects', {
          records: [note],
          commands: [renameAs('organization')],
          loads: projects.loads,
        }),
      ]),
    ).map((change) => `${change.door} ${change.id}`),
  ).toEqual(['one-way command-access-changed:projects/rename']);
  const before = Define.defineContract('projects', {
    records: [note],
    commands: [renameAs('group')],
    loads: projects.loads,
  });
  const after = Define.defineContract('projects', {
    records: [note],
    commands: [renameAs('group', 'project:publish')],
    loads: projects.loads,
  });
  expect(
    compareManifests(Manifest.manifestOf([before]), Manifest.manifestOf([after])).map(
      (change) => `${change.door} ${change.id}`,
    ),
  ).toEqual(['one-way command-access-changed:projects/rename']);
});

test('a change of waits or refusals of a command is two-way', () => {
  expect(
    changesTo({
      records: [note],
      commands: [
        Command.command('projects/rename', {
          ...base,
          input: renameInput,
          waits: 'server',
          refuses: ['name-taken'],
        }),
      ],
      loads: projects.loads,
    }),
  ).toEqual([
    'two-way command-refusals-changed:projects/rename',
    'two-way command-waits-changed:projects/rename',
  ]);
});

test('a load function that loads another record or group is two-way', () => {
  const other = Record.record('Tag', {
    fields: { id: 'string', title: 'string' },
    groups: [spaceGroup.by('id')],
  });
  const parts = { records: [note, other], commands: [rename], loads: [] };
  expect(
    changesTo({
      ...parts,
      loads: [Record.load('projects/of-role', other, spaceGroup)],
    }),
  ).toEqual(['two-way load-changed:projects/of-role', 'two-way record-added:Tag']);
});
