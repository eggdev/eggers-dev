import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { Owner } from '@repo/identity/service/owner';
import * as Actor from '@repo/identity/testing/actor';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { editResumeServer } from '@repo/jobs/commands/edit-resume.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as RoutesServer from '@repo/jobs/runtime/routes.server';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const id = Resume.generalResumeId;
const { org } = Discovery;
const first = 'Built a payments queue in Go.';
const second = 'Wrote its on-call runbook.';
const text = `${first} ${second}`;
const headline = 'Platform engineer';
const pitch = 'I build reliable payment tools.';
const profileName = 'Robin Vale';
let stamp = 0;
const at = () => new Date(Date.UTC(2026, 11, 10, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    return yield* log.commit(org, `general-test:${stamp++}`, (tx) =>
      change.run({ at: at(), ...input }, { db: tx, actor: Actor.testActor }),
    );
  });
}

const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<[typeof WriteResume.writeResumes]>>([
  WriteResume.writeResumes,
]);
const read = Effect.gen(function* () {
  return yield* Resumes.findResume(yield* Database2.Database, org, id);
});

const branch = (
  key: string,
  marker: string,
  options: { readonly role?: string; readonly private?: boolean; readonly text?: string } = {},
) =>
  Effect.gen(function* () {
    yield* act(addProjectServer, {
      id: `p-${key}`,
      roleId: options.role ?? '',
      name: `${marker} project`,
      private: options.private ?? false,
    });
    yield* act(addFactServer, {
      id: `f-${key}`,
      projectId: `p-${key}`,
      text: options.text ?? `Shipped the ${marker} tool.`,
    });
  });

const mark = (record: string, recordId: string, value = true) =>
  act(markPrivateServer, { record, id: recordId, private: value });
const profile = (name = profileName) =>
  act(editProfileServer, { name, headline, pitch, voice: 'Hidden voice instructions' });
const write = () => act(writeResumeServer, { id });

test('writes without a job or fit and gives the writer only the public career and profile', async () => {
  const model = Model.fakeModel();
  model.answer(
    { json: { slots: [{ slotId: 'S1', part: 'Action', text }] } },
    { json: { summary: [] } },
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* profile();
      yield* branch('open', 'Public Queue', { text });
      yield* act(addTechnologyServer, { projectId: 'p-open', name: 'Go', key: 'go' });
      yield* act(addFactServer, {
        id: 'f-private',
        projectId: 'p-open',
        text: 'Secret incident fact.',
      });
      yield* mark('fact', 'f-private');
      yield* act(addRoleServer, { id: 'r-hidden', employer: 'Hidden Employer', private: true });
      yield* branch('child', 'Hidden Role Child', { role: 'r-hidden' });
      yield* act(addTechnologyServer, { projectId: 'p-child', name: 'Ruby', key: 'ruby' });
      yield* branch('secret', 'Hidden Project', { private: true });
      yield* act(addTechnologyServer, { projectId: 'p-secret', name: 'Swift', key: 'swift' });
      yield* act(addEducationServer, { id: 'e-hidden', school: 'Hidden School', private: true });
      yield* act(addCertificationServer, { id: 'c-hidden', name: 'Hidden License', private: true });
      yield* act(addEducationServer, { id: 'e-open', school: 'Public School' });
      yield* write();
      const waiting = yield* read;
      yield* runJobs;
      return { waiting, ready: yield* read };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result.waiting?.state).toBe('writing');
  expect(result.ready).toMatchObject({
    state: 'ready',
    lines: [{ part: 'Action', text, factIds: ['f-open'] }],
  });
  expect(model.requests).toHaveLength(2);
  for (const { instructions, question } of model.requests) {
    expect(instructions).toContain('general resume');
    expect(question).toContain('General resume:');
    expect(question).toContain(headline);
    expect(question).toContain(pitch);
    expect(question).not.toMatch(
      /Hidden|Secret incident|Ruby|Swift|Fit rating|The (?:target )?job:/u,
    );
  }
  expect(model.requests[0]?.question).toContain('Technologies: Go');
  expect(model.requests[1]?.question).toContain('Education: Public School');
});

