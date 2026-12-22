import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as Screened from '@repo/jobs/repo/screened';
import * as TriageDigest from '@repo/jobs/repo/triage-digest';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as Triage from '@repo/jobs/service/triage';
import * as Jobs from '@repo/jobs/testing/jobs';
import type { DecisionResult } from '@repo/model/service/decision-model';
import * as Model from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import { Clock, Effect } from 'effect';

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 18, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    return yield* log.commit(org, `triage-r2:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

test('addJobServer uses screenedKey without collateral URL deletes, empty 25h sweeps expire stale counts, and late rejects never overwrite newer keeps', async () => {
  const sharedUrl = 'https://news.ycombinator.com/item?id=555';

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const t0 = new Date(yield* Clock.currentTimeMillis);
      const earlier = new Date(t0.getTime() - 5000);
      const later25h = new Date(t0.getTime() + 25 * 60 * 60 * 1000);
      // Seed: newer keep vs older late reject on 'hn:kept-1', empty-URL 'hn:no-url', and two shared-URL rows
      yield* TriageDigest.saveScreenedAndRefreshDigest(
        db,
        org,
        [
          Screened.screenedRowOf({
            organizationId: org,
            postingKey: 'hn:kept-1',
            contentHash: 'h1',
            profileVersion: 'v1',
            decision: 'keep',
            score: 8,
            confidence: 90,
            company: 'Fresh Co',
            title: 'Staff Engineer',
            url: 'https://news.ycombinator.com/item?id=1',
            screenedAt: t0,
          }),
          Screened.screenedRowOf({
            organizationId: org,
            postingKey: 'hn:no-url',
            contentHash: 'h2',
            profileVersion: 'v1',
            decision: 'reject',
            score: 6,
            confidence: 80,
            company: 'UnsafeUrl Co',
            title: 'Backend Engineer',
            url: '',
            screenedAt: t0,
          }),
          Screened.screenedRowOf({
            organizationId: org,
            postingKey: 'hn:shared-a',
            contentHash: 'h3',
            profileVersion: 'v1',
            decision: 'reject',
            score: 6,
            confidence: 78,
            company: 'Shared One',
            title: 'Systems Engineer',
            url: sharedUrl,
            screenedAt: t0,
          }),
          Screened.screenedRowOf({
            organizationId: org,
            postingKey: 'hn:shared-b',
            contentHash: 'h4',
            profileVersion: 'v1',
            decision: 'reject',
            score: 5,
            confidence: 72,
            company: 'Shared Two',
            title: 'Platform Engineer',
            url: sharedUrl,
            screenedAt: t0,
          }),
        ],
        t0,
      );

      // P2-5: late older reject must NOT overwrite newer keep on hn:kept-1
      yield* Screened.saveScreenedBatch(db, [
        Screened.screenedRowOf({
          organizationId: org,
          postingKey: 'hn:kept-1',
          contentHash: 'h1',
          profileVersion: 'v1',
          decision: 'reject',
          score: 3,
          confidence: 60,
          company: 'Fresh Co',
          title: 'Staff Engineer',
          url: 'https://news.ycombinator.com/item?id=1',
          screenedAt: earlier,
        }),
      ]);
      const keptAfterLateReject = (yield* Screened.readScreened(db, org)).find(
        (r) => r.postingKey === 'hn:kept-1',
      );

      // P2-4: promote empty-URL item by exact screenedKey, then promote only one shared-URL item by screenedKey
      yield* act(addJobServer, {
        id: 'j-no-url',
        url: '',
        read: false,
        screenedKey: 'hn:no-url',
        company: 'UnsafeUrl Co',
        title: 'Backend Engineer',
        place: '',
        posting: '',
        at: nextAt(),
      });
      yield* act(addJobServer, {
        id: 'j-shared-a',
        url: sharedUrl,
        read: false,
        screenedKey: 'hn:shared-a',
        company: 'Shared One',
        title: 'Systems Engineer',
        place: '',
        posting: '',
        at: nextAt(),
      });
      const afterPromotions = yield* TriageDigest.findTriageDigest(db, org);
      const remainingKeys = (yield* Screened.readScreened(db, org))
        .map((r) => r.postingKey)
        .toSorted();

      // P2-5: empty sweep 25 hours later clears expired counts and closestRejected
      const expiryChanges = yield* TriageDigest.saveScreenedAndRefreshDigest(db, org, [], later25h);
      const expiredDigest = yield* TriageDigest.findTriageDigest(db, org);
      return { keptAfterLateReject, afterPromotions, remainingKeys, expiryChanges, expiredDigest };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), Model.fakeModel().layer))),
  );

  expect(result.keptAfterLateReject?.decision).toBe('keep');
  expect(result.remainingKeys).toEqual(['hn:kept-1', 'hn:shared-b']);
  expect(result.afterPromotions?.keptCount).toBe(1);
  expect(result.afterPromotions?.closestRejected.map((c) => c.postingKey)).toEqual(['hn:shared-b']);
  expect(result.expiryChanges).toHaveLength(1);
  expect(result.expiredDigest?.screenedCount).toBe(0);
  expect(result.expiredDigest?.keptCount).toBe(0);
  expect(result.expiredDigest?.rejectedCount).toBe(0);
  expect(result.expiredDigest?.closestRejected).toEqual([]);
});

test('evaluateTriage differentiates opposite company stage and work pace preferences on identical occupational signals', () => {
  const sweChoice: DecisionResult = {
    model: 'multilingual',
    usage: { inputTokens: 20, outputTokens: 0 },
    answers: {
      job_family: {
        type: 'choice',
        choice: 'software_engineering',
        confidence: 0.92,
        answerConfidence: 0.92,
        probabilities: { software_engineering: 0.92, other: 0.08 },
      },
    },
  };
  const targets = Triage.targetFamiliesOf(sweChoice);
  if (!targets) {
    throw new Error('Expected targets.');
  }
  const emptyBank: BankRecords = { roles: [], projects: [], facts: [], technologies: [] };
  const at = new Date('2026-12-18T12:00:00.000Z');
  const prefs = {
    ...Preferences.noPreferences,
    targetStages: ['early'] as const,
    workPace: 'Sustainable 40 hours per week, no crunch',
  };

  const aligned = Triage.evaluateTriage(
    sweChoice,
    targets,
    {
      title: 'Senior Software Engineer',
      posting:
        'Join our early-stage Series A startup with a sustainable 40-hour workweek and no crunch.',
    },
    emptyBank,
    at,
    prefs,
  );
  const oppositeBoth = Triage.evaluateTriage(
    sweChoice,
    targets,
    {
      title: 'Senior Software Engineer',
      posting:
        'Join our publicly traded Fortune 500 enterprise expecting 60+ hours per week and weekends required.',
    },
    emptyBank,
    at,
    prefs,
  );
  const oppositeStageOnly = Triage.evaluateTriage(
    sweChoice,
    targets,
    {
      title: 'Senior Software Engineer',
      posting: 'Join our publicly traded Fortune 500 enterprise team building backend APIs.',
    },
    emptyBank,
    at,
    prefs,
  );

  expect(aligned.score).toBe(9);
  expect(aligned.recommendation).toBe('Apply');
  expect(aligned.gaps).toEqual([]);

  expect(oppositeBoth.score).toBeLessThanOrEqual(5);
  expect(oppositeBoth.recommendation).toBe('Maybe');
  expect(oppositeBoth.gaps).toHaveLength(2);
  expect(oppositeBoth.summary).toContain('outside preferred company stage');

  expect(oppositeStageOnly.score).toBeLessThan(aligned.score);
  expect(oppositeStageOnly.recommendation).toBe('Maybe');
});

test('evaluateTriage reads negated intense pace as sustainable and handles hyphenated 40-hour vs 60-hour workweeks', () => {
  const sweChoice: DecisionResult = {
    model: 'multilingual',
    usage: { inputTokens: 20, outputTokens: 0 },
    answers: {
      job_family: {
        type: 'choice',
        choice: 'software_engineering',
        confidence: 0.75,
        answerConfidence: 0.75,
        probabilities: { software_engineering: 0.75, other: 0.25 },
      },
    },
  };
  const targets = Triage.targetFamiliesOf(sweChoice);
  if (!targets) {
    throw new Error('Expected targets.');
  }
  const emptyBank: BankRecords = { roles: [], projects: [], facts: [], technologies: [] };
  const at = new Date('2026-12-18T12:00:00.000Z');
  const prefs = { ...Preferences.noPreferences, workPace: 'Sustainable 40-hour workweek' };

  const noWeekends = Triage.evaluateTriage(
    sweChoice,
    targets,
    {
      title: 'Backend Engineer',
      posting: 'Steady engineering team with a 40-hour workweek. No weekends required.',
    },
    emptyBank,
    at,
    prefs,
  );
  expect(noWeekends.gaps).toEqual([]);
  expect(noWeekends.recommendation).toBe('Apply');
  expect(noWeekends.score).toBe(9);

  const negatedCalm = Triage.evaluateTriage(
    sweChoice,
    targets,
    {
      title: 'Backend Engineer',
      posting: 'Fast-moving org; not a 40-hour workweek.',
    },
    emptyBank,
    at,
    prefs,
  );
  expect(negatedCalm.score).toBe(8);

  const intense = Triage.evaluateTriage(
    sweChoice,
    targets,
    {
      title: 'Backend Engineer',
      posting: 'High-growth team expecting a 60-hour workweek.',
    },
    emptyBank,
    at,
    prefs,
  );
  expect(intense.gaps).toContain('Work pace signals conflict with your preferred work pace.');
  expect(intense.recommendation).toBe('Maybe');
  expect(intense.score).toBe(6);

  for (const phrase of [
    'Small startup; not a 4-day workweek.',
    'Growing team; we do not offer a 40-hour workweek.',
    'Small startup; a 4-day workweek is not offered.',
    'Growing team; a 40-hour workweek is not available.',
    'Growing team; a 40-hour workweek will not be offered.',
    'Small startup; a 4-day workweek is currently not offered.',
  ]) {
    const res = Triage.evaluateTriage(
      sweChoice,
      targets,
      { title: 'Backend Engineer', posting: phrase },
      emptyBank,
      at,
      prefs,
    );
    expect(res.score).toBe(8);
    expect(res.gaps).toEqual([]);
  }

  for (const targetStages of [['seed', 'early'], ['early'], ['growth'], ['public']] as const) {
    const localPrefs = { ...Preferences.noPreferences, targetStages: [...targetStages] };
    for (const phrase of [
      'We are not a public company.',
      'Not a publicly traded Fortune 500 enterprise.',
      'Not a seed, Series A, or public company.',
      'Not a seed, Series A or public company.',
      'Not a seed, Series A or public company as some have reported.',
      'Not a seed, Series A or public company (as some have reported).',
      'Not a seed, Series A or public company that has gone public.',
      'Not a seed, Series A or public company whose founders have gone public.',
      'Not a seed, Series A or public company you have heard of.',
      'Not a seed, Series A or public company our customers have heard of.',
      'Not a seed, Series A, public company our customers have heard of.',
      'Not a seed, Series A, public company customers have heard of.',
      'Not a seed, Series A, public company family members have heard of.',
      'Not a seed, Series A, public company Emily has heard of.',
      'Not a seed, Series A, public company Emily or I have heard of.',
      'Not seed, Series A, public.',
      'Early-stage startup is not what we are.',
    ]) {
      const res = Triage.evaluateTriage(
        sweChoice,
        targets,
        { title: 'Backend Engineer', posting: phrase },
        emptyBank,
        at,
        localPrefs,
      );
      expect(res.score).toBe(8);
      expect(res.gaps).toEqual([]);
    }
  }
  const mixedSeriesC = Triage.evaluateTriage(
    sweChoice,
    targets,
    {
      title: 'Backend Engineer',
      posting: 'Not a seed, Series A or public company, we are Series C.',
    },
    emptyBank,
    at,
    { ...Preferences.noPreferences, targetStages: ['growth'] },
  );
  expect(mixedSeriesC.score).toBe(9);
  expect(mixedSeriesC.gaps).toEqual([]);
  const commaSpliceSeriesC = Triage.evaluateTriage(
    sweChoice,
    targets,
    {
      title: 'Backend Engineer',
      posting: 'Not a seed, Series C is our stage.',
    },
    emptyBank,
    at,
    { ...Preferences.noPreferences, targetStages: ['growth'] },
  );
  expect(commaSpliceSeriesC.score).toBe(9);
  expect(commaSpliceSeriesC.gaps).toEqual([]);
});
