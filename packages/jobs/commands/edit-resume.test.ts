import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { editResumeServer } from '@repo/jobs/commands/edit-resume.server';
import { saveResumeSnapshotServer } from '@repo/jobs/commands/save-resume-snapshot.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import * as Resume from '@repo/jobs/contract/resume';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import type { ResumeRow } from '@repo/jobs/repo/rows-fits';
import * as Pangram from '@repo/jobs/service/pangram';
import * as Clocks from '@repo/jobs/testing/clocks';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as DatabaseModule from '@repo/sync/service/database';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect, Result } from 'effect';

const { act, actAt, nextAt, org } = Discovery;

const runJobs = JobRunner.runDueJobs<JobServicesOf<[typeof WriteResume.writeResumes]>>([
  WriteResume.writeResumes,
]);

/** A project with two facts, a job, and a ready resume that quotes both facts. */
const seed = (state: ResumeRow['state'] = 'ready') =>
  Effect.gen(function* () {
    yield* actAt(addRoleServer, { id: 'r1', employer: 'Alder Systems' });
    yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue', at: nextAt() });
    yield* act(addFactServer, {
      id: 'f-backlog',
      projectId: 'p1',
      text: 'Cut the queue backlog by 40 percent. It took one quarter.',
      at: nextAt(),
    });
    yield* act(addFactServer, {
      id: 'f-guide',
      projectId: 'p1',
      text: 'Wrote the on-call guide that new engineers use.',
      at: nextAt(),
    });
    yield* act(addJobServer, {
      id: 'j1',
      url: '',
      read: false,
      company: 'Brindlewood Maps',
      title: 'Platform Engineer',
      place: 'Oslo',
      posting: 'Run the platform.',
      at: nextAt(),
    });
    yield* Resumes.saveResume(yield* DatabaseModule.Database, {
      id: 'j1',
      organizationId: org,
      state,
      problem: '',
      lines: [
        { part: 'Result', text: 'Cut the queue backlog by 40 percent.', factIds: ['f-backlog'] },
        {
          part: 'Action',
          text: 'Wrote the on-call guide that new engineers use.',
          factIds: ['f-guide'],
        },
      ],
      bankVersion: '',
      updatedAt: new Date(nextAt()),
    });
  });

const readResume = Effect.gen(function* () {
  return yield* Resumes.findResume(yield* DatabaseModule.Database, org, 'j1');
});

const edit = (input: object) => actAt(editResumeServer, { id: 'j1', ...input });

const editLayer = (model = Model.fakeModel(), pangram = Jobs.fakePangram(true)) =>
  Jobs.JobsTest(Jobs.fakeBoards(), model.layer, undefined, undefined, undefined, pangram);

test('a replacement quote checks the full resume before saving its normalized text and quoted source', async () => {
  const pangram = Jobs.fakePangram(true);
  const model = Model.fakeModel();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      const before = yield* readResume;
      yield* edit({
        index: 1,
        text: '  It took   one quarter. ',
        factIds: ['f-backlog', 'f-guide'],
      });
      const pending = yield* readResume;
      yield* actAt(saveResumeSnapshotServer, { id: 'j1' });
      const snapshotted = yield* readResume;
      yield* runJobs;
      return { before, pending, snapshotted, confirmed: yield* readResume };
    }).pipe(Effect.provide(editLayer(model, pangram))),
  );
  expect(result.pending?.lines).toEqual(result.before?.lines);
  expect(result.pending?.lineEdit).toMatchObject({ index: 1, text: 'It took one quarter.' });
  expect(result.snapshotted?.updatedAt).toEqual(result.pending?.updatedAt);
  expect(result.confirmed?.lineEdit).toBeUndefined();
  expect(result.confirmed?.snapshots[0]?.lines).toEqual(result.before?.lines);
  expect(result.confirmed?.lines[0]).toEqual(result.before?.lines[0]);
  expect(result.confirmed?.lines[1]).toMatchObject({
    part: 'Action',
    text: 'It took one quarter.',
    factIds: ['f-backlog'],
  });
  expect(result.confirmed?.lines[1]?.basis).toMatch(/^[0-9a-z]+$/u);
  expect(pangram.texts).toHaveLength(1);
  expect(pangram.texts[0]).toContain('Alder Systems');
  expect(pangram.texts[0]).toContain('Cut the queue backlog by 40 percent.');
  expect(pangram.texts[0]).toContain('It took one quarter.');
  expect(model.requests).toHaveLength(0);
});

