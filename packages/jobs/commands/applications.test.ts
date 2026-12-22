import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { addContactServer } from '@repo/jobs/commands/add-contact.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { editApplicationServer } from '@repo/jobs/commands/edit-application.server';
import { editContactServer } from '@repo/jobs/commands/edit-contact.server';
import { removeContactServer } from '@repo/jobs/commands/remove-contact.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import * as Applications from '@repo/jobs/contract/applications';
import type { Stage } from '@repo/jobs/contract/applications';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as JobsModule from '@repo/jobs/repo/jobs';
import type { StageStep } from '@repo/jobs/repo/rows-jobs';
import { jobsClient } from '@repo/jobs/runtime/client';
import * as Jobs3 from '@repo/jobs/testing/jobs';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as Pool from '@repo/sync/runtime/pool';
import * as DatabaseModule from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import { Effect } from 'effect';

const org = Actor.testActor.organizationId;
const applied = '2026-11-21T12:00:00.000Z';
let stamp = 0;

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLogModule.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

const reasonOf = (error: unknown) =>
  error !== null && typeof error === 'object' && 'reason' in error ? String(error.reason) : '';

test('a stage change joins the history; the first move to Applied sets its time and a follow-up a week later', () => {
  const found: {
    readonly stage: Stage;
    readonly history?: ReadonlyArray<StageStep>;
    readonly appliedAt?: string;
    readonly followUpAt?: string;
  } = { stage: 'Found' };
  const saved = Applications.withStage(found, 'Saved', '2026-11-20T09:00:00.000Z');
  const sent = Applications.withStage(saved, 'Applied', applied);
  expect(sent).toEqual({
    stage: 'Applied',
    history: [
      { stage: 'Saved', at: '2026-11-20T09:00:00.000Z' },
      { stage: 'Applied', at: applied },
    ],
    appliedAt: applied,
    followUpAt: '2026-11-28T12:00:00.000Z',
  });
  // A second move to Applied keeps the first time, and the follow-up the owner cleared.
  const back = Applications.withStage(
    { ...sent, followUpAt: '' },
    'Saved',
    '2026-11-22T09:00:00.000Z',
  );
  const again = Applications.withStage(back, 'Applied', '2026-11-23T09:00:00.000Z');
  expect(again).toMatchObject({ appliedAt: applied, followUpAt: '' });
  expect(again.history).toHaveLength(4);
  // A job at its stage already does not change, and Interviewing straight away counts as applied.
  expect(Applications.withStage(sent, 'Applied', '2026-11-24T09:00:00.000Z')).toBe(sent);
  expect(Applications.withStage(found, 'Interviewing', applied)).toMatchObject({
    appliedAt: applied,
    followUpAt: '',
  });
});

test('application and contact commands go to the server without storing heavy rows locally', () => {
  const pool = Pool.createPool(jobsClient.localChanges, jobsClient.contract);
  const id = 'job';
  pool.run(Jobs.addJob, { id, url: '', read: false, title: 'Platform Engineer', at: applied });
  pool.run(Jobs.setStage, { id, stage: 'Applied', at: applied });
  pool.run(Applications.editApplication, {
    id,
    appliedVia: 'referral',
    followUpAt: '',
    notes: 'Ask Kai.',
    at: applied,
  });
  const contactId = 'contact';
  pool.run(Applications.addContact, {
    id: contactId,
    jobId: id,
    name: ' Kai Moreno ',
    kind: 'recruiter',
    email: 'kai@fernwick.example',
    profileUrl: '',
    notes: '',
    lastContactedAt: '',
    at: applied,
  });
  expect(pool.queue().map((entry) => entry.command)).toEqual([
    Jobs.addJob.name,
    Jobs.setStage.name,
    Applications.editApplication.name,
    Applications.addContact.name,
  ]);
  expect(pool.get(Jobs.jobRecord, id)).toBeUndefined();
  expect(pool.get(Applications.contactRecord, contactId)).toBeUndefined();
});

test('the server keeps the application, the contacts and their rules, and a deleted job takes its contacts', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addJobServer, {
        id: 'j1',
        url: '',
        read: false,
        company: 'Fernwick',
        title: 'Platform Engineer',
        at: applied,
      });
      yield* act(setStageServer, { id: 'j1', stage: 'Applied', at: applied });
      yield* act(editApplicationServer, {
        id: 'j1',
        appliedVia: 'cold',
        notes: 'Sent the PDF.',
        at: applied,
      });
      const badDate = yield* act(editApplicationServer, {
        id: 'j1',
        followUpAt: 'next week',
        at: applied,
      }).pipe(Effect.flip);
      yield* act(addContactServer, {
        id: 'k1',
        jobId: 'j1',
        name: 'Kai Moreno',
        kind: 'recruiter',
        email: 'kai@fernwick.example',
        profileUrl: 'https://www.linkedin.com/in/kai-moreno-example',
        notes: 'Met at the meetup.',
        lastContactedAt: '',
        at: applied,
      });
      const noName = yield* act(addContactServer, {
        id: 'k2',
        jobId: 'j1',
        name: ' ',
        kind: 'other',
        email: '',
        profileUrl: '',
        notes: '',
        lastContactedAt: '',
        at: applied,
      }).pipe(Effect.flip);
      const badEmail = yield* act(editContactServer, {
        id: 'k1',
        email: 'kai at fernwick',
        at: applied,
      }).pipe(Effect.flip);
      yield* act(editContactServer, { id: 'k1', lastContactedAt: applied, at: applied });
      const db = yield* DatabaseModule.Database;
      const before = {
        jobs: yield* JobsModule.readJobs(db, org),
        contacts: yield* Contacts.readContacts(db, org),
      };
      yield* act(addContactServer, {
        id: 'k3',
        jobId: 'j1',
        name: 'Rin Okafor',
        kind: 'hiring-manager',
        email: '',
        profileUrl: '',
        notes: '',
        lastContactedAt: '',
        at: applied,
      });
      yield* act(removeContactServer, { id: 'k3' });
      const kept = yield* Contacts.readContacts(db, org);
      yield* act(deleteJobServer, { id: 'j1' });
      return {
        before,
        kept,
        after: yield* Contacts.readContacts(db, org),
        reasons: [badDate, noName, badEmail].map(reasonOf),
      };
    }).pipe(Effect.provide(Jobs3.JobsTest())),
  );
  expect(result.before.jobs.jobs[0]).toMatchObject({
    stage: 'Applied',
    appliedAt: applied,
    appliedVia: 'cold',
    followUpAt: '2026-11-28T12:00:00.000Z',
    notes: 'Sent the PDF.',
    history: [{ stage: 'Applied', at: applied }],
  });
  expect(result.before.contacts).toEqual([
    expect.objectContaining({ id: 'k1', name: 'Kai Moreno', lastContactedAt: applied }),
  ]);
  expect(result.kept.map((contact) => contact.id)).toEqual(['k1']);
  expect(result.reasons).toEqual([
    'Type a date such as 2026-12-08.',
    'Type the name of the contact.',
    'Type an email such as name@company.com.',
  ]);
  expect(result.after).toEqual([]);
});
