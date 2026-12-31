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

  // Exact 2^-25 cutoff: `2^-25` passes, while `2^-25 + 2^-78` (next float64 above 2^-25) fails
  // without float64 double-rounding, and contradictory `status: "cancelled"` fails.
  const exactCutoff = Pangram.pangramCheckOf({
    headline: 'Human Written',
    fraction_human: 1,
    fraction_ai: 2 ** -25,
    fraction_ai_assisted: 0,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [{ text: 'At exact cutoff.', label: 'Human Written' }],
  });
  expect(exactCutoff?.isStrictlyHuman).toBe(true);

  const aboveCutoffNextRepresentable = Pangram.pangramCheckOf({
    headline: 'Human Written',
    fraction_human: 1,
    fraction_ai: 2 ** -25 + 2 ** -77,
    fraction_ai_assisted: 0,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [{ text: 'One ULP above 2^-25.', label: 'Human Written' }],
  });
  expect(aboveCutoffNextRepresentable?.isStrictlyHuman).toBe(false);

  expect(
    Pangram.pangramCheckOf({
      status: 'cancelled',
      headline: 'Human Written',
      fraction_human: 1,
      fraction_ai: 0,
      fraction_ai_assisted: 0,
      num_ai_segments: 0,
      num_ai_assisted_segments: 0,
      windows: [{ text: 'Cancelled status.', label: 'Human Written' }],
    }),
  ).toBeUndefined();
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
  type SingleMode =
    | 'sync'
    | 'async'
    | '402'
    | '429'
    | 'stage-failed'
    | 'incomplete'
    | 'task-failed-count'
    | 'poll-failed-count'
    | 'completed-status-malformed'
    | 'poll-completed-status-malformed';
  let mode: SingleMode = 'sync';
  let polls = 0;

  const staticResponses: Partial<globalThis.Record<SingleMode, () => Response>> = {
    '402': () => Response.json({ detail: 'Insufficient credits' }, { status: 402 }),
    '429': () => Response.json({ detail: 'Rate limit' }, { status: 429 }),
    'stage-failed': () =>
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
    incomplete: () => Response.json({ fraction_human: 1 }, { status: 200 }),
    'task-failed-count': () => Response.json({ task_id: 'task-42', failed: 1 }, { status: 200 }),
    'completed-status-malformed': () =>
      Response.json(
        { task_id: 'task-42', status: 'completed', fraction_human: 1 },
        { status: 200 },
      ),
    sync: () =>
      Response.json(
        {
          headline: 'Fully Human Written secret-pangram-key',
          fraction_human: 1,
          fraction_ai_assisted: 0,
          fraction_ai: 0,
          num_ai_segments: 0,
          num_ai_assisted_segments: 0,
          windows: [{ text: 'Built UpCredit secret-pangram-key.', label: 'Human' }],
        },
        { status: 200 },
      ),
  };

  const pollOverrides: Partial<globalThis.Record<SingleMode, object>> = {
    'poll-completed-status-malformed': {
      task_id: 'task-42',
      status: 'succeeded',
      fraction_human: 1,
    },
    'poll-failed-count': { task_id: 'task-42', stage: 'STAGE_RUNNING', failed: 1 },
  };

  const client = Pangram.pangramClientOf({
    apiKey: 'secret-pangram-key',
    apiUrl: 'https://text.external-api.pangram.com/task',
    pollInterval: '1 millis',
    fetchImpl: (url, init) => {
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      seen.push({ url, method, key: headers.get('x-api-key') ?? '' });
      const directFactory = staticResponses[mode];
      if (directFactory) {
        return Promise.resolve(directFactory());
      }
      if (method === 'POST') {
        return Promise.resolve(Response.json({ task_id: 'task-42' }, { status: 200 }));
      }
      const override = pollOverrides[mode];
      if (override) {
        return Promise.resolve(Response.json(override, { status: 200 }));
      }
      polls += 1;
      const body =
        polls < 2
          ? { task_id: 'task-42', stage: 'STAGE_RUNNING' }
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
  expect(JSON.stringify(syncCheck)).not.toContain('secret-pangram-key');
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

  for (const failedMode of ['task-failed-count', 'poll-failed-count'] as const) {
    mode = failedMode;
    const failedRes = await Effect.runPromise(client.check('Built UpCredit.').pipe(Effect.result));
    expect(Result.isFailure(failedRes) && failedRes.failure.problem).toBe('rejected');
  }

  for (const malformedTerminal of [
    'completed-status-malformed',
    'poll-completed-status-malformed',
  ] as const) {
    mode = malformedTerminal;
    const badRes = await Effect.runPromise(client.check('Built UpCredit.').pipe(Effect.result));
    expect(Result.isFailure(badRes) && badRes.failure.problem).toBe('unreadable');
  }
});