test('an edit that adds a number or a name, or names no line, is refused with the reason, and nothing changes', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      const before = yield* readResume;
      const attempts = [
        { index: 0, text: 'CEO at Invented Corp' },
        { index: 0, text: 'Cut the queue backlog by 60 percent.' },
        { index: 0, text: 'Cut the queue backlog by 4' },
        { index: 0, text: 'Cut the backlog on Kubernetes' },
        { index: 0, text: '   ' },
        { index: -1, text: 'It took one quarter.' },
        { index: 2 ** 53, text: 'It took one quarter.' },
        { index: 0, text: 'It took one quarter.', expectedUpdatedAt: '2026' },
        { index: 0, text: 'It took one quarter.', targetIndex: 1 },
        { index: 7, text: 'Wrote the on-call guide' },
        { index: 2, text: 'Wrote the on-call guide' },
        { index: 2, text: 'Wrote the guide', factIds: ['missing'] },
      ];
      const outcomes = [];
      for (const attempt of attempts) {
        outcomes.push(
          yield* act(editResumeServer, { id: 'j1', ...attempt, at: nextAt() }).pipe(Effect.result),
        );
      }
      return { before, after: yield* readResume, outcomes };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), Model.fakeModel().layer))),
  );
  expect(result.outcomes.every((outcome) => Result.isFailure(outcome))).toBe(true);
  const reasons = result.outcomes.map((outcome) =>
    Result.isFailure(outcome) ? Clocks.reasonOf(outcome.failure) : '',
  );
  expect(reasons[0]).toContain('“CEO”');
  expect(reasons[1]).toContain('“60%”');
  expect(reasons[3]).toContain('“Kubernetes”');
  expect(result.after).toEqual(result.before);
});

test('a reworded edit must pass both checks and a refused replacement preserves the confirmed wording', async () => {
  const model = Model.fakeModel();
  const pangram = Jobs.fakePangram(true);
  model.answer(
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
    { json: { checks: [{ line: 1, verdict: 'adds', phrase: 'every engineer' }] } },
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* act(editResumeServer, {
        id: 'j1',
        index: 0,
        text: 'Reduced the queue backlog 40% in one quarter',
        at: nextAt(),
      });
      const waiting = yield* readResume;
      yield* runJobs;
      const kept = yield* readResume;
      yield* act(editResumeServer, {
        id: 'j1',
        index: 0,
        text: 'Cut the queue backlog by 40 percent for every engineer',
        at: nextAt(),
      });
      yield* runJobs;
      return { waiting, kept, refused: yield* readResume };
    }).pipe(Effect.provide(editLayer(model, pangram))),
  );
  expect(result.waiting?.lines[0]?.text).toBe('Cut the queue backlog by 40 percent.');
  expect(result.waiting?.lineEdit).toMatchObject({
    index: 0,
    text: 'Reduced the queue backlog 40% in one quarter',
  });
  expect(result.kept?.lines[0]).toMatchObject({
    text: 'Reduced the queue backlog 40% in one quarter',
    factIds: ['f-backlog'],
  });
  expect(result.kept?.lines[0]?.checking).toBeFalsy();
  expect(result.kept?.lines[0]?.basis).toBeTruthy();
  expect(result.refused?.lines).toEqual(result.kept?.lines);
  expect(result.refused?.lineEdit).toMatchObject({
    index: 0,
    text: 'Cut the queue backlog by 40 percent for every engineer',
    reason: 'The facts behind this line do not say “every engineer”.',
  });
  expect(pangram.texts).toHaveLength(1);
  expect(pangram.texts[0]).toContain('Reduced the queue backlog 40% in one quarter');
  expect(String(model.requests[0]?.question)).toContain('Cut the queue backlog by 40 percent.');
});

test('with no model, a reworded edit is refused and the confirmed lines stay in place', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* act(editResumeServer, {
        id: 'j1',
        index: 1,
        text: 'Wrote an on-call guide for new engineers',
        at: nextAt(),
      });
      yield* runJobs.pipe(Effect.provide(Model.ModelNotConnected));
      return yield* readResume;
    }).pipe(Effect.provide(editLayer())),
  );
  expect(result?.lines[1]).toMatchObject({
    text: 'Wrote the on-call guide that new engineers use.',
  });
  expect(result?.lineEdit).toMatchObject({
    text: 'Wrote an on-call guide for new engineers',
    reason: expect.any(String),
  });
});