test('the owner can edit a general line, but checks never read a fact that is now private', async () => {
  const model = Model.fakeModel();
  const pangram = Jobs.fakePangram(true);
  model.answer(
    { json: { slots: [{ slotId: 'S1', part: 'Action', text }] } },
    { json: { summary: [] } },
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* branch('open', 'Queue', { text });
      yield* write();
      yield* runJobs;
      yield* act(editResumeServer, { id, index: 0, text: second });
      yield* runJobs;
      const quote = yield* read;
      yield* act(editResumeServer, { id, index: 0, text: 'Created the on-call runbook.' });
      const pending = yield* read;
      yield* mark('project', 'p-open');
      yield* runJobs;
      const checked = yield* read;
      const refused = yield* act(editResumeServer, { id, index: 0, text: first }).pipe(Effect.flip);
      return { quote, pending, refused, checked };
    }).pipe(
      Effect.provide(
        Jobs.JobsTest(Jobs.fakeBoards(), model.layer, undefined, undefined, undefined, pangram),
      ),
    ),
  );
  expect(result.quote?.lines[0]).toMatchObject({ text: second, factIds: ['f-open'] });
  expect(result.pending?.lineEdit).toMatchObject({
    index: 0,
    text: 'Created the on-call runbook.',
  });
  expect(result.refused).toMatchObject({ reason: expect.stringContaining('visible resume line') });
  expect(result.checked?.lineEdit?.reason).toContain('not in the bank');
  expect(result.checked?.lines).toEqual(result.quote?.lines);
  expect(model.requests).toHaveLength(2);
  expect(pangram.texts).toHaveLength(2);
});

const publicRead = RoutesServer.readPublicResumeRoute
  .handle(HttpServerRequest.fromWeb(new Request('http://api.test/public/resume')))
  .pipe(
    Effect.provideService(Owner, { organizationOf: () => Effect.succeed(org) }),
    Effect.map((response) => HttpServerResponse.toWeb(response)),
    Effect.flatMap((response) =>
      Effect.promise(async () => ({
        status: response.status,
        cache: response.headers.get('cache-control'),
        body: await response.text(),
      })),
    ),
  );

const action = (value: string, key: string): ResumeLine => ({
  part: 'Action',
  text: value,
  factIds: [`f-${key}`],
});

test('deleting a job with the reserved ID leaves the ready general resume intact', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Resumes.saveResume(yield* Database2.Database, {
        id,
        organizationId: org,
        state: 'ready',
        problem: '',
        bankVersion: '',
        updatedAt: new Date(at()),
        lines: [action(first, 'open')],
      });
      const before = yield* read;
      yield* act(deleteJobServer, { id });
      return { before, after: yield* read };
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );
  expect(result.before).toMatchObject({ id, state: 'ready', lines: [action(first, 'open')] });
  expect(result.after).toEqual(result.before);
});

test('a profile summary cannot keep the general resume public after its only bullet goes private', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* profile();
      yield* branch('open', 'Public Queue', { text });
      const db = yield* Database2.Database;
      const { grounding } = yield* WriteResume.resumeGroundingOf(db, org, id);
      const summary: ResumeLine = { part: 'Summary', text: pitch, factIds: [] };
      yield* Resumes.saveResume(db, {
        id,
        organizationId: org,
        state: 'ready',
        problem: '',
        bankVersion: '',
        updatedAt: new Date(at()),
        lines: [
          { ...summary, basis: ResumeGrounding.basisOf(grounding.sourcesOf(summary) ?? []) },
          action(first, 'open'),
        ],
      });
      const open = yield* publicRead;
      yield* mark('fact', 'f-open');
      return { open, hidden: yield* publicRead };
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );
  expect(JSON.parse(result.open.body)).toMatchObject({
    resume: { summary: [pitch], projects: [{ bullets: [first] }] },
  });
  expect(result.hidden).toEqual({ status: 200, cache: 'no-store', body: '{"resume":null}' });
});

