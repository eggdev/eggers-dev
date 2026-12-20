import { expect, test } from 'bun:test';

import type { BankTree } from '@repo/bank/contract/tree';
import { noPreferences } from '@repo/jobs/contract/preferences';
import type { TriageDigest } from '@repo/jobs/contract/triage-digest';
import { emptyProfile } from '@repo/profile/contract/profile';

import { answerOf } from '@/lib/studio/ask-studio-chat';
import { buildInterviewContext, applyStudioUpdates } from '@/lib/studio/home-interview';
import { newJobsReply } from '@/lib/studio/home-jobs';

const at = '2026-12-16T10:00:00.000Z';

const sampleBank: BankTree = {
  roles: [
    {
      role: {
        id: 'r1',
        employer: 'Acme',
        title: 'Backend Engineer',
        start: '2022-01',
        end: '',
        private: false,
        createdAt: at,
        updatedAt: at,
      },
      projects: [
        {
          project: {
            id: 'p1',
            roleId: 'r1',
            name: 'Queue Worker',
            context: '',
            action: 'Helped build a worker',
            result: 'Made it faster',
            learning: 'Queues scale',
            private: false,
            createdAt: at,
            updatedAt: at,
          },
          facts: [
            {
              id: 'f1',
              projectId: 'p1',
              text: 'Helped maintain queue workers.',
              private: false,
              createdAt: at,
              updatedAt: at,
            },
          ],
        },
      ],
    },
  ],
  outside: [],
};

test('buildInterviewContext surfaces missing howIWork, career direction, and bank coach gaps', () => {
  const ctx = buildInterviewContext(sampleBank, emptyProfile(at), noPreferences);
  expect(ctx.coachGaps.some((g) => g.includes('How I work'))).toBe(true);
  expect(ctx.coachGaps.some((g) => g.includes('target problems'))).toBe(true);
  expect(ctx.coachGaps.some((g) => g.includes('Backend Engineer at Acme'))).toBe(true);
  expect(ctx.coachGaps.some((g) => g.includes('Queue Worker'))).toBe(true);
  expect(ctx.profileContext).toContain('How I work: (not set)');
});

test('applyStudioUpdates writes profile howIWork and career-direction preferences cleanly', () => {
  const savedProfile: Array<unknown> = [];
  const savedPrefs: Array<unknown> = [];
  const lines = applyStudioUpdates(
    {
      howIWork: 'I test critical paths first.',
      targetProblems: 'High-throughput storage',
      targetStages: ['early', 'growth'],
      priorities: ['work', 'balance'],
    },
    {
      editProfile: (input) => {
        savedProfile.push(input);
        return 'tx-1';
      },
      editPreferences: (input) => {
        savedPrefs.push(input);
        return 'tx-2';
      },
    },
  );
  expect(savedProfile).toEqual([{ howIWork: 'I test critical paths first.' }]);
  expect(savedPrefs).toEqual([
    {
      targetProblems: 'High-throughput storage',
      targetStages: ['early', 'growth'],
      priorities: ['work', 'balance'],
    },
  ]);
  expect(lines).toEqual([
    'Updated How I work: I test critical paths first.',
    'Saved target problems: High-throughput storage',
    'Saved target stages: Early stage (Series A–B), Growth stage (Series C+)',
    'Saved ranked priorities: 1. The work & problems, 2. Work-life balance & time',
  ]);
});

test('answerOf validates and preserves updates while filtering invalid enum entries', () => {
  const parsed = answerOf({
    reply: 'Noted.',
    add: [],
    correct: [],
    job: null,
    updates: {
      howIWork: '  I write crisp code. ',
      targetStages: ['seed', 'bogus'],
      priorities: ['money', 'invalid', 'money'],
    },
  });
  expect(parsed).toEqual({
    reply: 'Noted.',
    add: [],
    correct: [],
    job: null,
    updates: {
      howIWork: 'I write crisp code.',
      targetStages: ['seed'],
      priorities: ['money'],
    },
  });
});

test('newJobsReply appends rolling 24h triage digest pulse even when zero jobs landed at Found', () => {
  const digest: TriageDigest = {
    id: 'digest',
    windowHours: 24,
    screenedCount: 14,
    keptCount: 3,
    rejectedCount: 10,
    spamCount: 1,
    closestRejected: [],
    updatedAt: at,
  };
  const reply = newJobsReply([], new Map(), digest);
  expect(reply.points).toEqual([
    'Last 24h triage: 14 screened · 3 kept · 10 filtered · 1 blocked spam.',
  ]);
});
