import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { Actors } from '@repo/identity/service/actors';
import * as Actor from '@repo/identity/testing/actor';
import * as JobsContract from '@repo/jobs/contract/jobs';
import * as Routes from '@repo/jobs/contract/query-routes';
import * as Resume from '@repo/jobs/contract/resume';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import { rewriteResumeLine } from '@repo/jobs/runtime/rewrite-resume-line.server';
import * as Server from '@repo/jobs/runtime/server.server';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/service/model';
import * as FakeModel from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import { HttpRoutes } from '@repo/sync/runtime/http-routes.server';
import * as Database from '@repo/sync/service/database';
import type { RouteServicesOf } from '@repo/sync/service/routes';
import * as SessionEnded from '@repo/sync/types/session-ended';
import { Effect, Layer } from 'effect';
import { HttpRouter, HttpServerRequest } from 'effect/http';

const updatedAt = '2026-12-22T12:00:00.000Z';
const current = 'Cut the queue backlog by 40 percent.';
const fact = 'Cut the queue backlog by 40 percent in one quarter.';
const voice = 'Use short sentences and name the system.';
const privateFact = 'Wrote a private incident guide.';

const seed = Layer.effectDiscard(
  Effect.gen(function* () {
    yield* Discovery.actAt(editProfileServer, {
      name: 'Robin Vale',
      headline: 'Platform engineer building queue systems',
      voice,
    });
    yield* Discovery.actAt(addProjectServer, { id: 'p1', roleId: '', name: 'Payments queue' });
    yield* Discovery.actAt(addFactServer, { id: 'f1', projectId: 'p1', text: fact });
    yield* Discovery.actAt(addFactServer, { id: 'private', projectId: 'p1', text: privateFact });
    yield* Discovery.actAt(markPrivateServer, { record: 'fact', id: 'private', private: true });
    const db = yield* Database.Database;
    const { grounding } = yield* WriteResume.resumeGroundingOf(
      db,
      Actor.testActor.organizationId,
      Resume.generalResumeId,
    );
    const summary = {
      part: 'Summary',
      text: 'Platform engineer building queue systems',
      factIds: [],
    } as const;
    const bullet = { part: 'Result', text: current, factIds: ['f1'] } as const;
    const resume = {
      state: 'ready',
      problem: '',
      bankVersion: '',
      updatedAt: new Date(updatedAt),
      lines: [
        { ...summary, basis: ResumeGrounding.basisOf(grounding.sourcesOf(summary) ?? []) },
        { ...bullet, basis: ResumeGrounding.basisOf(grounding.sourcesOf(bullet) ?? []) },
        { part: 'Action', text: privateFact, factIds: ['private'] },
      ],
    } as const;
    yield* Resumes.saveResume(db, {
      ...resume,
      id: Resume.generalResumeId,
      organizationId: Actor.testActor.organizationId,
    });
    yield* Resumes.saveResume(db, { ...resume, id: 'other', organizationId: 'other-org' });
    yield* Resumes.saveResume(db, {
      ...resume,
      id: 'writing',
      organizationId: Actor.testActor.organizationId,
      state: 'writing',
    });
    yield* Resumes.saveResume(db, {
      ...resume,
      id: 'checking',
      organizationId: Actor.testActor.organizationId,
      lineEdit: { index: 1, text: fact, factIds: ['f1'] },
    });
  }),
);

