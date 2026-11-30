import { publicBankOf } from '@repo/bank/contract/public';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { askPublic, readPublicChat } from '@repo/chat/contract/chat';
import { isUnknown, publicChatLimits } from '@repo/chat/contract/public-chat';
import type { PublicChatEvent } from '@repo/chat/contract/public-chat';
import { boundedText, maxBodyBytes } from '@repo/chat/runtime/body.server';
import {
  emptyBankAnswer,
  failureReason,
  hasPublicWork,
  publicChatRequest,
} from '@repo/chat/service/public-chat';
import { visitorLimit, visitorOf } from '@repo/chat/service/visitor-limit';
import type { VisitorLimit } from '@repo/chat/service/visitor-limit';
import { Owner } from '@repo/identity/service/owner';
import { Model } from '@repo/model/service/model';
import { ModelFailed } from '@repo/model/types/model-failed';
import { publicProfileOf } from '@repo/profile/contract/checks';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import { Database } from '@repo/sync/service/database';
import { bodyOf, defineRoute } from '@repo/sync/service/routes';
import { Clock, Effect, Stream } from 'effect';
import type { Duration } from 'effect';
import { HttpServerResponse } from 'effect/http';

/** A refusal before the answer starts: a status and a sentence for the visitor. */
const refusal = (status: number, reason: string, headers: Record<string, string> = {}) =>
  HttpServerResponse.jsonUnsafe(
    { reason },
    { status, headers: { 'cache-control': 'no-store', ...headers } },
  );

const lineOf = (event: PublicChatEvent) => `${JSON.stringify(event)}\n`;

/**
 * The lines of one answer: each piece of text as the model writes it, then
 * `done` with whether the bank answered. A failure ends the stream with
 * `failed` and a reason that never quotes the model.
 */
function answerLines(pieces: Stream.Stream<string, ModelFailed>) {
  let answer = '';
  return pieces.pipe(
    Stream.map((piece) => {
      answer += piece;
      return lineOf({ type: 'text', text: piece });
    }),
    Stream.concat(
      Stream.suspend(() => Stream.make(lineOf({ type: 'done', known: !isUnknown(answer) }))),
    ),
    Stream.catchTag('ModelFailed', ({ problem }) =>
      Stream.make(lineOf({ type: 'failed', reason: failureReason(problem) })),
    ),
  );
}

/** How long the next piece of an answer may take, its thinking included, before the answer fails. */
const pieceTimeout: Duration.Input = '45 seconds';

/** The pieces of an answer, failing as `no-answer` when the model goes quiet, so no call hangs. */
const timed = (pieces: Stream.Stream<string, ModelFailed>, duration: Duration.Input) =>
  pieces.pipe(
    Stream.timeoutOrElse({
      duration,
      orElse: () =>
        Stream.fail(new ModelFailed({ problem: 'no-answer', detail: 'The answer timed out.' })),
    }),
  );

/**
 * The public chat, with its limit. Anyone may call it, so it only reads, and
 * it reads only the public form of the information: `publicBankOf` of the
 * bank and `publicProfileOf` of the profile, plus the voice for the tone.
 * Nothing private, and no job, fit rating, resume or Home chat message, can
 * reach the prompt. With no model key it refuses, and the page hides the
 * chat. Each question counts against the visitor's window and the window of
 * all visitors, so the cost of the model stays bounded.
 */
export function askPublicRouteWith(limit: VisitorLimit, quietFor: Duration.Input = pieceTimeout) {
  return defineRoute(askPublic, (request) =>
    Effect.gen(function* () {
      const model = yield* Model;
      if (!model.connected) {
        return refusal(503, failureReason('not-connected'));
      }
      const text = yield* boundedText(request);
      if (text === 'too-large') {
        return refusal(413, `A question is at most ${maxBodyBytes / 1024} KB.`);
      }
      const question = bodyOf(askPublic, text);
      if (question === undefined || question.turns.length >= publicChatLimits.questions) {
        return refusal(
          400,
          `Ask one question of at most ${publicChatLimits.question} characters, and at most ${publicChatLimits.questions} in one talk.`,
        );
      }
      const verdict = limit.take(visitorOf(request.headers), yield* Clock.currentTimeMillis);
      if (!verdict.taken) {
        return refusal(
          429,
          verdict.who === 'visitor'
            ? 'You have asked a lot of questions in a short time. Try again in a few minutes.'
            : 'Too many questions are coming in right now. Try again later.',
          { 'retry-after': String(verdict.retryAfterSeconds) },
        );
      }
      const organizationId = yield* (yield* Owner).organizationOf(request.headers);
      const db = yield* Database;
      const records = yield* bankRecordsOf(db, organizationId);
      const profile = yield* profileRecordOf(db, organizationId);
      if (!profile || profile.name.trim() === '') {
        return refusal(404, 'This page is not set up yet.');
      }
      const bank = publicBankOf(records.roles, records.projects, records.facts);
      const pieces = hasPublicWork(bank)
        ? model.chat(publicChatRequest(publicProfileOf(profile), profile.voice, bank, question))
        : Stream.make(emptyBankAnswer);
      return HttpServerResponse.stream(Stream.encodeText(answerLines(timed(pieces, quietFor))), {
        contentType: 'application/x-ndjson; charset=utf-8',
        headers: {
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    }),
  );
}

/** The public chat of the API process, with the limit that it keeps in memory. */
export const askPublicRoute = askPublicRouteWith(visitorLimit());

/** Whether the public chat answers. It reads no information, only whether the model has a key. */
export const readPublicChatRoute = defineRoute(readPublicChat, () =>
  Effect.gen(function* () {
    const model = yield* Model;
    return HttpServerResponse.jsonUnsafe(
      { connected: model.connected },
      { headers: { 'cache-control': 'no-store' } },
    );
  }),
);
