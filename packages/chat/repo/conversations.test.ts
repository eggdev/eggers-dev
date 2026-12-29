import { expect, test } from 'bun:test';

import * as Conversations from '@repo/chat/repo/conversations';
import { ChatTest } from '@repo/chat/testing/chat';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

const run = <A, E>(effect: Effect.Effect<A, E, SyncDb.Database>) =>
  Effect.runPromise(effect.pipe(Effect.provide(ChatTest())));

test('listPublicTurns computes summary counts, filters, sinceMs, limit, and tenant isolation', async () => {
  const now = 1_800_000_000_000;
  const eightDaysAgo = now - 8 * 24 * 60 * 60 * 1000;
  const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
  const oneHourAgo = now - 60 * 60 * 1000;
  const result = await run(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Conversations.recordPublicTurn(db, {
        id: 't-old',
        organizationId: 'org-a',
        visitor: 'aaaaaa111111',
        askedAt: eightDaysAgo,
        turnIndex: 0,
        question: 'Old question?',
        answer: 'Old answer.',
        known: true,
        fitVerdict: '',
        latencyMs: 650,
        status: 'answered',
      });
      yield* Conversations.recordPublicTurn(db, {
        id: 't-unanswered',
        organizationId: 'org-a',
        visitor: 'bbbbbb222222',
        askedAt: twoDaysAgo,
        turnIndex: 1,
        question: 'What is your compensation target?',
        answer: 'I have not shared that. Ask me directly.',
        known: false,
        fitVerdict: '',
        latencyMs: 1200,
        status: 'answered',
      });
      yield* Conversations.recordPublicTurn(db, {
        id: 't-fit',
        organizationId: 'org-a',
        visitor: 'aaaaaa111111',
        askedAt: oneHourAgo,
        turnIndex: 0,
        question: 'Staff Platform Engineer JD...',
        answer: 'Strong fit.\n\nMatched systems work.',
        known: true,
        fitVerdict: 'strong',
        latencyMs: 2400,
        status: 'answered',
      });
      yield* Conversations.recordPublicTurn(db, {
        id: 't-failed',
        organizationId: 'org-a',
        visitor: 'cccccc333333',
        askedAt: now,
        turnIndex: 2,
        question: 'Tell me about observability.',
        answer: '',
        known: false,
        fitVerdict: '',
        latencyMs: 5000,
        status: 'failed',
      });
      yield* Conversations.recordPublicTurn(db, {
        id: 't-other-org',
        organizationId: 'org-b',
        visitor: 'dddddd444444',
        askedAt: now,
        turnIndex: 0,
        question: 'Other org question',
        answer: 'Other org answer',
        known: true,
        fitVerdict: 'partial',
        latencyMs: 900,
        status: 'answered',
      });

      return {
        all: yield* Conversations.listPublicTurns(db, 'org-a', {}, now),
        unanswered: yield* Conversations.listPublicTurns(
          db,
          'org-a',
          { filter: 'unanswered' },
          now,
        ),
        fitChecks: yield* Conversations.listPublicTurns(db, 'org-a', { filter: 'fit-checks' }, now),
        since: yield* Conversations.listPublicTurns(db, 'org-a', { sinceMs: oneHourAgo }, now),
        limited: yield* Conversations.listPublicTurns(db, 'org-a', { limit: 2 }, now),
      };
    }),
  );

  expect(result.all.summary).toEqual({
    total: 4,
    last7Days: 3,
    unanswered: 1,
    fitChecks: 1,
    uniqueVisitors: 3,
  });
  expect(result.all.turns.map((turn) => turn.id)).toEqual([
    't-failed',
    't-fit',
    't-unanswered',
    't-old',
  ]);
  expect(result.all.turns[1]).toMatchObject({
    visitorLabel: 'aaaaaa',
    fitVerdict: 'strong',
    known: true,
    latencyMs: 2400,
    status: 'answered',
  });
  expect(result.unanswered.turns.map((turn) => turn.id)).toEqual(['t-unanswered']);
  expect(result.fitChecks.turns.map((turn) => turn.id)).toEqual(['t-fit']);
  expect(result.since.turns.map((turn) => turn.id)).toEqual(['t-failed', 't-fit']);
  expect(result.limited.turns.map((turn) => turn.id)).toEqual(['t-failed', 't-fit']);
});

test('recordPublicTurn prunes rows beyond the newest 500 per organization', async () => {
  const totalInserted = Conversations.maxStoredTurns + 5;
  const result = await run(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Conversations.recordPublicTurn(db, {
        id: 'other-org-keep',
        organizationId: 'org-other',
        visitor: 'ffffff999999',
        askedAt: 100,
        turnIndex: 0,
        question: 'Keep me',
        answer: 'Kept',
        known: true,
        fitVerdict: '',
        latencyMs: 100,
        status: 'answered',
      });
      for (let i = 0; i < totalInserted; i++) {
        yield* Conversations.recordPublicTurn(db, {
          id: `turn-${i}`,
          organizationId: 'org-cap',
          visitor: 'abcdef123456',
          askedAt: 1000 + i,
          turnIndex: 0,
          question: `Question ${i}`,
          answer: `Answer ${i}`,
          known: true,
          fitVerdict: '',
          latencyMs: 100,
          status: 'answered',
        });
      }
      const capped = yield* Conversations.listPublicTurns(
        db,
        'org-cap',
        { limit: 200 },
        1000 + totalInserted,
      );
      const oldest = yield* db.unsafe<{ readonly id: string }>(
        'SELECT id FROM public_chat_turns WHERE organization_id = ? ORDER BY asked_at ASC LIMIT 1',
        ['org-cap'],
      );
      const other = yield* Conversations.listPublicTurns(db, 'org-other', {}, 1000 + totalInserted);
      return { capped, oldestId: oldest[0]?.id, other };
    }),
  );

  expect(result.capped.summary.total).toBe(Conversations.maxStoredTurns);
  expect(result.capped.turns).toHaveLength(200);
  expect(result.capped.turns[0]?.id).toBe(`turn-${totalInserted - 1}`);
  expect(result.oldestId).toBe('turn-5');
  expect(result.other.summary.total).toBe(1);
});
