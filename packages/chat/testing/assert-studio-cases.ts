import { expect } from 'bun:test';

import type { StudioAnswer } from '@repo/chat/contract/studio-chat';
import * as StudioChat from '@repo/chat/service/studio-chat';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';
import type { ChatCase } from '@repo/chat/testing/studio-chat';
import * as Model2 from '@repo/model/testing/model';
import { Effect } from 'effect';

const textFields = ['howIWork', 'targetProblems', 'careerDirection', 'workPace'] as const;

function assertAnswer(body: StudioAnswer, item: ChatCase, label: string): void {
  const want = item.accept ? [item.claim] : [];
  expect(
    body.add.map((x) => x.text),
    label,
  ).toEqual(want);
  expect(
    body.correct.map((x) => x.text),
    label,
  ).toEqual(want);
  for (const field of textFields) {
    expect(body.updates?.[field] ?? '', `${label}:${field}`).toBe(item.accept ? item.claim : '');
  }
  if (item.stages) {
    const keepStages = item.acceptStages ?? item.accept;
    expect(body.updates?.targetStages ?? [], `${label}:targetStages`).toEqual(
      keepStages ? [...item.stages] : [],
    );
  }
}

/**
 * Dual-mode (`default` + `interview`) unit `checkedAnswer` and live SQLite HTTP
 * assertion helper for structured `ChatCase` studio-round tests.
 */
export async function assertStudioCases(cases: ReadonlyArray<ChatCase>): Promise<void> {
  const prompt = StudioChatTest.unitPromptOf();
  const reqs = (['default', 'interview'] as const).flatMap((mode) =>
    cases.map((item) => ({
      mode,
      item,
      updates: {
        ...StudioChatTest.allFields(item.claim),
        ...(item.stages ? { targetStages: item.stages } : {}),
      },
    })),
  );

  for (const { mode, item, updates } of reqs) {
    const checked = StudioChat.checkedAnswer(
      prompt,
      StudioChatTest.mockReply(item.claim, updates).json,
      { mode, message: item.source, turns: [], jobs: [], details: [] },
    );
    assertAnswer(checked, item, `checked:${mode}:${item.id}`);
  }

  const model = Model2.fakeModel();
  model.answer(...reqs.map((req) => StudioChatTest.mockReply(req.item.claim, req.updates)));

  const responses = await StudioChatTest.runChat(
    model.layer,
    Effect.gen(function* () {
      yield* StudioChatTest.seedStudioBank();
      const out = [];
      for (const req of reqs) {
        out.push(
          yield* StudioChatTest.postStudioAnswer({
            mode: req.mode,
            message: req.item.source,
            turns: [],
            jobs: [],
            details: [],
          }),
        );
      }
      return out;
    }),
  );

  for (const [idx, res] of responses.entries()) {
    const req = reqs[idx];
    if (!req) {
      continue;
    }
    expect(res.status, `http:${req.mode}:${req.item.id}`).toBe(200);
    assertAnswer(res.body, req.item, `http:${req.mode}:${req.item.id}`);
  }
}