test('the owner adds a line from a fact at the index past the last line', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* act(editResumeServer, {
        id: 'j1',
        index: 2,
        text: 'It took one quarter.',
        factIds: ['f-backlog'],
        at: nextAt(),
      });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(editLayer())),
  );
  expect(result?.lines).toHaveLength(3);
  expect(result?.lines[2]).toMatchObject({ text: 'It took one quarter.', factIds: ['f-backlog'] });
});

test('a flagged or unavailable Pangram check preserves confirmed lines and allows retry', async () => {
  const pangram = Jobs.fakePangram(true);
  const text = 'It took one quarter.';
  pangram.answer(
    {
      json: {
        headline: 'AI Assisted',
        fraction_human: 0.99,
        fraction_ai_assisted: 0.01,
        fraction_ai: 0,
        num_ai_segments: 0,
        num_ai_assisted_segments: 1,
        windows: [{ text, label: 'AI-assisted', ai_assistance_score: 0.62 }],
      },
    },
    { problem: 'busy' },
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      const before = yield* readResume;
      const insert = () => edit({ index: 2, text, factIds: ['f-backlog'] });
      yield* insert();
      const blocked = yield* edit({
        index: 0,
        action: 'remove',
        text: before?.lines[0]?.text,
      }).pipe(Effect.flip);
      yield* runJobs;
      const flagged = yield* readResume;
      yield* insert();
      yield* runJobs;
      const unavailable = yield* readResume;
      yield* insert();
      yield* runJobs;
      return { before, blocked, flagged, unavailable, confirmed: yield* readResume };
    }).pipe(Effect.provide(editLayer(Model.fakeModel(), pangram))),
  );
  expect(Clocks.reasonOf(result.blocked)).toContain('finish checking');
  expect(result.flagged?.lines).toEqual(result.before?.lines);
  expect(result.flagged?.lineEdit?.reason).toContain('100% human-written');
  expect(result.unavailable?.lines).toEqual(result.before?.lines);
  expect(result.unavailable?.lineEdit?.reason).toContain('could not check');
  expect(result.confirmed?.lines[2]?.text).toBe(text);
  expect(result.confirmed?.lineEdit).toBeUndefined();
});

test('a full-resume check cannot confirm an edit against an older rendering', async () => {
  const pangram = Jobs.fakePangram(true);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* actAt(editProfileServer, { name: 'Robin Vale' });
      const before = yield* readResume;
      yield* edit({ index: 2, text: 'It took one quarter.', factIds: ['f-backlog'] });
      const checker = yield* Pangram.Pangram;
      yield* runJobs.pipe(
        Effect.provideService(Pangram.Pangram, {
          ...checker,
          check: (text) =>
            checker
              .check(text)
              .pipe(
                Effect.tap(() =>
                  actAt(editProfileServer, { name: 'Robin Linden' }).pipe(Effect.orDie),
                ),
              ),
        }),
      );
      return { before, after: yield* readResume };
    }).pipe(Effect.provide(editLayer(Model.fakeModel(), pangram))),
  );
  expect(pangram.texts).toHaveLength(1);
  expect(pangram.texts[0]).toContain('Robin Vale');
  expect(result.after?.lines).toEqual(result.before?.lines);
  expect(result.after?.lineEdit?.reason).toContain('sources changed');
});

