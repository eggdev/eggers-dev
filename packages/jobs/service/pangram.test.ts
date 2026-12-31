import { expect, test } from 'bun:test';

import * as Pangram from '@repo/jobs/service/pangram';
import { Effect, Result } from 'effect';

test('pangramCheckOf enforces strict 100% human-written fractions (including binary32 softmax tails), segment counts, and window labels', () => {
  const clean = Pangram.pangramCheckOf({
    headline: 'Fully Human Written',
    fraction_human: 1,
    fraction_ai_assisted: 0,
    fraction_ai: 0,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [
      {
        text: 'Shipped UpCredit to 3 properties (90% adoption, ~$10K/mo recurring profit).',
        label: 'Human',
        ai_assistance_score: 0.03,
        start_index: 0,
        end_index: 75,
        is_humanized: false,
      },
    ],
  });
  expect(clean?.isStrictlyHuman).toBe(true);
  expect(clean?.flaggedWindows).toEqual([]);

  // Real Pangram 4.2 responses serialize binary32 (`torch.float32`) softmax residuals
  // (`1.0f - tail === 1.0f`) alongside `fraction_human: 1` and `"Human Written"` windows.
  const pangram42Float32Tail = Pangram.pangramCheckOf({
    stage: 'STAGE_SUCCESS',
    headline: 'Human Written',
    fraction_human: 1,
    fraction_ai: 9.6e-9,
    fraction_ai_assisted: 1.1e-39,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [
      {
        text: 'Full-stack software engineer since Mar 2017, working in TypeScript, React, and Python.',
        label: 'Human Written',
        ai_assistance_score: 8.34e-8,
        is_humanized: false,
      },
    ],
  });
  expect(pangram42Float32Tail?.isStrictlyHuman).toBe(true);

  const assisted = Pangram.pangramCheckOf({
    headline: 'AI Assisted',
    fraction_human: 0.8,
    fraction_ai_assisted: 0.2,
    fraction_ai: 0,
    num_ai_segments: 0,
    num_ai_assisted_segments: 1,
    windows: [
      {
        text: 'Shipped UpCredit to 3 properties.',
        label: 'Human',
        ai_assistance_score: 0.02,
      },
      {
        text: 'Architected platform across five services, enabling seamless scale.',
        label: 'Moderately AI-assisted',
        ai_assistance_score: 0.62,
      },
    ],
  });
  expect(assisted?.isStrictlyHuman).toBe(false);
  expect(assisted?.flaggedWindows.map((win) => win.label)).toEqual(['Moderately AI-assisted']);

  const humanized = Pangram.pangramCheckOf({
    headline: 'Fully Human Written',
    fraction_human: 1,
    fraction_ai_assisted: 0,
    fraction_ai: 0,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [{ text: 'Evasion pass text.', label: 'Human', is_humanized: true }],
  });
  expect(humanized?.isStrictlyHuman).toBe(false);
  expect(humanized?.flaggedWindows).toHaveLength(1);

  const nearOne = Pangram.pangramCheckOf({
    headline: 'Nearly Human',
    fraction_human: 1 - 5e-7,
    fraction_ai_assisted: 0,
    fraction_ai: 5e-7,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [{ text: 'Almost one.', label: 'Human' }],
  });
  expect(nearOne?.isStrictlyHuman).toBe(false);

  // Residuals larger than IEEE-754 binary32 half-epsilon (`2^-24` ~ `5.96e-8`) must fail
  // even if a synthetic payload claims `fraction_human: 1`.
  const inconsistentResidual = Pangram.pangramCheckOf({
    headline: 'Human Written',
    fraction_human: 1,
    fraction_ai_assisted: 0,
    fraction_ai: 6e-8,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [{ text: 'Inconsistent residual.', label: 'Human Written' }],
  });
  expect(inconsistentResidual?.isStrictlyHuman).toBe(false);

  const negativeResidual = Pangram.pangramCheckOf({
    headline: 'Human Written',
    fraction_human: 1,
    fraction_ai_assisted: 0,
    fraction_ai: -1e-12,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [{ text: 'Negative residual.', label: 'Human Written' }],
  });
  expect(negativeResidual?.isStrictlyHuman).toBe(false);

  const blankLabel = Pangram.pangramCheckOf({
    headline: 'Fully Human Written',
    fraction_human: 1,
    fraction_ai_assisted: 0,
    fraction_ai: 0,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [{ text: 'Missing window label.', label: '   ' }],
  });
  expect(blankLabel?.isStrictlyHuman).toBe(false);

  expect(Pangram.pangramCheckOf({ fraction_human: 1 })).toBeUndefined();
  expect(
    Pangram.pangramCheckOf({
      fraction_human: 1,
      fraction_ai_assisted: 0,
      fraction_ai: 0,
      num_ai_segments: 0,
      num_ai_assisted_segments: 0,
      windows: [],
    }),
  ).toBeUndefined();
  expect(
    Pangram.pangramCheckOf({
      stage: 'STAGE_FAILED',
      fraction_human: 1,
      fraction_ai_assisted: 0,
      fraction_ai: 0,
      num_ai_segments: 0,
      num_ai_assisted_segments: 0,
      windows: [{ text: 'Built UpCredit.', label: 'Human' }],
    }),
  ).toBeUndefined();
  expect(
    Pangram.pangramCheckOf({
      fraction_human: 1,
      fraction_ai_assisted: 0,
      fraction_ai: 0,
      num_ai_segments: 0.5,
      num_ai_assisted_segments: 0,
      windows: [{ text: 'Built UpCredit.', label: 'Human' }],
    }),
  ).toBeUndefined();
  expect(
    Pangram.pangramCheckOf({
      stage: false,
      fraction_human: 1,
      fraction_ai_assisted: 0,
      fraction_ai: 0,
      num_ai_segments: 0,
      num_ai_assisted_segments: 0,
      windows: [{ text: 'Built UpCredit.', label: 'Human' }],
    }),
  ).toBeUndefined();
});

