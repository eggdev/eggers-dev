import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { deleteCertificationServer } from '@repo/bank/commands/delete-certification.server';
import { deleteEducationServer } from '@repo/bank/commands/delete-education.server';
import { editCertificationServer } from '@repo/bank/commands/edit-certification.server';
import { editEducationServer } from '@repo/bank/commands/edit-education.server';
import { editRoleServer } from '@repo/bank/commands/edit-role.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { editRole, roleRecord, addRole } from '@repo/bank/contract/bank';
import { linkOf, notALink, yearProblem } from '@repo/bank/contract/checks';
import {
  addCertification,
  addEducation,
  certificationRecord,
  editEducation,
  educationRecord,
} from '@repo/bank/contract/credentials';
import { readBank } from '@repo/bank/repo/bank';
import { bankClient } from '@repo/bank/runtime/client';
import { BankTest } from '@repo/bank/testing/bank';
import { testActor } from '@repo/identity/testing/actor';
import { createPool } from '@repo/sync/runtime/pool';
import { Database } from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

const at = '2026-12-01T12:00:00.000Z';
const org = testActor.organizationId;

function server<A, E>(program: Effect.Effect<A, E, Database | Outbox | SyncGroups>) {
  return Effect.runPromise(program.pipe(Effect.provide(BankTest())));
}

const context = Effect.gen(function* () {
  return { db: yield* Database, actor: testActor };
});

test('a role keeps its standard title, place and legal name, and an edit changes only the one it names', async () => {
  const role = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* addRoleServer.run(
        {
          id: 'r1',
          employer: 'Acme',
          title: 'Member of Technical Staff',
          location: 'Berlin, Germany',
          at,
        },
        ctx,
      );
      yield* editRoleServer.run({ id: 'r1', standardTitle: 'Senior Software Engineer', at }, ctx);
      yield* editRoleServer.run({ id: 'r1', legalName: 'Acme, Inc.', at }, ctx);
      return (yield* readBank(ctx.db, org)).roles[0];
    }),
  );
  expect(role).toMatchObject({
    title: 'Member of Technical Staff',
    standardTitle: 'Senior Software Engineer',
    location: 'Berlin, Germany',
    legalName: 'Acme, Inc.',
  });
});

test('a school saves its structured fields, refuses an end before the start, and deletes', async () => {
  const [saved, refused, after] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* addEducationServer.run(
        {
          id: 'e1',
          school: 'Fernwick University',
          degree: 'BSc',
          field: 'Physics',
          start: '2010-09',
          at,
        },
        ctx,
      );
      yield* editEducationServer.run({ id: 'e1', end: '2014-06', honors: 'Cum laude', at }, ctx);
      const bank = yield* readBank(ctx.db, org);
      const bad = yield* editEducationServer
        .run({ id: 'e1', end: '2009-01', at }, ctx)
        .pipe(Effect.result);
      yield* deleteEducationServer.run({ id: 'e1' }, ctx);
      yield* deleteEducationServer.run({ id: 'e1' }, ctx);
      return [bank.education[0], bad._tag, (yield* readBank(ctx.db, org)).education];
    }),
  );
  expect(saved).toMatchObject({
    school: 'Fernwick University',
    degree: 'BSc',
    field: 'Physics',
    start: '2010-09',
    end: '2014-06',
    honors: 'Cum laude',
    private: false,
  });
  expect(refused).toBe('Failure');
  expect(after).toEqual([]);
});

test('a certification stores its link whole, and refuses a year or a link that is not one', async () => {
  const [saved, badYear, badLink, marked] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* addCertificationServer.run(
        {
          id: 'c1',
          name: 'Cloud Architect',
          issuer: 'Cloudco',
          year: '2023',
          link: 'credly.com/badges/1',
          at,
        },
        ctx,
      );
      const year = yield* addCertificationServer
        .run({ id: 'c2', year: '23', at }, ctx)
        .pipe(Effect.result);
      const link = yield* editCertificationServer
        .run({ id: 'c1', link: 'not a link', at }, ctx)
        .pipe(Effect.result);
      yield* markPrivateServer.run({ record: 'certification', id: 'c1', private: true, at }, ctx);
      const bank = yield* readBank(ctx.db, org);
      yield* deleteCertificationServer.run({ id: 'c1' }, ctx);
      return [bank.certifications[0], year._tag, link._tag, bank.certifications[0]?.private];
    }),
  );
  expect(saved).toMatchObject({
    name: 'Cloud Architect',
    issuer: 'Cloudco',
    year: '2023',
    link: 'https://credly.com/badges/1',
  });
  expect(badYear).toBe('Failure');
  expect(badLink).toBe('Failure');
  expect(marked).toBe(true);
});

test('the checks of a year and a link', () => {
  expect(yearProblem('')).toBeUndefined();
  expect(yearProblem('2021')).toBeUndefined();
  expect(yearProblem('21')).toContain('four digits');
  expect(yearProblem('1800')).toContain('from 1950');
  expect(linkOf('')).toBe('');
  expect(linkOf(' https://www.credly.com/badges/a-b?x=1 ')).toBe(
    'https://www.credly.com/badges/a-b?x=1',
  );
  expect(linkOf('mailto:me@example.com')).toBeUndefined();
  expect(linkOf('ftp://example.com/x')).toBeUndefined();
  expect(linkOf('example')).toBeUndefined();
  expect(notALink).toContain('web address');
});

test("the local changes show a school, a certification and a role's new fields at once", () => {
  const pool = createPool(bankClient.localChanges, bankClient.contract);
  const role = pool.run(addRole, { employer: 'Acme', location: 'Remote' });
  const school = pool.run(addEducation, { school: 'Fernwick University' });
  const cert = pool.run(addCertification, { name: 'Cloud Architect', year: '2023' });
  expect(role && school && cert).toBeTruthy();
  const [roleId] = pool.ids(roleRecord);
  const [schoolId] = pool.ids(educationRecord);
  pool.run(editRole, { id: roleId ?? '', standardTitle: 'Software Engineer' });
  pool.run(editEducation, { id: schoolId ?? '', degree: 'BSc' });
  expect(pool.get(roleRecord, roleId ?? '')).toMatchObject({
    location: 'Remote',
    standardTitle: 'Software Engineer',
  });
  expect(pool.get(educationRecord, schoolId ?? '')).toMatchObject({
    school: 'Fernwick University',
    degree: 'BSc',
  });
  expect(pool.ids(certificationRecord)).toHaveLength(1);
});
