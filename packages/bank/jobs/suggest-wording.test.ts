import { expect, test } from 'bun:test';

import { acceptSuggestionServer } from '@repo/bank/commands/accept-suggestion.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { deleteFactServer } from '@repo/bank/commands/delete-fact.server';
import { deleteProjectServer } from '@repo/bank/commands/delete-project.server';
import { dismissSuggestionServer } from '@repo/bank/commands/dismiss-suggestion.server';
import { editProjectServer } from '@repo/bank/commands/edit-project.server';
import { suggestWordingServer } from '@repo/bank/commands/suggest-wording.server';
import { suggestionIdOf } from '@repo/bank/contract/suggestions';
import { suggestWordings } from '@repo/bank/jobs/suggest-wording';
import { readBank } from '@repo/bank/repo/bank';
import { findSuggestion } from '@repo/bank/repo/suggestions';
import { BankJobsTest } from '@repo/bank/testing/bank';
import { testActor } from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import { fakeModel } from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import { Effect } from 'effect';
import type { Layer } from 'effect';
import { TestClock } from 'effect/testing';

const org = testActor.organizationId;
const at = '2026-12-01T12:00:00.000Z';
let stamp = 0;

/** Runs a command the way the sync server does: its server change inside a commit. */
function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    return yield* log
      .commit(org, `test:${stamp++}`, (tx) =>
        change.run({ at, ...input }, { db: tx, actor: testActor }),
      )
      .pipe(Effect.result);
  });
}

function run<A, E>(
  program: Effect.Effect<A, E, Layer.Success<ReturnType<typeof BankJobsTest>>>,
  model?: Layer.Layer<Model>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(at));
      return yield* program;
    }).pipe(Effect.provide(BankJobsTest(model)), Effect.provide(TestClock.layer())),
  );
}

const result = 'Tests got faster after we moved them to a remote cache.';
const factText = 'The wait for a test fell from 40 minutes to 6.';
const resultId = suggestionIdOf('result', 'p1');

/** A project whose Result has no number, and a fact that holds one. */
const seed = Effect.gen(function* () {
  yield* act(addProjectServer, { id: 'p1', roleId: '', name: 'Build cache', result });
  yield* act(addFactServer, { id: 'f1', projectId: 'p1', text: factText });
});

const suggestion = (id: string) =>
  Effect.gen(function* () {
    return yield* findSuggestion(yield* Database, org, id);
  });

test("a grounded suggestion is stored, and accepting it with an edit makes it the owner's text", async () => {
  const model = fakeModel();
  const grounded =
    'The wait for a test fell from 40 minutes to 6 after we moved tests to a remote cache.';
  model.answer({ json: { text: grounded } });
  const [writing, ready, project, left] = await run(
    Effect.gen(function* () {
      yield* seed;
      yield* act(suggestWordingServer, { part: 'result', recordId: 'p1' });
      const first = yield* suggestion(resultId);
      yield* runDueJobs([suggestWordings]);
      const second = yield* suggestion(resultId);
      const edited = `${grounded} Every engineer felt it.`;
      yield* act(acceptSuggestionServer, { id: resultId, text: edited });
      const bank = yield* readBank(yield* Database, org);
      return [first, second, bank.projects[0], yield* suggestion(resultId)];
    }),
    model.layer,
  );
  expect(writing?.state).toBe('writing');
  expect(writing?.original).toBe(result);
  expect(ready).toMatchObject({ state: 'ready', problem: '', text: grounded, original: result });
  // The model reads the project as data, and the part it rewrites.
  expect(model.requests[0]?.context).toContain(`Fact: ${factText}`);
  expect(model.requests[0]?.question).toContain(result);
  // The owner's own words take no check: the accepted text is theirs.
  expect(project?.result).toBe(`${grounded} Every engineer felt it.`);
  expect(left).toBeUndefined();
});

test('a suggestion that adds a number is refused, and the studio gets no text', async () => {
  const model = fakeModel();
  model.answer({
    json: {
      text: 'The wait for a test fell from 40 minutes to 4 after we moved tests to a remote cache.',
    },
  });
  const stored = await run(
    Effect.gen(function* () {
      yield* seed;
      yield* act(suggestWordingServer, { part: 'result', recordId: 'p1' });
      yield* runDueJobs([suggestWordings]);
      return yield* suggestion(resultId);
    }),
    model.layer,
  );
  expect(stored).toMatchObject({ state: 'failed', problem: 'ungrounded', text: '' });
});

