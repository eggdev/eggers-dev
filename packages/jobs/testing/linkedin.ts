import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import * as Actor from '@repo/identity/testing/actor';
import { editLinkedInServer } from '@repo/jobs/commands/edit-linkedin.server';
import { writeLinkedInServer } from '@repo/jobs/commands/write-linkedin.server';
import * as Linkedin from '@repo/jobs/repo/linkedin';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import { Effect } from 'effect';

export const org = Actor.testActor.organizationId;
const at = '2026-12-10T12:00:00.000Z';
export const headline = 'Platform Engineer';
export const pitch = 'I build payment tools.';
export const fact = 'Cut payment delays by 40 percent.';
export const summary = {
  json: { headline, about: `${pitch}\nI work on payment delays.\nI build queues.` },
};
export const entry = {
  json: { overview: 'I build payment tools.', bullets: [fact], factIds: ['f-queue'] },
};
export const copy = {
  headline,
  about: summary.json.about,
  text: `${entry.json.overview}\n• ${fact}`,
};

export function act<R>(command: ServerChange<R>, input: object = {}) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, crypto.randomUUID(), (db) =>
      command.run({ ...input, at }, { db, actor: Actor.testActor }),
    );
  });
}

export const read = Effect.gen(function* () {
  return yield* Linkedin.findLinkedIn(yield* Database2.Database, org);
});
export const write = act(writeLinkedInServer);
export const edit = (section: string, text: string, roleId?: string) =>
  act(editLinkedInServer, { section, text, ...(roleId ? { roleId } : {}) });
export const mark = (record: string, id: string) =>
  act(markPrivateServer, { record, id, private: true });
export const project = (id: string, roleId: string, marker = id, hidden = false) =>
  act(addProjectServer, { id: `p-${id}`, roleId, name: marker, private: hidden });
export const addFact = (id: string, projectId: string, text: string) =>
  act(addFactServer, { id: `f-${id}`, projectId: `p-${projectId}`, text });
export const seed = Effect.gen(function* () {
  yield* act(editProfileServer, { headline, pitch, voice: 'Hidden voice instructions' });
  yield* act(addRoleServer, {
    id: 'r-queue',
    title: headline,
    employer: 'Quillfeather',
    start: '2024-01',
  });
  yield* project('queue', 'r-queue', 'Payment tools');
  yield* addFact('queue', 'queue', fact);
});

export const linkedInTest = (model = Model.ModelNotConnected) =>
  Jobs.JobsTest(Jobs.fakeBoards(), model);