test('pangramClientOf supports synchronous /v3, async /task polling, and fail-closed status codes', async () => {
  const seen: { url: string; method: string; key: string }[] = [];
  let mode: 'sync' | 'async' | '402' | '429' | 'stage-failed' | 'incomplete' = 'sync';
  let polls = 0;

  const client = Pangram.pangramClientOf({
    apiKey: 'secret-pangram-key',
    apiUrl: 'https://text.external-api.pangram.com/task',
    pollInterval: '1 millis',
    fetchImpl: (url, init) => {
      const headers = new Headers(init?.headers);
      seen.push({ url, method: init?.method ?? 'GET', key: headers.get('x-api-key') ?? '' });
      if (mode === '402') {
        return Promise.resolve(Response.json({ detail: 'Insufficient credits' }, { status: 402 }));
      }
      if (mode === '429') {
        return Promise.resolve(Response.json({ detail: 'Rate limit' }, { status: 429 }));
      }
      if (mode === 'stage-failed') {
        return Promise.resolve(
          Response.json(
            {
              stage: 'STAGE_FAILED',
              fraction_human: 1,
              fraction_ai_assisted: 0,
              fraction_ai: 0,
              num_ai_segments: 0,
              num_ai_assisted_segments: 0,
              windows: [{ text: 'Built UpCredit.', label: 'Human' }],
            },
            { status: 200 },
          ),
        );
      }
      if (mode === 'incomplete') {
        return Promise.resolve(Response.json({ fraction_human: 1 }, { status: 200 }));
      }
      if (mode === 'sync') {
        return Promise.resolve(
          Response.json(
            {
              headline: 'Fully Human Written',
              fraction_human: 1,
              fraction_ai_assisted: 0,
              fraction_ai: 0,
              num_ai_segments: 0,
              num_ai_assisted_segments: 0,
              windows: [{ text: 'Built UpCredit.', label: 'Human' }],
            },
            { status: 200 },
          ),
        );
      }
      if ((init?.method ?? 'GET') === 'POST') {
        return Promise.resolve(Response.json({ task_id: 'task-42' }, { status: 200 }));
      }
      polls += 1;
      const body =
        polls < 2
          ? { task_id: 't-42', stage: 'STAGE_RUNNING' }
          : {
              task_id: 'task-42',
              stage: 'STAGE_SUCCESS',
              headline: 'Fully Human Written',
              fraction_human: 1,
              fraction_ai_assisted: 0,
              fraction_ai: 0,
              num_ai_segments: 0,
              num_ai_assisted_segments: 0,
              windows: [{ text: 'Built UpCredit.', label: 'Human' }],
            };
      return Promise.resolve(Response.json(body, { status: 200 }));
    },
  });

  expect(client.configured).toBe(true);
  const syncCheck = await Effect.runPromise(client.check('Built UpCredit.'));
  expect(syncCheck.isStrictlyHuman).toBe(true);
  expect(seen[0]?.key).toBe('secret-pangram-key');

  mode = 'async';
  const asyncCheck = await Effect.runPromise(client.check('Built UpCredit.'));
  expect(asyncCheck.isStrictlyHuman).toBe(true);
  expect(polls).toBe(2);
  expect(seen.at(-1)?.url).toBe('https://text.external-api.pangram.com/task/task-42');

  mode = '402';
  const noCredits = await Effect.runPromise(client.check('Built UpCredit.').pipe(Effect.result));
  expect(Result.isFailure(noCredits) && noCredits.failure.problem).toBe('key-refused');

  mode = '429';
  const busy = await Effect.runPromise(client.check('Built UpCredit.').pipe(Effect.result));
  expect(Result.isFailure(busy) && busy.failure.problem).toBe('busy');

  mode = 'stage-failed';
  const stageFailed = await Effect.runPromise(client.check('Built UpCredit.').pipe(Effect.result));
  expect(Result.isFailure(stageFailed) && stageFailed.failure.problem).toBe('rejected');

  mode = 'incomplete';
  const incomplete = await Effect.runPromise(client.check('Built UpCredit.').pipe(Effect.result));
  expect(Result.isFailure(incomplete) && incomplete.failure.problem).toBe('unreadable');
});

test('pangramClientOf checkBulk submits batches, polls /bulk/{id}, reads /bulk/{id}/results, and fails closed on errors', async () => {
  let polls = 0;
  let bulkMode: 'ok' | 'item-failed' | 'missing-item' = 'ok';
  const postedBodies: unknown[] = [];

  const client = Pangram.pangramClientOf({
    apiKey: 'secret-pangram-key',
    bulkApiUrl: 'https://text.external-api.pangram.com/bulk',
    bulkPollInterval: '1 millis',
    fetchImpl: (url, init) => {
      if ((init?.method ?? 'GET') === 'POST') {
        postedBodies.push(JSON.parse(String(init?.body ?? '{}')));
        return Promise.resolve(
          Response.json({ bulk_id: 'blk_123', status: 'queued' }, { status: 200 }),
        );
      }
      if (url === 'https://text.external-api.pangram.com/bulk/blk_123') {
        polls += 1;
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
});