test('a suggestion that adds a title or a technology is refused too', async () => {
  const model = fakeModel();
  model.answer(
    { json: { text: 'Led the move of tests to a remote cache, so tests got faster.' } },
    { json: { text: 'Tests got faster after we moved them to a remote Redis cache.' } },
  );
  const [lead, technology] = await run(
    Effect.gen(function* () {
      yield* seed;
      yield* act(suggestWordingServer, { part: 'result', recordId: 'p1' });
      yield* runDueJobs([suggestWordings]);
      const first = yield* suggestion(resultId);
      yield* act(suggestWordingServer, {
        part: 'result',
        recordId: 'p1',
        at: '2026-12-01T12:01:00.000Z',
      });
      yield* runDueJobs([suggestWordings]);
      return [first, yield* suggestion(resultId)];
    }),
    model.layer,
  );
  expect(lead?.problem).toBe('ungrounded');
  expect(technology?.problem).toBe('ungrounded');
});

test('with no model, the suggestion says the model is not connected', async () => {
  const stored = await run(
    Effect.gen(function* () {
      yield* seed;
      yield* act(suggestWordingServer, { part: 'result', recordId: 'p1' });
      yield* runDueJobs([suggestWordings]);
      return yield* suggestion(resultId);
    }),
  );
  expect(stored).toMatchObject({ state: 'failed', problem: 'not-connected', text: '' });
});

test('the same words come back as unchanged, and a failed call as unreadable', async () => {
  const model = fakeModel();
  model.answer({ json: { text: `  ${result} ` } }, { problem: 'busy' });
  const [same, failed] = await run(
    Effect.gen(function* () {
      yield* seed;
      yield* act(suggestWordingServer, { part: 'result', recordId: 'p1' });
      yield* runDueJobs([suggestWordings]);
      const first = yield* suggestion(resultId);
      yield* act(suggestWordingServer, {
        part: 'result',
        recordId: 'p1',
        at: '2026-12-01T12:01:00.000Z',
      });
      yield* runDueJobs([suggestWordings]);
      return [first, yield* suggestion(resultId)];
    }),
    model.layer,
  );
  expect(same?.problem).toBe('unchanged');
  expect(failed?.problem).toBe('unreadable');
});

test('an empty part is refused, and a dismissed suggestion takes nothing from its run', async () => {
  const model = fakeModel();
  model.answer({ json: { text: 'Moved tests to a remote cache.' } });
  const [refused, dismissed, project] = await run(
    Effect.gen(function* () {
      yield* seed;
      const empty = yield* act(suggestWordingServer, { part: 'learning', recordId: 'p1' });
      yield* act(suggestWordingServer, { part: 'result', recordId: 'p1' });
      yield* act(dismissSuggestionServer, { id: resultId });
      yield* runDueJobs([suggestWordings]);
      const bank = yield* readBank(yield* Database, org);
      return [empty._tag, yield* suggestion(resultId), bank.projects[0]];
    }),
    model.layer,
  );
  expect(refused).toBe('Failure');
  expect(dismissed).toBeUndefined();
  expect(project?.result).toBe(result);
});

test('an edit while the model writes leaves the suggestion stale, holding the text it was asked about', async () => {
  const model = fakeModel();
  model.answer({ json: { text: 'Moved tests to a remote cache, so tests got faster.' } });
  const stored = await run(
    Effect.gen(function* () {
      yield* seed;
      yield* act(suggestWordingServer, { part: 'result', recordId: 'p1' });
      yield* act(editProjectServer, { id: 'p1', result: 'Tests got much faster.' });
      yield* runDueJobs([suggestWordings]);
      return yield* suggestion(resultId);
    }),
    model.layer,
  );
  expect(stored).toMatchObject({ state: 'ready', original: result });
});

test("a fact takes a suggestion of its own, and its delete, or its project's, takes the suggestion", async () => {
  const model = fakeModel();
  const grounded = 'Cut the wait for a test from 40 minutes to 6.';
  model.answer({ json: { text: grounded } });
  const factId = suggestionIdOf('fact', 'f1');
  const [accepted, afterFactDelete, afterProjectDelete] = await run(
    Effect.gen(function* () {
      yield* seed;
      yield* act(suggestWordingServer, { part: 'fact', recordId: 'f1' });
      yield* runDueJobs([suggestWordings]);
      yield* act(acceptSuggestionServer, { id: factId, text: grounded });
      const bank = yield* readBank(yield* Database, org);
      yield* act(suggestWordingServer, {
        part: 'fact',
        recordId: 'f1',
        at: '2026-12-01T12:01:00.000Z',
      });
      yield* act(deleteFactServer, { id: 'f1' });
      const gone = yield* suggestion(factId);
      yield* act(suggestWordingServer, { part: 'result', recordId: 'p1' });
      yield* act(deleteProjectServer, { id: 'p1' });
      return [bank.facts[0]?.text, gone, yield* suggestion(resultId)];
    }),
    model.layer,
  );
  expect(accepted).toBe(grounded);
  expect(afterFactDelete).toBeUndefined();
  expect(afterProjectDelete).toBeUndefined();
});