test('the public route reads current privacy marks and emits only document fields', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const absent = yield* publicRead;
      yield* act(addRoleServer, {
        id: 'private-id-role',
        employer: 'Studio Origin',
        title: headline,
      });
      yield* branch('role', 'Role Child', { role: 'private-id-role' });
      yield* branch('project', 'Project Marker');
      yield* branch('open', 'Public Queue', { text });
      yield* act(addTechnologyServer, { projectId: 'p-role', name: 'Ruby', key: 'ruby' });
      yield* act(addTechnologyServer, { projectId: 'p-project', name: 'Swift', key: 'swift' });
      yield* act(addEducationServer, { id: 'e-open', school: 'Public School' });
      yield* act(addCertificationServer, { id: 'c-open', name: 'Public Certificate' });
      const db = yield* Database2.Database;
      const summary: ResumeLine = {
        part: 'Summary',
        text: 'Platform engineer from Public School.',
        factIds: [],
      };
      yield* profile();
      const { grounding } = yield* WriteResume.resumeGroundingOf(db, org, id);
      const row = yield* Resumes.saveResume(db, {
        id,
        organizationId: org,
        state: 'ready',
        problem: '',
        bankVersion: 'internal-sync-metadata',
        updatedAt: new Date(at()),
        lines: [
          { ...summary, basis: ResumeGrounding.basisOf(grounding.sourcesOf(summary) ?? []) },
          action('Shipped the Role Child tool.', 'role'),
          action('Shipped the Project Marker tool.', 'project'),
          action(first, 'open'),
          { ...action(second, 'open'), checking: true },
          { ...action(second, 'open'), refused: { text: 'Refused text', reason: 'No.' } },
          { ...action(second, 'open'), part: 'Learning' },
        ],
      });
      const open = yield* publicRead;
      yield* mark('role', 'private-id-role');
      yield* mark('project', 'p-project');
      yield* mark('education', 'e-open');
      yield* mark('certification', 'c-open');
      const filtered = yield* publicRead;
      yield* mark('fact', 'f-open');
      const none = yield* publicRead;
      yield* mark('fact', 'f-open', false);
      yield* profile('');
      const unnamed = yield* publicRead;
      yield* profile();
      yield* Resumes.saveResume(db, { ...row, state: 'writing' });
      const writing = yield* publicRead;
      yield* Resumes.saveResume(db, { ...row, state: 'failed' });
      return { absent, open, filtered, none, unnamed, writing, failed: yield* publicRead };
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );
  expect(result.open.body).toContain(profileName);
  expect(result.open.body).toContain('Ruby');
  expect(result.open.body).toContain('Swift');
  expect(result.open.body).toContain('Platform engineer from Public School.');
  expect(result.open.body).toContain('Public Certificate');
  expect(result.open.body).not.toMatch(
    /Wrote its on-call|Refused text|private-id-role|f-open|bankVersion|updatedAt|organizationId|factIds|internal-sync-metadata|Hidden voice|"id"|"private"/u,
  );
  expect(JSON.parse(result.filtered.body)).toEqual({
    resume: {
      name: profileName,
      contact: [],
      summary: [],
      experience: [],
      projects: [{ name: 'Public Queue project', detail: '', bullets: [first] }],
      education: [],
      certifications: [],
      skills: [],
    },
  });
  for (const value of [result.absent, result.none, result.unnamed, result.writing, result.failed]) {
    expect(value).toEqual({ status: 200, cache: 'no-store', body: '{"resume":null}' });
  }
  expect(result.open.cache).toBe('no-store');
  expect(result.filtered.cache).toBe('no-store');
});

test('a bank containing only private facts fails before the general writer is called', async () => {
  const model = Model.fakeModel();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* branch('secret', 'Internal', { private: true });
      yield* write();
      yield* runJobs;
      return yield* read;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result).toMatchObject({ state: 'failed', problem: 'empty-bank', lines: [] });
  expect(model.requests).toHaveLength(0);
});
