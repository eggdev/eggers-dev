import { expect, test } from 'bun:test';

import * as Pangram from '@repo/jobs/service/pangram';
import { Effect, Result } from 'effect';

test('pangramClientOf checkBulk submits batches, polls /bulk/{id}, reads /bulk/{id}/results, and fails closed on errors', async () => {
  let polls = 0;
  let bulkMode:
    | 'ok'
    | 'item-failed'
    | 'missing-item'
    | 'null-status'
    | 'poll-stage-failed'
    | 'running-failed-count'
    | 'null-failed-items'
    | 'mismatched-index'
    | 'item-cancelled' = 'ok';
  const postedBodies: unknown[] = [];

  const client = Pangram.pangramClientOf({
    apiKey: 'secret-pangram-key',
    bulkApiUrl: 'https://text.external-api.pangram.com/bulk',
    bulkPollInterval: '1 millis',
    fetchImpl: (url, init) => {
      if ((init?.method ?? 'GET') === 'POST') {
        postedBodies.push(JSON.parse(String(init?.body ?? '{}')));
        if (bulkMode === 'null-status') {
          return Promise.resolve(
            Response.json({ bulk_id: 'blk_123', status: null }, { status: 200 }),
          );
        }
        return Promise.resolve(
          Response.json({ bulk_id: 'blk_123', status: 'queued' }, { status: 200 }),
        );
      }
      if (url === 'https://text.external-api.pangram.com/bulk/blk_123') {
        polls += 1;
        if (bulkMode === 'poll-stage-failed') {
          return Promise.resolve(
            Response.json(
              { bulk_id: 'blk_123', status: 'completed', stage: 'STAGE_FAILED', failed: 0 },
              { status: 200 },
            ),
          );
        }
        if (bulkMode === 'running-failed-count' && polls === 1) {
          return Promise.resolve(
            Response.json({ bulk_id: 'blk_123', status: 'running', failed: 1 }, { status: 200 }),
          );
        }
        return Promise.resolve(
          Response.json(
            polls < 2
              ? { bulk_id: 'blk_123', status: 'running', total_items: 2 }
              : {
                  bulk_id: 'blk_123',
                  status: 'succeeded',
                  total_items: 2,
                  succeeded: 2,
                  failed: 0,
                },
            { status: 200 },
          ),
        );
      }
      if (url.startsWith('https://text.external-api.pangram.com/bulk/blk_123/results')) {
        if (bulkMode === 'null-failed-items') {
          return Promise.resolve(
            Response.json({ bulk_id: 'blk_123', items: [], failed_items: null }, { status: 200 }),
          );
        }
        if (bulkMode === 'mismatched-index' || bulkMode === 'item-cancelled') {
          const validScore = {
            stage: 'STAGE_SUCCESS',
            headline: 'Human Written',
            fraction_human: 1,
            fraction_ai: 0,
            fraction_ai_assisted: 0,
            num_ai_segments: 0,
            num_ai_assisted_segments: 0,
            windows: [{ text: 'Built UpCredit.', label: 'Human Written' }],
          };
          return Promise.resolve(
            Response.json(
              {
                bulk_id: 'blk_123',
                items:
                  bulkMode === 'mismatched-index'
                    ? [
                        { index: 0, id: 'general', stage: 'STAGE_SUCCESS', result: validScore },
                        { index: 0, id: 'job-1', stage: 'STAGE_SUCCESS', result: validScore },
                      ]
                    : [
                        {
                          index: 0,
                          id: 'general',
                          status: 'cancelled',
                          stage: 'STAGE_SUCCESS',
                          result: validScore,
                        },
                        { index: 1, id: 'job-1', stage: 'STAGE_SUCCESS', result: validScore },
                      ],
                failed_items: [],
              },
              { status: 200 },
            ),
          );
        }
        if (bulkMode === 'item-failed') {
          return Promise.resolve(
            Response.json(
              {
                bulk_id: 'blk_123',
                items: [{ index: 0, id: 'general', stage: 'STAGE_FAILED', error: 'bad' }],
                failed_items: [{ index: 0 }],
              },
              { status: 200 },
            ),
          );
        }
        if (bulkMode === 'missing-item') {
          return Promise.resolve(
            Response.json(
              {
                bulk_id: 'blk_123',
                items: [
                  {
                    index: 0,
                    id: 'general',
                    stage: 'STAGE_SUCCESS',
                    error: null,
                    result: {
                      stage: 'STAGE_SUCCESS',
                      headline: 'Human Written',
                      fraction_human: 1,
                      fraction_ai: 1.26e-37,
                      fraction_ai_assisted: 0,
                      num_ai_segments: 0,
                      num_ai_assisted_segments: 0,
                      windows: [{ text: 'Built UpCredit.', label: 'Human Written' }],
                    },
                  },
                ],
                failed_items: [],
              },
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(
          Response.json(
            {
              bulk_id: 'blk_123',
              offset: 0,
              limit: 100,
              total_items: 2,
              items: [
                {
                  index: 0,
                  id: 'general',
                  stage: 'STAGE_SUCCESS',
                  error: null,
                  result: {
                    stage: 'STAGE_SUCCESS',
                    headline: 'Human Written',
                    fraction_human: 1,
                    fraction_ai: 1.26e-37,
                    fraction_ai_assisted: 7.01e-45,
                    num_ai_segments: 0,
                    num_ai_assisted_segments: 0,
                    windows: [{ text: 'Built UpCredit.', label: 'Human Written' }],
                  },
                },
                {
                  index: 1,
                  id: null,
                  stage: 'STAGE_SUCCESS',
                  error: null,
                  result: {
                    stage: 'STAGE_SUCCESS',
                    headline: 'AI Detected',
                    fraction_human: 0.35,
                    fraction_ai: 0.65,
                    fraction_ai_assisted: 0,
                    num_ai_segments: 1,
                    num_ai_assisted_segments: 0,
                    windows: [{ text: 'Designs and ships...', label: 'AI-Generated' }],
                  },
                },
              ],
              failed_items: [],
            },
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    },
  });

  const checks = await Effect.runPromise(
    client.checkBulk([
      { id: 'general', text: 'Built UpCredit.' },
      { id: 'job-1', text: 'Designs and ships...' },
    ]),
  );
  expect(postedBodies[0]).toEqual({
    model: 'pangram-4.2',
    items: [
      { id: 'general', text: 'Built UpCredit.' },
      { id: 'job-1', text: 'Designs and ships...' },
    ],
  });
  expect(checks.get('general')?.isStrictlyHuman).toBe(true);
  expect(checks.get('job-1')?.isStrictlyHuman).toBe(false);

  const dupIds = await Effect.runPromise(
    client
      .checkBulk([
        { id: 'dup', text: 'One' },
        { id: 'dup', text: 'Two' },
      ])
      .pipe(Effect.result),
  );
  expect(Result.isFailure(dupIds) && dupIds.failure.problem).toBe('rejected');

  polls = 0;
  bulkMode = 'item-failed';
  const failedItem = await Effect.runPromise(
    client
      .checkBulk([
        { id: 'general', text: 'Built UpCredit.' },
        { id: 'job-1', text: 'Designs and ships...' },
      ])
      .pipe(Effect.result),
  );
  expect(Result.isFailure(failedItem) && failedItem.failure.problem).toBe('rejected');

  polls = 0;
  bulkMode = 'missing-item';
  const missingItem = await Effect.runPromise(
    client
      .checkBulk([
        { id: 'general', text: 'Built UpCredit.' },
        { id: 'job-1', text: 'Designs and ships...' },
      ])
      .pipe(Effect.result),
  );
  expect(Result.isFailure(missingItem) && missingItem.failure.problem).toBe('unreadable');

  const sampleBatch = [
    { id: 'general', text: 'Built UpCredit.' },
    { id: 'job-1', text: 'Designs and ships...' },
  ];
  for (const [modeName, expected] of [
    ['null-status', 'unreadable'],
    ['poll-stage-failed', 'rejected'],
    ['running-failed-count', 'rejected'],
    ['null-failed-items', 'unreadable'],
    ['mismatched-index', 'unreadable'],
    ['item-cancelled', 'rejected'],
  ] as const) {
    polls = 0;
    bulkMode = modeName;
    const res = await Effect.runPromise(client.checkBulk(sampleBatch).pipe(Effect.result));
    expect(Result.isFailure(res) && res.failure.problem).toBe(expected);
  }
});
