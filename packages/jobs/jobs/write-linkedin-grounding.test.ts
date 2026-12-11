import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { linkedinLimits } from '@repo/jobs/contract/linkedin';
import { linkedInEditSources, linkedInTextProblem } from '@repo/jobs/contract/linkedin-sources';
import { writeLinkedIn } from '@repo/jobs/jobs/write-linkedin';
import { linkedInRecordsOf } from '@repo/jobs/service/linkedin-records';
import {
  act,
  addFact,
  entry,
  fact,
  headline,
  mark,
  org,
  pitch,
  project,
  read,
  linkedInTest,
  seed,
  write,
} from '@repo/jobs/testing/linkedin';
import { fakeModel } from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

const runJobs = runDueJobs([writeLinkedIn]);

test('only public sources reach the writer, and the repair and fallback keep unsupported claims out', async () => {
  const model = fakeModel();
  const badEntry = {
    json: {
      ...entry.json,
      bullets: ['Cut payment delays by 999 percent from HiddenEmployer.'],
    },
  };
  model.answer(
    badEntry,
    badEntry,
    { json: { headline: 'Principal Consultant', about: 'I use Kubernetes.' } },
    { json: { headline: 'Principal Consultant', about: 'I use Kubernetes.' } },
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed;
      yield* addFact('hidden', 'queue', 'Worked on HiddenFact.');
      yield* mark('fact', 'f-hidden');
      yield* act(addRoleServer, { id: 'r-hidden', employer: 'HiddenEmployer', private: true });
      yield* act(addRoleServer, { id: 'r-omit', employer: 'ExcludedEmployer', resumeRole: 'omit' });
      yield* project('omitted', 'r-omit', 'ExcludedProject');
      yield* addFact('omitted', 'omitted', 'Shipped the ExcludedProject.');
      yield* project('child', 'r-hidden', 'HiddenChild');
      yield* addFact('child', 'child', 'Launched HiddenChild.');
      yield* project('private', 'r-queue', 'HiddenProject', true);
      yield* addFact('private', 'private', 'Launched HiddenProject.');
      yield* act(addTechnologyServer, {
        projectId: 'p-private',
        name: 'Kubernetes',
        key: 'kubernetes',
      });
      yield* act(addEducationServer, {
        id: 'hidden-school',
        school: 'HiddenSchool',
        private: true,
      });
      yield* act(addCertificationServer, {
        id: 'hidden-cert',
        name: 'HiddenCredential',
        private: true,
      });
      yield* act(addCertificationServer, { id: 'open-cert', name: 'Open Credential' });
      yield* write;
      yield* runJobs;
      return yield* read;
    }).pipe(Effect.provide(linkedInTest(model.layer))),
  );
  expect(result).toMatchObject({
    state: 'ready',
    headline,
    about: pitch,
    entries: [{ text: `• ${fact}`, roleId: 'r-queue', factIds: ['f-queue'] }],
  });
  expect(model.requests).toHaveLength(4);
  expect(model.requests[1]?.question).toContain('999%');
  expect(model.requests[2]?.question).toContain('Open Credential');
  expect(model.requests[3]?.question).toContain('Principal');
  // Repairs share the public evidence; the rejection can name the unsupported token.
  const sources = model.requests
    .slice(0, 3)
    .map(({ question }) => question)
    .join('\n');
  for (const marker of ['Hidden', 'Excluded', 'Kubernetes']) {
    expect(sources).not.toContain(marker);
    expect(JSON.stringify(result)).not.toContain(marker);
  }
});

test('refused entry drafts fall back to whole claims within the character limit', async () => {
  const model = fakeModel();
  model.answer(
    { problem: 'refused' },
    { problem: 'refused' },
    { problem: 'refused' },
    { problem: 'refused' },
  );
  const texts = [
    'a'.repeat(500),
    'b'.repeat(500),
    'c'.repeat(500),
    'd'.repeat(488),
    `${'e'.repeat(20)}. ${'f'.repeat(30)}`,
  ];
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, { id: 'r-queue', title: headline, employer: 'Quillfeather' });
      yield* project('queue', 'r-queue');
      for (const [index, text] of texts.entries()) {
        yield* addFact(String(index), 'queue', text);
      }
      yield* write;
      expect(yield* runJobs).toBe(1);
      return yield* read;
    }).pipe(Effect.provide(linkedInTest(model.layer))),
  );
  expect(result).toMatchObject({ state: 'ready', problem: '' });
  const [first] = result?.entries ?? [];
  expect(first?.text).toBe(
    texts
      .slice(0, 4)
      .map((text) => `• ${text}`)
      .join('\n'),
  );
  expect(first?.text.length).toBeLessThanOrEqual(linkedinLimits.entry);
  expect(model.requests).toHaveLength(4);
});

test('the summary cannot use terms grounded only in the generated entry', async () => {
  const model = fakeModel();
  const title = 'Software Engineer';
  const overview = 'Engineering reliable payment systems at Quillfeather.';
  const ungrounded = {
    json: {
      headline: `${title} | Engineering & Payment Systems`,
      about: 'I cut payment delays.\nI work at Quillfeather.\nI build tools.',
    },
  };
  model.answer({ json: { ...entry.json, overview } }, ungrounded, ungrounded);
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, { id: 'r-queue', title, employer: 'Quillfeather' });
      yield* act(editProfileServer, { headline: title, pitch });
      yield* project('queue', 'r-queue');
      yield* addFact('queue', 'queue', fact);
      yield* write;
      yield* runJobs;
      const ready = yield* read;
      expect(ready).toMatchObject({
        state: 'ready',
        headline: title,
        about: pitch,
        entries: [{ text: `${overview}\n• ${fact}` }],
      });
      const { bank, profile } = yield* linkedInRecordsOf(yield* Database, org);
      const { sources } = linkedInEditSources(bank, profile);
      expect(linkedInTextProblem('headline', ready?.headline ?? '', sources)).toBeUndefined();
      expect(linkedInTextProblem('about', ready?.about ?? '', sources)).toBeUndefined();
    }).pipe(Effect.provide(linkedInTest(model.layer))),
  );
  expect(model.requests).toHaveLength(3);
  expect(model.requests[2]?.question).toContain('“Engineering” is not in the facts');
});
