import { expect, test } from 'bun:test';

import type { Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { BankRecords } from '@repo/bank/contract/public';
import * as Linkedin from '@repo/jobs/contract/linkedin';
import * as LinkedinSources from '@repo/jobs/contract/linkedin-sources';
import { writeLinkedInCopy } from '@repo/jobs/service/linkedin';
import * as Model2 from '@repo/model/service/model';
import { Effect, Layer, Option, Stream } from 'effect';

const at = '2026-12-11T00:00:00Z';
const stamp = { private: false, createdAt: at, updatedAt: at };
const role = (id: string, start: string, extra: Partial<Role> = {}): Role => ({
  id,
  start,
  end: '',
  title: 'Engineer',
  employer: id,
  website: '',
  ...stamp,
  ...extra,
});
const project = (owner: Role): Project => ({
  id: `p-${owner.id}`,
  roleId: owner.id,
  name: 'Queue',
  context: '',
  action: '',
  result: '',
  learning: '',
  ...stamp,
});
const technology = {
  projectId: 'p-current',
  name: 'Kubernetes',
  key: 'kubernetes',
  id: 'private-tech',
  source: 'owner',
  status: 'confirmed',
  evidence: '',
  ...stamp,
  // Existing technologies inherit project visibility. A technology carrying a private mark is also excluded.
  private: true,
} satisfies ProjectTechnology & { private: boolean };

test('role calls are bounded, keep jobs before side projects, omit private sources and repair the failed section', async () => {
  const roles = [
    role('side', '2026-07', { kind: 'side' }),
    role('older', '2020-01', { end: '2024-01' }),
    role('current', '2024-02'),
    role('blank-side', '2026-09', { kind: 'side' }),
    role('omitted', '2024-04', { resumeRole: 'omit' }),
    role('hidden', '2024-04', { private: true }),
  ];
  const projects = roles.map(project);
  const bank: BankRecords = {
    roles,
    projects,
    technologies: [technology],
    education: [],
    certifications: [],
    facts: projects
      .filter(({ roleId }) => roleId !== 'blank-side')
      .map(({ id }) => ({
        ...stamp,
        id: `f-${id}`,
        projectId: id,
        text: 'Built a queue.',
      })),
  };
  expect(LinkedinSources.linkedInBankOf(bank).technologies).toEqual([]);
  const requests: string[] = [];
  const model = Layer.succeed(Model2.Model)({
    connected: true,
    chat: () => Stream.empty,
    ask: (request) =>
      Effect.sync(() => {
        requests.push(request.question);
        const working = request.question.includes('first-person About');
        const repaired = request.question.includes('Rewrite the answer');
        const factId = /"id":"(f-[^"]+)"/u.exec(request.question)?.[1];
        const response = working
          ? {
              headline: repaired ? 'Engineer' : 'x'.repeat(Linkedin.linkedinLimits.headline + 1),
              about: 'I build queues.\nI work on payments.\nI like reliable tools.',
            }
          : {
              overview: 'I build queues.',
              bullets: [
                factId === 'f-p-current' && !repaired
                  ? 'x'.repeat(Linkedin.linkedinLimits.entry)
                  : 'Built a queue.',
              ],
              factIds: [factId],
            };
        const output = Option.getOrThrow(request.decode(response));
        return {
          output,
          usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
        };
      }),
  });
  const copy = await Effect.runPromise(
    writeLinkedInCopy(bank, {
      headline: 'Engineer',
      pitch: 'I work on payments and I like reliable tools.',
    }).pipe(Effect.provide(model)),
  );
  expect(copy.entries.map(({ roleId }) => roleId)).toEqual(['current', 'older', 'side']);
  expect(copy.entries.every(({ text }) => text === 'I build queues.\n• Built a queue.')).toBe(true);
  expect(copy.headline).toBe('Engineer');
  expect(copy.about).toContain('I work on payments.');
  expect(requests).toHaveLength(6);
  const repairs = requests.filter((prompt) => prompt.includes('Rewrite the answer'));
  expect(repairs).toHaveLength(2);
  expect(repairs[0]).toContain('2,000 characters');
  expect(repairs[1]).toContain('220 characters');
  for (const prompt of requests) {
    for (const ignored of ['Kubernetes', 'omitted', 'hidden', 'blank-side']) {
      expect(prompt).not.toContain(ignored);
    }
  }
});

test('LinkedIn generation rejects upgrading an award nomination into a win', async () => {
  const appRole = role('alpha', '2022-03', { end: '2024-10', employer: 'Alpha Corp' });
  const appProject = project(appRole);
  const bank: BankRecords = {
    roles: [appRole],
    projects: [appProject],
    technologies: [],
    education: [],
    certifications: [],
    facts: [
      {
        ...stamp,
        id: 'f-award',
        projectId: appProject.id,
        text: 'Credited Software Engineer on the Sports Emmy–nominated Comet App.',
      },
    ],
  };
  const requests: string[] = [];
  const model = Layer.succeed(Model2.Model)({
    connected: true,
    chat: () => Stream.empty,
    ask: (request) =>
      Effect.sync(() => {
        requests.push(request.question);
        const isSummary = request.question.includes('first-person About');
        const repaired = request.question.includes('Rewrite the answer');
        const response = isSummary
          ? {
              headline: 'Senior Software Engineer',
              about:
                'I build consumer platforms.\nI care about reliable systems.\nI ship clear tools.',
            }
          : {
              overview: 'Worked on consumer apps at Alpha Corp.',
              bullets: [
                repaired
                  ? 'Credited Software Engineer on the Sports Emmy–nominated Comet App.'
                  : 'Built an Emmy-winning Comet App.',
              ],
              factIds: ['f-award'],
            };
        return {
          output: Option.getOrThrow(request.decode(response)),
          usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
        };
      }),
  });
  const copy = await Effect.runPromise(
    writeLinkedInCopy(bank, { headline: 'Engineer', pitch: 'I build consumer platforms.' }).pipe(
      Effect.provide(model),
    ),
  );
  expect(requests.some((prompt) => prompt.includes('do not say this award was won'))).toBe(true);
  expect(copy.entries[0]?.text).not.toContain('Emmy-winning');
  expect(copy.entries[0]?.text).toContain('Sports Emmy–nominated');
});

