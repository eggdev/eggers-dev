import { expect } from 'bun:test';

import * as StudioChat from '@repo/chat/service/studio-chat';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';
import type {
  GroundingTuple,
  StudioHttpReq,
  StudioHttpTimedResponse,
} from '@repo/chat/testing/studio-chat';
import * as Model2 from '@repo/model/testing/model';
import { Effect } from 'effect';

/**
 * Dual-mode (`default` + `interview`) unit `checkedAnswer` and live SQLite HTTP
 * grounding assertion helper for `rejectAll` / `allowAll` studio-round tests.
 */
export async function assertStudioGrounding(options: {
  readonly rejectAll: ReadonlyArray<GroundingTuple>;
  readonly allowAll: ReadonlyArray<GroundingTuple>;
  readonly factText?: string;
  readonly skipUnit?: boolean;
  readonly extraHttp?: {
    readonly reqs: ReadonlyArray<StudioHttpReq>;
    readonly assertResponses: (
      responses: ReadonlyArray<StudioHttpTimedResponse>,
      totalMs: number,
    ) => void;
  };
}): Promise<void> {
  const factText = options.factText ?? StudioChatTest.defaultFactText;
  const prompt = StudioChatTest.unitPromptOf(factText);
  if (!options.skipUnit) {
    for (const mode of ['default', 'interview'] as const) {
      for (const [message, claim, updates] of options.rejectAll) {
        const checked = StudioChat.checkedAnswer(
          prompt,
          StudioChatTest.mockReply(claim, updates).json,
          { mode, jobs: [], details: [], turns: [], message },
        );
        expect(checked.add).toEqual([]);
        expect(checked.correct).toEqual([]);
        expect(checked.updates).toBeUndefined();
      }
      for (const [message, claim, updates] of options.allowAll) {
        const checked = StudioChat.checkedAnswer(
          prompt,
          StudioChatTest.mockReply(claim, updates).json,
          { mode, jobs: [], details: [], turns: [], message },
        );
        expect(checked.add).toHaveLength(1);
        expect(checked.correct).toHaveLength(1);
        expect(checked.updates).toEqual(updates);
      }
    }
  }

  const baseReqs: StudioHttpReq[] = [...options.rejectAll, ...options.allowAll].flatMap(
    ([message, claim, updates]) =>
      (['default', 'interview'] as const).map((mode) => ({ mode, message, claim, updates })),
  );
  const extraReqs = options.extraHttp?.reqs ?? [];
  const allReqs = [...baseReqs, ...extraReqs];
  const model = Model2.fakeModel();
  model.answer(...allReqs.map((req) => StudioChatTest.mockReply(req.claim, req.updates)));

  const { responses, extraMs } = await StudioChatTest.runChat(
    model.layer,
    Effect.gen(function* () {
      yield* StudioChatTest.seedStudioBank(factText);
      const out: StudioHttpTimedResponse[] = [];
      let extraStart = 0;
      for (const [idx, item] of allReqs.entries()) {
        if (idx === baseReqs.length) {
          extraStart = performance.now();
        }
        const t0 = performance.now();
        const res = yield* StudioChatTest.postStudioAnswer({
          mode: item.mode,
          message: item.message,
          turns: item.turns ?? [],
          jobs: [],
          details: [],
        });
        out.push({ status: res.status, body: res.body, ms: performance.now() - t0 });
      }
      return {
        responses: out,
        extraMs: extraReqs.length > 0 ? performance.now() - extraStart : 0,
      };
    }),
  );

  const rejectCount = options.rejectAll.length * 2;
  const allowEnd = rejectCount + options.allowAll.length * 2;
  for (const res of responses.slice(0, rejectCount)) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
  }
  for (const [idx, res] of responses.slice(rejectCount, allowEnd).entries()) {
    const req = baseReqs[rejectCount + idx];
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      reply: 'Understood.',
      add: [{ projectId: 'p1', projectName: 'Margin', text: req?.claim ?? '' }],
      correct: [{ factId: 'f1', projectName: 'Margin', before: factText, text: req?.claim ?? '' }],
      job: null,
      ...(req?.updates ? { updates: req.updates } : {}),
    });
  }
  if (options.extraHttp) {
    options.extraHttp.assertResponses(responses.slice(allowEnd), extraMs);
  }
}
