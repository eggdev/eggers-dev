import { expect, test } from 'bun:test';

import * as Command from '@repo/sync/contract/command';
import * as Define from '@repo/sync/contract/define';
import * as Fields2 from '@repo/sync/contract/fields';
import type { Fields } from '@repo/sync/contract/fields';
import * as Groups from '@repo/sync/contract/groups';
import * as Manifest from '@repo/sync/contract/manifest';
import * as Record from '@repo/sync/contract/record';

const roleGroup = Groups.defineGroup('role');
const organizationGroup = Groups.defineGroup('org');
const project = Record.record('Project', {
  fields: { id: 'string', roleId: 'string', title: 'string' },
  groups: [roleGroup.by('roleId')],
});
const renameInput = { id: 'string', title: Fields2.text({ max: 200 }), at: 'now' } as const;
const rename = Command.command('projects/rename', {
  input: renameInput,
  waits: 'local',
  access: 'group',
  refuses: ['title-taken'],
});
const projects = Define.defineContract('projects', {
  records: [project],
  commands: [rename],
  loads: [Record.load('projects/of-role', project, roleGroup)],
});
const space = Record.record('Space', {
  fields: { id: 'string', name: 'string' },
  groups: [organizationGroup.ofScope],
});
const access = Define.defineContract('access', { records: [space], commands: [], loads: [] });

test('the manifest writes each part as sorted plain data', () => {
  expect(Manifest.manifestOf([projects, access])).toEqual({
    version: 1,
    digest: Manifest.manifestOf([access, projects]).digest,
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
    workflows: [],
    routes: [],
  });
});

test('the manifest writes each new kind, a conditional group, a permission and a load function', () => {
  const shared = Groups.defineGroup('shared');
  const draft = Record.record('Draft', {
    fields: {
      id: 'string',
      projectId: 'string',
      status: Fields2.oneOf('ready', 'draft'),
      count: 'integer',
      lines: Fields2.list(Fields2.shape({ label: 'string', cents: 'integer' })),
      note: Fields2.optional('string'),
    },
    groups: [Groups.unless('status', ['ready', 'draft'], shared.by('projectId'))],
  });
  const publish = Command.command('drafts/publish', {
    input: { id: 'string' },
    waits: 'server',
    access: 'group',
    permission: 'project:publish',
    refuses: [],
  });
  const drafts = Define.defineContract('drafts', {
    records: [draft],
    commands: [publish],
    loads: [Record.load('drafts/of-project', draft, shared)],
  });
  const manifest = Manifest.manifestOf([drafts]);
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
  const edit = Command.command('projects/edit', {
    input: { title: kind },
    waits: 'local',
    access: 'group',
    refuses: [],
  });
  return Manifest.manifestOf([
    Define.defineContract('projects', { records: [], commands: [edit], loads: [] }),
  ]).digest;
}

test('the digest is the same for the same contracts, and moves with any change', () => {
  expect(Manifest.digestOf('a')).toBe(Manifest.digestOf('a'));
  expect(Manifest.digestOf('a')).toHaveLength(16);
  expect(Manifest.digestOf('a')).not.toBe(Manifest.digestOf('b'));
  const wider = Command.command('projects/rename', {
    input: { id: 'string', title: Fields2.text({ max: 300 }), at: 'now' },
    waits: 'local',
    access: 'group',
    refuses: ['title-taken'],
  });
  const changed = Define.defineContract('projects', {
    records: [project],
    commands: [wider],
    loads: [],
  });
  expect(Manifest.manifestOf([changed]).digest).not.toBe(Manifest.manifestOf([projects]).digest);
});

test('two ways to write one kind give the same digest, and a different kind does not', () => {
  expect(digestWith(Fields2.text({ max: 5 }))).toBe(digestWith(Fields2.text({ max: 5, min: 0 })));
  expect(digestWith(Fields2.oneOf('a', 'b'))).toBe(digestWith(Fields2.oneOf('b', 'a')));
  expect(digestWith(Fields2.oneOf('a', 'c'))).not.toBe(digestWith(Fields2.oneOf('a', 'b')));
});

test('two contracts that declare one name fail, because a name is one thing on the wire', () => {
  const other = Define.defineContract('archive', { records: [project], commands: [], loads: [] });
  expect(() => Manifest.manifestOf([projects, other])).toThrow('Two contracts declare Project');
});