test('Studio proposes a rewrite of the selected saved line without changing the resume', async () => {
  const model = FakeModel.fakeModel();
  const proposal = 'Cut the queue backlog 40% in one quarter';
  const unusable = [
    { json: { text: 'Cut the queue backlog by 60 percent' } },
    { json: { text: 'Cut the queue backlog\nWrote another line' } },
    { json: { text: `- ${proposal}` } },
    { json: { text: `### ${proposal}` } },
    { json: { text: `${proposal}\n` } },
    { json: { text: '' } },
    { json: { summary: proposal } },
    { json: { text: proposal, extra: 'A second answer' } },
  ];
  model.answer(
    { json: { text: proposal } },
    ...unusable,
    { problem: 'over-budget' },
    { json: { text: 'Platform engineer who builds queue systems' } },
  );
  const actors = Layer.succeed(Actors)({
    fromHeaders: (headers) =>
      headers['x-test-owner'] === 'allowed'
        ? Effect.succeed(Actor.testActor)
        : Effect.die(new SessionEnded.SessionEnded({ code: 4401 })),
  });
  const app = HttpRoutes<RouteServicesOf<typeof Server.jobsServer.routes>>(
    Server.jobsServer.routes,
    [JobsContract.jobsContract],
  ).pipe(
    Layer.provide(actors),
    Layer.provide(seed.pipe(Layer.provideMerge(Jobs.JobsTest(Jobs.fakeBoards(), model.layer)))),
  );
  const web = HttpRouter.toWebHandler(app, { disableLogger: true });
  const ownerHeaders = { 'x-test-owner': 'allowed' };
  const rewrite = (input: object, allowed = true) =>
    web.handler(
      new Request(`http://studio.test${Routes.rewriteResumeLine.path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(allowed ? ownerHeaders : {}) },
        body: JSON.stringify({
          id: Resume.generalResumeId,
          index: 1,
          expectedUpdatedAt: updatedAt,
          ...input,
        }),
      }),
    );
  const read = async () => {
    const response = await web.handler(
      new Request(`http://studio.test${Routes.queryGeneralResume.path}`, { headers: ownerHeaders }),
    );
    expect(response.status).toBe(200);
    return response.text();
  };

  try {
    const before = await read();
    const anonymous = await rewrite({}, false);
    expect(anonymous.status).toBe(401);
    const refused = [
      [{ id: 'other' }, 404],
      [{ id: 'writing' }, 409],
      [{ id: 'checking' }, 409],
      [{ id: 12 }, 400],
      [{ index: -1 }, 400],
      [{ index: 0.5 }, 400],
      [{ index: 2 ** 53 }, 400],
      [{ index: 3 }, 404],
      [{ index: 2 }, 422],
      [{ expectedUpdatedAt: '2026' }, 400],
      [{ expectedUpdatedAt: '2026-12-22T11:00:00.000Z' }, 409],
    ] as const;
    for (const [input, status] of refused) {
      const response = await rewrite(input);
      expect(response.status, JSON.stringify(input)).toBe(status);
    }
    expect(model.requests).toHaveLength(0);

    const response = await rewrite({ text: 'Untrusted client text' });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toBe(proposal);
    expect(model.requests[0]?.question).toContain(current);
    expect(model.requests[0]?.question).toContain(fact);
    expect(model.requests[0]?.question).toContain(voice);
    expect(model.requests[0]?.question).not.toContain(privateFact);
    expect(model.requests[0]?.question).not.toContain('Untrusted client text');

    for (const answer of unusable) {
      const invalid = await rewrite({});
      expect(invalid.status, JSON.stringify(answer)).toBe(502);
    }
    const overBudget = await rewrite({});
    expect(overBudget.status).toBe(503);
    const summary = await rewrite({ index: 0 });
    expect(summary.status).toBe(200);
    expect(await summary.json()).toBe('Platform engineer who builds queue systems');
    expect(model.requests).toHaveLength(unusable.length + 3);
    expect(await read()).toBe(before);
  } finally {
    await web.dispose();
  }
});

test.each(['resume', 'bank'] as const)(
  'a model response is dropped when the %s changes during generation',
  async (changed) => {
    const fake = FakeModel.fakeModel();
    fake.answer({ json: { text: 'Cut the queue backlog 40% in one quarter' } });
    const org = Actor.testActor.organizationId;
    const request = HttpServerRequest.fromWeb(
      new Request(`http://studio.test${Routes.rewriteResumeLine.path}`, {
        method: 'POST',
        body: JSON.stringify({
          id: Resume.generalResumeId,
          index: 1,
          expectedUpdatedAt: updatedAt,
        }),
      }),
    );
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* Database.Database;
        const model = yield* Model.Model;
        const resume = yield* Resumes.findResume(db, org, Resume.generalResumeId);
        if (!resume) {
          throw new Error('Missing seeded resume.');
        }
        const next = { ...resume, updatedAt: new Date(Date.parse(updatedAt) + 1) };
        const change =
          changed === 'resume'
            ? Resumes.saveResume(db, next).pipe(Effect.asVoid)
            : Discovery.actAt(markPrivateServer, { record: 'fact', id: 'f1', private: true }).pipe(
                Effect.asVoid,
              );
        return yield* rewriteResumeLine(db, org, request).pipe(
          Effect.provideService(Model.Model, {
            ...model,
            ask: (prompt) => model.ask(prompt).pipe(Effect.tap(() => Effect.orDie(change))),
          }),
        );
      }).pipe(
        Effect.provide(seed.pipe(Layer.provideMerge(Jobs.JobsTest(Jobs.fakeBoards(), fake.layer)))),
      ),
    );
    expect(result.status).toBe(409);
    expect(fake.requests).toHaveLength(1);
  },
);
