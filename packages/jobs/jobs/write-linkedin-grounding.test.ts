import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import * as Linkedin from '@repo/jobs/contract/linkedin';
import * as LinkedinSources from '@repo/jobs/contract/linkedin-sources';
import * as WriteLinkedin from '@repo/jobs/jobs/write-linkedin';
import { linkedInRecordsOf } from '@repo/jobs/service/linkedin-records';
import * as Linkedin2 from '@repo/jobs/testing/linkedin';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';

const runJobs = JobRunnerServer.runDueJobs([WriteLinkedin.writeLinkedIn]);

test('only public sources reach the writer, and the repair and fallback keep unsupported claims out', async () => {
  const model = Model.fakeModel();
  const badEntry = {
    json: {
      ...Linkedin2.entry.json,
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
      yield* Linkedin2.seed;
      yield* Linkedin2.addFact('hidden', 'queue', 'Worked on HiddenFact.');
      yield* Linkedin2.mark('fact', 'f-hidden');
      yield* Linkedin2.act(addRoleServer, {
        id: 'r-hidden',
        employer: 'HiddenEmployer',
        private: true,
      });
      yield* Linkedin2.act(addRoleServer, {
        id: 'r-omit',
        employer: 'ExcludedEmployer',
        resumeRole: 'omit',
      });
      yield* Linkedin2.project('omitted', 'r-omit', 'ExcludedProject');
      yield* Linkedin2.addFact('omitted', 'omitted', 'Shipped the ExcludedProject.');
      yield* Linkedin2.project('child', 'r-hidden', 'HiddenChild');
      yield* Linkedin2.addFact('child', 'child', 'Launched HiddenChild.');
      yield* Linkedin2.project('private', 'r-queue', 'HiddenProject', true);
      yield* Linkedin2.addFact('private', 'private', 'Launched HiddenProject.');
      yield* Linkedin2.act(addTechnologyServer, {
        projectId: 'p-private',
        name: 'Kubernetes',
        key: 'kubernetes',
      });
      yield* Linkedin2.act(addEducationServer, {
        id: 'hidden-school',
        school: 'HiddenSchool',
        private: true,
      });
      yield* Linkedin2.act(addCertificationServer, {
        id: 'hidden-cert',
        name: 'HiddenCredential',
        private: true,
      });
      yield* Linkedin2.act(addCertificationServer, { id: 'open-cert', name: 'Open Credential' });
      yield* Linkedin2.write;
      yield* runJobs;
      return yield* Linkedin2.read;
    }).pipe(Effect.provide(Linkedin2.linkedInTest(model.layer))),
  );
  expect(result).toMatchObject({
    state: 'ready',
    headline: Linkedin2.headline,
    about: Linkedin2.pitch,
    entries: [{ text: `• ${Linkedin2.fact}`, roleId: 'r-queue', factIds: ['f-queue'] }],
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
  const model = Model.fakeModel();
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
      yield* Linkedin2.act(addRoleServer, {
        id: 'r-queue',
        title: Linkedin2.headline,
        employer: 'Quillfeather',
      });
      yield* Linkedin2.project('queue', 'r-queue');
      for (const [index, text] of texts.entries()) {
        yield* Linkedin2.addFact(String(index), 'queue', text);
      }
      yield* Linkedin2.write;
      expect(yield* runJobs).toBe(1);
      return yield* Linkedin2.read;
    }).pipe(Effect.provide(Linkedin2.linkedInTest(model.layer))),
  );
  expect(result).toMatchObject({ state: 'ready', problem: '' });
  const [first] = result?.entries ?? [];
  expect(first?.text).toBe(
    texts
      .slice(0, 4)
      .map((text) => `• ${text}`)
      .join('\n'),
  );
  expect(first?.text.length).toBeLessThanOrEqual(Linkedin.linkedinLimits.entry);
  expect(model.requests).toHaveLength(4);
});

test('the summary cannot use terms grounded only in the generated entry', async () => {
  const model = Model.fakeModel();
  const title = 'Software Engineer';
  const overview = 'Engineering reliable payment systems at Quillfeather.';
  const ungrounded = {
    json: {
      headline: `${title} | Engineering & Payment Systems`,
      about: 'I cut payment delays.\nI work at Quillfeather.\nI build tools.',
    },
  };
  model.answer({ json: { ...Linkedin2.entry.json, overview } }, ungrounded, ungrounded);
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* Linkedin2.act(addRoleServer, { id: 'r-queue', title, employer: 'Quillfeather' });
      yield* Linkedin2.act(editProfileServer, { headline: title, pitch: Linkedin2.pitch });
      yield* Linkedin2.project('queue', 'r-queue');
      yield* Linkedin2.addFact('queue', 'queue', Linkedin2.fact);
      yield* Linkedin2.write;
      yield* runJobs;
      const ready = yield* Linkedin2.read;
      expect(ready).toMatchObject({
        state: 'ready',
        headline: title,
        about: Linkedin2.pitch,
        entries: [{ text: `${overview}\n• ${Linkedin2.fact}` }],
      });
      const { bank, profile } = yield* linkedInRecordsOf(yield* Database2.Database, Linkedin2.org);
      const { sources } = LinkedinSources.linkedInEditSources(bank, profile);
      expect(
        LinkedinSources.linkedInTextProblem('headline', ready?.headline ?? '', sources),
      ).toBeUndefined();
      expect(
        LinkedinSources.linkedInTextProblem('about', ready?.about ?? '', sources),
      ).toBeUndefined();
    }).pipe(Effect.provide(Linkedin2.linkedInTest(model.layer))),
  );
  expect(model.requests).toHaveLength(3);
  expect(model.requests[2]?.question).toContain('“Engineering” is not in the facts');
});
