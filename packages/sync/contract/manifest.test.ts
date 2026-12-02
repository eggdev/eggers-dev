import { expect, test } from 'bun:test';

import { command } from '@repo/sync/contract/command';
import { defineContract } from '@repo/sync/contract/define';
import { list, optional, oneOf, shape, text } from '@repo/sync/contract/fields';
import type { Fields } from '@repo/sync/contract/fields';
import { defineGroup, unless } from '@repo/sync/contract/groups';
import { digestOf, manifestOf } from '@repo/sync/contract/manifest';
import { load, record } from '@repo/sync/contract/record';

const roleGroup = defineGroup('role');
const organizationGroup = defineGroup('org');
const project = record('Project', {
  fields: { id: 'string', roleId: 'string', title: 'string' },
  groups: [roleGroup.by('roleId')],
});
const renameInput = { id: 'string', title: text({ max: 200 }), at: 'now' } as const;
const rename = command('projects/rename', {
  input: renameInput,
  waits: 'local',
  access: 'group',
  refuses: ['title-taken'],
});
const projects = defineContract('projects', {
  records: [project],
  commands: [rename],
  loads: [load('projects/of-role', project, roleGroup)],
});
const space = record('Space', {
  fields: { id: 'string', name: 'string' },
  groups: [organizationGroup.ofScope],
});
const access = defineContract('access', { records: [space], commands: [], loads: [] });

test('the manifest writes each part as sorted plain data', () => {
  expect(manifestOf([projects, access])).toEqual({
    version: 1,
    digest: manifestOf([access, projects]).digest,
    records: [
      {
        name: 'Project',
        contract: 'projects',
        fields: { id: 'string', roleId: 'string', title: 'string' },
        groups: ['role:{roleId}'],
      },
      {
        name: 'Space',
        contract: 'access',
        fields: { id: 'string', name: 'string' },
        groups: ['org:{organizationId}'],
      },
    ],
    commands: [
      {
        name: 'projects/rename',
        contract: 'projects',
        input: {
          at: 'now',
          id: 'string',
          title: { kind: 'string', min: 0, max: 200 },
        },
        waits: 'local',
        access: 'group',
        permission: null,
        refuses: ['title-taken'],
      },
    ],
    loads: [
      {
        name: 'projects/of-role',
        contract: 'projects',
        record: 'Project',
        group: 'role',
      },
    ],
    jobs: [],
    routes: [],
  });
});

test('the manifest writes each new kind, a conditional group, a permission and a load function', () => {
  const shared = defineGroup('shared');
  const draft = record('Draft', {
    fields: {
      id: 'string',
      projectId: 'string',
      status: oneOf('ready', 'draft'),
      count: 'integer',
      lines: list(shape({ label: 'string', cents: 'integer' })),
      note: optional('string'),
    },
    groups: [unless('status', ['ready', 'draft'], shared.by('projectId'))],
  });
  const publish = command('drafts/publish', {
    input: { id: 'string' },
    waits: 'server',
    access: 'group',
    permission: 'project:publish',
    refuses: [],
  });
  const drafts = defineContract('drafts', {
    records: [draft],
    commands: [publish],
    loads: [load('drafts/of-project', draft, shared)],
  });
  const manifest = manifestOf([drafts]);
  expect(manifest.records).toEqual([
    {
      name: 'Draft',
      contract: 'drafts',
      fields: {
        count: 'integer',
        id: 'string',
        lines: {
          kind: 'list',
          of: { kind: 'shape', fields: { cents: 'integer', label: 'string' } },
        },
        note: { kind: 'optional', of: 'string' },
        projectId: 'string',
        status: { kind: 'enum', values: ['draft', 'ready'] },
      },
      groups: ['shared:{projectId} unless status is draft|ready'],
    },
  ]);
  expect(manifest.commands).toEqual([
    {
      name: 'drafts/publish',
      contract: 'drafts',
      input: { id: 'string' },
      waits: 'server',
      access: 'group',
      permission: 'project:publish',
      refuses: [],
    },
  ]);
  expect(manifest.loads).toEqual([
    {
      name: 'drafts/of-project',
      contract: 'drafts',
      record: 'Draft',
      group: 'shared',
    },
  ]);
});

/** The digest of a contract with one command whose input has the field `title` of the kind given. */
function digestWith(kind: Fields[string]): string {
  const edit = command('projects/edit', {
    input: { title: kind },
    waits: 'local',
    access: 'group',
    refuses: [],
  });
  return manifestOf([defineContract('projects', { records: [], commands: [edit], loads: [] })])
    .digest;
}

test('the digest is the same for the same contracts, and moves with any change', () => {
  expect(digestOf('a')).toBe(digestOf('a'));
  expect(digestOf('a')).toHaveLength(16);
  expect(digestOf('a')).not.toBe(digestOf('b'));
  const wider = command('projects/rename', {
    input: { id: 'string', title: text({ max: 300 }), at: 'now' },
    waits: 'local',
    access: 'group',
    refuses: ['title-taken'],
  });
  const changed = defineContract('projects', { records: [project], commands: [wider], loads: [] });
  expect(manifestOf([changed]).digest).not.toBe(manifestOf([projects]).digest);
});

test('two ways to write one kind give the same digest, and a different kind does not', () => {
  expect(digestWith(text({ max: 5 }))).toBe(digestWith(text({ max: 5, min: 0 })));
  expect(digestWith(oneOf('a', 'b'))).toBe(digestWith(oneOf('b', 'a')));
  expect(digestWith(oneOf('a', 'c'))).not.toBe(digestWith(oneOf('a', 'b')));
});

test('two contracts that declare one name fail, because a name is one thing on the wire', () => {
  const other = defineContract('archive', { records: [project], commands: [], loads: [] });
  expect(() => manifestOf([projects, other])).toThrow('Two contracts declare Project');
});