test.each(['headline', 'about'])(
  'LinkedIn repairs an entry and the %s while keeping names from the bank',
  async (section) => {
    const owner = role('current', '2024-02', { employer: 'Delve' });
    const queue = { ...project(owner), name: 'Elevate' };
    const bank: BankRecords = {
      roles: [owner],
      projects: [queue],
      facts: [
        {
          ...stamp,
          id: 'f-queue',
          projectId: queue.id,
          text: 'Built a queue for Elevate at Delve.',
        },
      ],
      technologies: [],
      education: [],
      certifications: [],
    };
    const questions: string[] = [];
    const headline = 'Engineer at Delve';
    const about = 'I built a queue for Elevate.\nI work at Delve.\nI build release tools.';
    const model = Layer.succeed(Model2.Model)({
      connected: true,
      chat: () => Stream.empty,
      ask: (request) =>
        Effect.sync(() => {
          questions.push(request.question);
          const repairing = request.question.includes('Rewrite the answer');
          const response = request.question.includes('first-person About')
            ? {
                headline:
                  !repairing && section === 'headline' ? 'Engineer at Delve — Elevate' : headline,
                about:
                  !repairing && section === 'about'
                    ? 'I built not just a queue but a tool for releases.\nI work at Delve.\nI build release tools.'
                    : about,
              }
            : {
                overview: 'I work at Delve.',
                bullets: [
                  repairing
                    ? 'Built a queue for Elevate at Delve.'
                    : 'Built a seamless queue at Delve.',
                ],
                factIds: ['f-queue'],
              };
          return {
            output: Option.getOrThrow(request.decode(response)),
            usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
          };
        }),
    });
    const copy = await Effect.runPromise(
      writeLinkedInCopy(bank, { headline, pitch: about }).pipe(Effect.provide(model)),
    );
    expect(questions).toHaveLength(4);
    expect(questions[1]).toContain('Replace “seamless”');
    expect(questions[3]).toContain(
      section === 'headline' ? 'comma or period' : 'State the point directly',
    );
    expect(copy).toEqual({
      headline,
      about,
      entries: [
        {
          roleId: owner.id,
          text: 'I work at Delve.\n• Built a queue for Elevate at Delve.',
          factIds: ['f-queue'],
        },
      ],
    });
  },
);

test.each(['• Built a queue.', 'Highlights:', 'Core stack: Queue'])(
  'LinkedIn About prompt applies Primacy, Rule of Three, and Recency and repairs a draft ending in %s',
  async (badClosing) => {
    const owner = role('current', '2024-02', { employer: 'Quillfeather' });
    const queue = project(owner);
    const bank: BankRecords = {
      roles: [owner],
      projects: [queue],
      facts: [
        {
          ...stamp,
          id: 'f-queue',
          projectId: queue.id,
          text: 'Built a queue at Quillfeather.',
        },
      ],
      technologies: [],
      education: [],
      certifications: [],
    };
    const headline = 'Engineer at Quillfeather';
    const repairedAbout =
      'I build queues at Quillfeather.\nI cut queue delays in production.\nI ship tools for teams.\n\nNext, I want to build reliable queue systems.';
    const questions: string[] = [];
    const model = Layer.succeed(Model2.Model)({
      connected: true,
      chat: () => Stream.empty,
      ask: (request) =>
        Effect.sync(() => {
          questions.push(request.question);
          const repairing = request.question.includes('Rewrite the answer');
          const response = request.question.includes('first-person About')
            ? {
                headline,
                about: repairing
                  ? repairedAbout
                  : `I build queues at Quillfeather.\nI cut queue delays in production.\nI ship tools for teams.\n\n${badClosing}`,
              }
            : {
                overview: 'I work at Quillfeather.',
                bullets: ['Built a queue at Quillfeather.'],
                factIds: ['f-queue'],
              };
          return {
            output: Option.getOrThrow(request.decode(response)),
            usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
          };
        }),
    });
    const copy = await Effect.runPromise(
      writeLinkedInCopy(bank, {
        headline,
        pitch: 'I cut queue delays in production and ship reliable queue tools for teams.',
      }).pipe(Effect.provide(model)),
    );
    expect(questions).toHaveLength(3);
    const summaryPrompt = questions[1] ?? '';
    expect(summaryPrompt).toContain('Primacy:');
    expect(summaryPrompt).toContain('at most 3 concrete proof pillars');
    expect(summaryPrompt).toContain('never pad sentences with 3-adjective lists');
    expect(summaryPrompt).toContain('Recency:');
    expect(questions[2]).toContain('plain closing line');
    expect(copy.about).toBe(repairedAbout);
  },
);
