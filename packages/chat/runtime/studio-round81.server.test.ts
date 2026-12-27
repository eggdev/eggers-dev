import { expect, test } from 'bun:test';

import * as StudioMetricHash from '@repo/chat/service/studio-metric-hash';
import * as StudioMetricIndex from '@repo/chat/service/studio-metric-index';
import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';
import type { GroupedOccurrence } from '@repo/jobs/contract/prep-grounding-tails';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'live-abroad-half-each-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad half of each year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-every-two-months',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad every two months.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-every-three-weeks',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad every three weeks.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-part-each-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad part of each year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-six-months-annually',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad six months annually.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-off-grid-half-each-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live off-grid half of each year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-remotely-hosted-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live remotely hosted demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-on-site-weekly-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site weekly demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'motion-to-or-slightly-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or slightly above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-to-or-just-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or just above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-to-or-well-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or well above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-to-or-even-higher-than',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or even higher than 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
];

test('Round-81 checkedAnswer and live HTTP enforce live durations, NPs, and adverbial bounds', async () => {
  await assertStudioCases(cases);
});

test('Round-81 chat stemFreq and countCache stay exact for overlapping own and extra stems', () => {
  const extraTail = new Set(globalThis.Array.from({ length: 65 }, (_x, i) => `tail${i}`));
  const overlap = 'tail0';
  const makeOcc = (i: number): GroupedOccurrence => ({
    digits: String(1000 + i),
    plus: false,
    rel: '',
    aliasPairs: [],
    nounPairs: [],
    subjectStems: new Set([overlap]),
    tailStems: new Set(),
    extraTail,
    groupId: 0,
  });
  const occs = globalThis.Array.from({ length: 65 }, (_x, i) => makeOcc(i));
  const hashState = StudioMetricHash.createChatExactHashState();
  const scope = StudioMetricIndex.collectChatCandStemScope(occs);
  const index = StudioMetricIndex.indexUniqueChatSources(occs, scope, hashState);
  expect(index.stemFreq.get(overlap)).toBe(65);
  const cand = {
    digits: '1000',
    plus: false,
    rel: '',
    aliasPairs: [],
    nounPairs: [],
    subjectStems: new Set([overlap]),
    tailStems: new Set<string>(),
    groupId: 0,
  };
  const info = StudioMetricHash.chatCandMatchInfoOf(
    cand,
    scope.candAllStems,
    hashState,
    StudioMetricHash.createChatCandMatchCache(),
  );
  const bucket = StudioMetricHash.bucketForChatCandidate(
    cand,
    info,
    scope.candAllStems,
    index,
    new Map(),
  );
  expect(bucket.length).toBe(1);
  expect(index.countCache.get(`1000\0${overlap}`)).toBe(1);
});