test('structural edits affect only adjacent visible siblings and preserve snapshots', async () => {
  const pangram = Jobs.fakePangram(true);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      const original = yield* readResume;
      if (!original) {
        return yield* Effect.die(new Error('Missing original resume lines'));
      }
      yield* actAt(addRoleServer, { id: 'r2', employer: 'Beetle Labs' });
      yield* actAt(addProjectServer, { id: 'p2', roleId: 'r2', name: 'Relay' });
      yield* actAt(addFactServer, { id: 'f-relay', projectId: 'p2', text: 'Built a relay.' });
      const [backlog, guide] = original.lines;
      if (!backlog || !guide) {
        return yield* Effect.die(new Error('Missing original resume lines'));
      }
      const hidden = { ...backlog, part: 'Learning' as const };
      const unrelated = { part: 'Action' as const, text: 'Built a relay.', factIds: ['f-relay'] };
      const lines = [backlog, hidden, unrelated, guide] as const;
      yield* Resumes.saveResume(yield* DatabaseModule.Database, { ...original, lines });
      yield* actAt(saveResumeSnapshotServer, { id: 'j1' });
      const before = yield* readResume;
      const expectedUpdatedAt = before?.updatedAt.toISOString();
      const down = { index: 0, action: 'down', text: backlog.text, expectedUpdatedAt };
      for (const attempt of [
        { ...down, targetIndex: 1 },
        { ...down, targetIndex: 2 },
        { ...down, targetIndex: 3, action: 'up' },
        { ...down, targetIndex: 3, text: 'Outdated displayed copy' },
        { ...down, targetIndex: 3, expectedUpdatedAt: original.updatedAt.toISOString() },
        { ...down, index: 1, action: 'remove' },
        { ...down, index: 4, action: 'remove' },
      ]) {
        yield* edit(attempt).pipe(Effect.flip);
      }
      const afterRefusals = yield* readResume;
      yield* edit({ ...down, targetIndex: 3 });
      const lowered = yield* readResume;
      yield* edit({ index: 3, action: 'up', text: backlog.text });
      const raised = yield* readResume;
      yield* edit({ index: 3, action: 'remove', text: guide.text });
      return { before, afterRefusals, lowered, raised, removed: yield* readResume, lines };
    }).pipe(Effect.provide(editLayer(Model.fakeModel(), pangram))),
  );
  const [backlog, hidden, unrelated, guide] = result.lines;
  expect(result.afterRefusals).toEqual(result.before);
  expect(result.lowered?.lines).toEqual([guide, hidden, unrelated, backlog]);
  expect(result.raised?.lines).toEqual(result.lines);
  expect(result.removed?.lines).toEqual([backlog, hidden, unrelated]);
  expect(result.removed?.snapshots).toEqual(result.before?.snapshots);
  expect(pangram.texts).toHaveLength(0);
});

test('regeneration waits for a pending edit to finish without advancing its version', async () => {
  const pangram = Jobs.fakePangram(true);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      const db = yield* DatabaseModule.Database;
      const seeded = yield* readResume;
      if (!seeded) {
        return yield* Effect.die(new Error('Missing seeded resume'));
      }
      const id = Resume.generalResumeId;
      yield* Resumes.saveResume(db, { ...seeded, id });
      const input = { id, index: 0, text: 'It took one quarter.' };
      yield* actAt(editResumeServer, {
        ...input,
        expectedUpdatedAt: seeded.updatedAt.toISOString(),
      });
      const pending = yield* Resumes.findResume(db, org, id);
      const manual = yield* actAt(writeResumeServer, { id }).pipe(Effect.flip);
      const queued = yield* WriteResume.queueResume(db, org, id, 'queued-write', false);
      const competing = yield* actAt(editResumeServer, input).pipe(Effect.flip);
      const afterRefusals = yield* Resumes.findResume(db, org, id);
      yield* runJobs;
      const checked = yield* Resumes.findResume(db, org, id);
      yield* actAt(writeResumeServer, { id });
      return {
        pending,
        manual,
        queued,
        competing,
        afterRefusals,
        checked,
        writing: yield* Resumes.findResume(db, org, id),
      };
    }).pipe(Effect.provide(editLayer(Model.fakeModel(), pangram))),
  );
  expect(Clocks.reasonOf(result.manual)).toContain('finish checking');
  expect(Clocks.reasonOf(result.competing)).toContain('finish checking');
  expect(result.queued).toEqual([]);
  expect(result.pending?.lineEdit).toMatchObject({ index: 0, text: 'It took one quarter.' });
  expect(result.afterRefusals).toEqual(result.pending);
  expect(result.checked?.lineEdit).toBeUndefined();
  expect(result.checked?.lines[0]?.text).toBe('It took one quarter.');
  expect(result.writing?.state).toBe('writing');
  expect(pangram.texts).toHaveLength(1);
});

test('a resume that is writing cannot be edited, and deleting the job deletes the resume', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed('writing');
      const refused = yield* act(editResumeServer, {
        id: 'j1',
        index: 1,
        text: 'Wrote the on-call guide',
        at: nextAt(),
      }).pipe(Effect.result);
      yield* act(deleteJobServer, { id: 'j1' });
      return { refused, removed: yield* readResume };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), Model.fakeModel().layer))),
  );
  expect(result.refused._tag).toBe('Failure');
  expect(result.removed).toBeUndefined();
});

test('adding a bullet respects the writing limit without counting the summary or hidden learning', () => {
  const bullets = globalThis.Array.from({ length: Resume.resumeLimits.lines - 1 }, () => ({
    part: 'Action' as const,
  }));
  const current = [...bullets, { part: 'Summary' as const }, { part: 'Learning' as const }];
  expect(Resume.canAddBullet(current)).toBe(true);
  expect(Resume.canAddBullet([...current, { part: 'Result' }])).toBe(false);
});
