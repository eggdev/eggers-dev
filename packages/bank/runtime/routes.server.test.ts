import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import * as Routes from '@repo/bank/runtime/routes.server';
import * as BankTesting from '@repo/bank/testing/bank';
import * as ActorTesting from '@repo/identity/testing/actor';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const at = '2026-11-21T12:00:00.000Z';

/** Reads the public bank as a visitor, or as another organization. */
function read(organizationId?: string) {
  const headers: globalThis.Record<string, string> = organizationId
    ? { 'x-dev-organization-id': organizationId }
    : {};
  return Routes.readPublicBankRoute
    .handle(HttpServerRequest.fromWeb(new Request('http://api.test/public/bank', { headers })))
    .pipe(
      Effect.map((response) => HttpServerResponse.toWeb(response)),
      Effect.flatMap((response) =>
        Effect.promise(async () => ({
          status: response.status,
          cache: response.headers.get('cache-control'),
          body: await response.text(),
        })),
      ),
    );
}

test('the public read answers empty lists, then only what is not private, with no ID or mark', async () => {
  const [before, after, other] = await Effect.runPromise(
    Effect.gen(function* () {
      const context = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
      const empty = yield* read();
      yield* addRoleServer.run(
        {
          id: 'role-a',
          employer: 'Quillfeather Systems',
          website: 'Quillfeather.example/about',
          title: 'Staff engineer',
          standardTitle: 'Senior Software Engineer',
          location: 'Remote',
          start: '2022-03',
          at,
        },
        context,
      );
      yield* addEducationServer.run(
        {
          id: 'school-a',
          school: 'Fernwick University',
          degree: 'BSc',
          field: 'Computer Science',
          start: '2014-09',
          end: '2018-06',
          at,
        },
        context,
      );
      yield* addEducationServer.run({ id: 'school-b', school: 'Secret Academy', at }, context);
      yield* markPrivateServer.run(
        { record: 'education', id: 'school-b', private: true, at },
        context,
      );
      yield* addCertificationServer.run(
        { id: 'cert-a', name: 'Secret Certificate', issuer: 'Quillfeather', year: '2023', at },
        context,
      );
      yield* markPrivateServer.run(
        { record: 'certification', id: 'cert-a', private: true, at },
        context,
      );
      yield* addProjectServer.run(
        { id: 'project-a', roleId: 'role-a', name: 'Payments queue', teamSize: '4 engineers', at },
        context,
      );
      yield* addFactServer.run(
        { id: 'fact-a', projectId: 'project-a', text: 'Failed payments fell to 0.6%.', at },
        context,
      );
      yield* addFactServer.run(
        { id: 'fact-b', projectId: 'project-a', text: 'A secret number.', at },
        context,
      );
      yield* markPrivateServer.run({ record: 'fact', id: 'fact-b', private: true, at }, context);
      yield* addTechnologyServer.run(
        { projectId: 'project-a', key: 'nextjs', name: 'Next.js', at },
        context,
      );
      const kafka = {
        key: 'kafka',
        name: 'Kafka',
        kind: 'tool',
        evidence: 'A Kafka topic.',
      } as const;
      yield* BankTesting.suggestTechnologies(
        context.db,
        ActorTesting.testActor.organizationId,
        'project-a',
        [kafka],
        new Date(at),
      );
      yield* addProjectServer.run(
        { id: 'project-b', roleId: 'role-a', name: 'Secret project', at },
        context,
      );
      yield* addTechnologyServer.run(
        { projectId: 'project-b', key: 'haskell', name: 'Haskell', at },
        context,
      );
      yield* markPrivateServer.run(
        { record: 'project', id: 'project-b', private: true, at },
        context,
      );
      return [empty, yield* read(), yield* read('org-other')] as const;
    }).pipe(Effect.provide(BankTesting.BankTest())),
  );
  expect(before.status).toBe(200);
  expect(JSON.parse(before.body)).toEqual({
    bank: { roles: [], sideProjects: [], projects: [], education: [], certifications: [] },
  });
  expect(JSON.parse(after.body)).toEqual({
    bank: {
      roles: [
        {
          employer: 'Quillfeather Systems',
          website: 'https://quillfeather.example',
          title: 'Staff engineer',
          start: '2022-03',
          end: '',
          standardTitle: 'Senior Software Engineer',
          location: 'Remote',
          legalName: '',
          projects: [
            {
              name: 'Payments queue',
              context: '',
              action: '',
              result: '',
              learning: '',
              facts: ['Failed payments fell to 0.6%.'],
              technologies: ['Next.js'],
              active: false,
              teamSize: '4 engineers',
              partners: '',
              reach: '',
            },
          ],
        },
      ],
      sideProjects: [],
      projects: [],
      education: [
        {
          school: 'Fernwick University',
          degree: 'BSc',
          field: 'Computer Science',
          start: '2014-09',
          end: '2018-06',
          honors: '',
        },
      ],
      certifications: [],
    },
  });
  for (const hidden of [
    'A secret number',
    'Secret Academy',
    'Secret Certificate',
    'fact-b',
    'Secret project',
    'Haskell',
    'Kafka',
    'evidence',
    'role-a',
    'private',
    ActorTesting.testActor.organizationId,
  ]) {
    expect(after.body).not.toContain(hidden);
  }
  expect(after.cache).toBe('no-store');
  expect(JSON.parse(other.body)).toEqual({
    bank: { roles: [], sideProjects: [], projects: [], education: [], certifications: [] },
  });
});
