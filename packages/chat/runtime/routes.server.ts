import * as Public from '@repo/bank/contract/public';
import * as PublicTechnologies from '@repo/bank/contract/public-technologies';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import * as Chat from '@repo/chat/contract/chat';
import type { ModelSpendBody } from '@repo/chat/contract/chat';
import * as PublicChat from '@repo/chat/contract/public-chat';
import type { PublicChatEvent } from '@repo/chat/contract/public-chat';
import * as Conversations from '@repo/chat/repo/conversations';
import { countQuestion } from '@repo/chat/repo/days';
import * as PublicChatService from '@repo/chat/service/public-chat';
import * as StudioChat from '@repo/chat/service/studio-chat';
import { studioMessageWithJobs } from '@repo/chat/service/studio-jobs';
import * as VisitorLimitService from '@repo/chat/service/visitor-limit';
import type { VisitorLimit } from '@repo/chat/service/visitor-limit';
import { Actors } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import * as Budget from '@repo/model/contract/budget';
import * as ModelService from '@repo/model/service/model';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import * as Checks from '@repo/profile/contract/checks';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import * as BodyServer from '@repo/sync/service/body.server';
import * as SyncDb from '@repo/sync/service/database';
import * as Routes from '@repo/sync/service/routes';
import * as SessionEndedModule from '@repo/sync/types/session-ended';
import { Cause, Clock, Effect, Stream } from 'effect';
import type { Duration } from 'effect';
import { HttpServerResponse } from 'effect/http';

/** A refusal before the answer starts: a status and a sentence for the visitor. */
const refusal = (status: number, reason: string, headers: globalThis.Record<string, string> = {}) =>
  HttpServerResponse.jsonUnsafe(
    { reason },
    { status, headers: { 'cache-control': 'no-store', ...headers } },
  );

const lineOf = (event: PublicChatEvent) => `${JSON.stringify(event)}\n`;

type TurnContext = {
  readonly db: SyncDb.SqlDatabase;
  readonly organizationId: string;
  readonly visitor: string;
  readonly startedAt: number;
  readonly turnIndex: number;
  readonly question: string;
};

/** Persists a finished or failed public chat turn without ever breaking the visitor's stream. */
function persistTurn(
  turn: TurnContext,
  answer: string,
  status: PublicChat.VisitorChatStatus,
): Effect.Effect<void> {
  return Effect.gen(function* () {
    const finishedAt = yield* Clock.currentTimeMillis;
    const known = status === 'answered' && !PublicChat.isUnknown(answer);
    const fitVerdict = status === 'answered' ? PublicChat.fitVerdictOf(answer) : '';
    yield* Conversations.recordPublicTurn(turn.db, {
      organizationId: turn.organizationId,
      visitor: turn.visitor,
      askedAt: turn.startedAt,
      turnIndex: turn.turnIndex,
      question: turn.question,
      answer,
      known,
      fitVerdict,
      latencyMs: Math.max(0, finishedAt - turn.startedAt),
      status,
    });
  }).pipe(
    Effect.asVoid,
    Effect.catchCause((cause) => Effect.logWarning('Failed to record public chat turn', cause)),
  );
}

/**
 * The lines of one answer: each piece of text as the model writes it, then
 * `done` with whether the bank answered. A failure ends the stream with
 * `failed` and a reason that never quotes the model.
 */
function answerLines(pieces: Stream.Stream<string, ModelFailed>, turn: TurnContext) {
  let answer = '';
  return pieces.pipe(
    Stream.map((piece) => {
      answer += piece;
      return lineOf({ type: 'text', text: piece });
    }),
    Stream.concat(
      Stream.suspend(() =>
        Stream.fromEffect(
          persistTurn(turn, answer, 'answered').pipe(
            Effect.as(lineOf({ type: 'done', known: !PublicChat.isUnknown(answer) })),
          ),
        ),
      ),
    ),
    Stream.catchTag('ModelFailed', ({ problem }) =>
      Stream.fromEffect(
        persistTurn(turn, answer, 'failed').pipe(
          Effect.as(lineOf({ type: 'failed', reason: PublicChatService.failureReason(problem) })),
        ),
      ),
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
 * bank, `publicTechnologySummaryOf` of its technologies and `publicProfileOf`
 * of the profile, plus the voice for the tone.
 * Nothing private, and no job, fit rating, resume or Home chat message, can
 * reach the prompt. With no model key it refuses, and the page hides the
 * chat. Each question counts against the visitor's window and the window of
 * all visitors, and each call of the model against the daily cap, all in the
 * database, so the cost of the model stays bounded while the object sleeps.
 */
/** The streamed answer: each line of `PublicChatEvent`, as the model writes it. */
const answerOf = (
  pieces: Stream.Stream<string, ModelFailed>,
  quietFor: Duration.Input,
  turn: TurnContext,
) =>
  HttpServerResponse.stream(Stream.encodeText(answerLines(timed(pieces, quietFor), turn)), {
    contentType: 'application/x-ndjson; charset=utf-8',
    headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });

/** The limits of one public chat route: the windows, the daily cap and the quiet timeout. */
type RouteLimits = {
  readonly windows: VisitorLimit;
  readonly daily?: number;
  readonly quietFor?: Duration.Input;
};

/** The seconds from a time to the next UTC midnight, when the daily count starts again. */
const secondsToMidnight = (now: number) =>
  Math.max(1, Math.ceil((86_400_000 - (now % 86_400_000)) / 1000));

export function askPublicRouteWith({
  windows,
  daily = VisitorLimitService.dailyQuestions,
  quietFor = pieceTimeout,
}: RouteLimits) {
  return Routes.defineRoute(Chat.askPublic, (request) =>
    Effect.gen(function* () {
      const model = yield* ModelService.Model;
      if (!model.connected) {
        return refusal(503, PublicChatService.failureReason('not-connected'));
      }
      const text = yield* BodyServer.boundedText(request);
      if (text === 'too-large') {
        return refusal(413, `A question is at most ${BodyServer.maxBodyBytes / 1024} KB.`);
      }
      const question = Routes.bodyOf(Chat.askPublic, text);
      if (
        question === undefined ||
        question.turns.length >= PublicChat.publicChatLimits.questions
      ) {
        return refusal(
          400,
          `Ask one question of at most ${PublicChat.publicChatLimits.question} characters, and at most ${PublicChat.publicChatLimits.questions} in one talk.`,
        );
      }
      const now = yield* Clock.currentTimeMillis;
      const db = yield* SyncDb.Database;
      const visitorKey = VisitorLimitService.visitorOf(request.headers);
      const verdict = yield* windows.take(db, visitorKey, now);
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
      const records = yield* bankRecordsOf(db, organizationId);
      const profile = yield* profileRecordOf(db, organizationId);
      if (!profile || profile.name.trim() === '') {
        return refusal(404, 'This page is not set up yet.');
      }
      const visitor = yield* VisitorLimitService.visitorHashOf(visitorKey);
      const turn: TurnContext = {
        db,
        organizationId,
        visitor,
        startedAt: now,
        turnIndex: question.turns.length,
        question: question.question,
      };
      const bank = Public.publicBankOf(
        records.roles,
        records.projects,
        records.facts,
        records.technologies,
        records,
      );
      if (!PublicChatService.hasPublicWork(bank)) {
        return answerOf(Stream.make(PublicChatService.emptyBankAnswer), quietFor, turn);
      }
      const today = new Date(now).toISOString().slice(0, 10);
      if ((yield* countQuestion(db, organizationId, today)) > daily) {
        return refusal(
          429,
          'The chat has answered all the questions that it takes today. Try again tomorrow.',
          { 'retry-after': String(secondsToMidnight(now)) },
        );
      }
      return answerOf(
        model.chat(
          PublicChatService.publicChatRequest(
            Checks.publicProfileOf(profile),
            profile.voice,
            bank,
            PublicTechnologies.publicTechnologySummaryOf(
              records.roles,
              records.projects,
              records.technologies,
            ),
            question,
          ),
        ),
        quietFor,
        turn,
      );
    }),
  );
}

/** The public chat of the API, with the limits of `publicChatLimit`. */
export const askPublicRoute = askPublicRouteWith({ windows: VisitorLimitService.visitorLimit() });

/** Whether the public chat answers. It reads no information, only whether the model has a key. */
export const readPublicChatRoute = Routes.defineRoute(Chat.readPublicChat, () =>
  Effect.gen(function* () {
    const model = yield* ModelService.Model;
    return HttpServerResponse.jsonUnsafe(
      { connected: model.connected },
      { headers: { 'cache-control': 'no-store' } },
    );
  }),
);

/**
 * The Home chat. It reads the whole bank of the actor of the request, so it
 * answers only the owner: the same actor check as each studio command. It
 * writes nothing: the answer names the facts, and the studio adds them
 * through the sync engine. Each fact in the answer belongs to a project or a
 * fact of that bank, and holds no number that the owner did not write.
 */
export const askStudioRoute = Routes.defineRoute(Chat.askStudio, (request) =>
  Effect.gen(function* () {
    const model = yield* ModelService.Model;
    const now = new Date(yield* Clock.currentTimeMillis);
    if (!model.connected) {
      return refusal(503, StudioChat.studioFailureReason('not-connected', now));
    }
    const text = yield* BodyServer.boundedText(request);
    if (text === 'too-large') {
      return refusal(
        413,
        `A message is at most ${BodyServer.maxBodyBytes / 1024} KB with its talk.`,
      );
    }
    const message = Routes.bodyOf(Chat.askStudio, text);
    if (
      message === undefined ||
      message.turns.length > Chat.studioChatLimits.turns ||
      (message.jobs?.length ?? 0) > Chat.studioChatLimits.jobs ||
      (message.details?.length ?? 0) > Chat.studioChatLimits.details ||
      (message.coachGaps?.length ?? 0) > Chat.studioChatLimits.coachGaps
    ) {
      return refusal(
        400,
        `Send one message of at most ${Chat.studioChatLimits.message} characters.`,
      );
    }
    const actor = yield* (yield* Actors).fromHeaders(request.headers);
    const db = yield* SyncDb.Database;
    const bank = yield* bankRecordsOf(db, actor.organizationId);
    const prompt = StudioChat.studioPromptOf(bank);
    const withJobs = yield* studioMessageWithJobs(db, actor.organizationId, message);
    return yield* model.ask(StudioChat.studioChatRequest(prompt, withJobs)).pipe(
      Effect.map(({ output }) =>
        HttpServerResponse.jsonUnsafe(StudioChat.checkedAnswer(prompt, output, withJobs), {
          headers: { 'cache-control': 'no-store' },
        }),
      ),
      Effect.catchTag('ModelFailed', ({ problem }) =>
        Effect.succeed(
          refusal(
            problem === 'busy' || problem === 'over-budget' ? 503 : 502,
            StudioChat.studioFailureReason(problem, now),
          ),
        ),
      ),
    );
  }),
);

/**
 * This month's model spend, for the owner's line on Home, and the day the
 * budget resets. It answers only the owner: the same actor check as the
 * Home chat. It holds no information of the bank. The spend counts the
 * holds of calls that run now, and `refused` says that the budget refused a
 * call this month, which the studio names on a `busy` rating or resume.
 */
export const readModelSpendRoute = Routes.defineRoute(Chat.readModelSpend, (request) =>
  Effect.gen(function* () {
    yield* (yield* Actors).fromHeaders(request.headers);
    const now = new Date(yield* Clock.currentTimeMillis);
    return yield* Spend.thisMonthSpend(yield* Spend.ModelSpend).pipe(
      Effect.map(({ spent, held, refused }) => {
        const body: ModelSpendBody = {
          spentUsd: spent + held,
          budgetUsd: Budget.monthlyModelBudgetUsd,
          resetsOn: Budget.budgetResetOf(now).toISOString(),
          refused: refused ?? false,
        };
        return HttpServerResponse.jsonUnsafe(body, { headers: { 'cache-control': 'no-store' } });
      }),
      Effect.catchTag('LedgerFailed', () =>
        Effect.succeed(refusal(503, "This month's model spend could not be read.")),
      ),
    );
  }),
);

function finiteNumberOf(params: URLSearchParams, field: string): number | undefined {
  const raw = params.get(field);
  if (raw === null || raw.trim() === '') {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

const privateNoStore = { 'cache-control': 'private, no-store' };

/**
 * Recent public chat turns and summary counts for the owner's Visitors screen.
 * Authenticated with the same `Actors` session check as `/studio/query/*`.
 */
export const queryVisitorsRoute = Routes.defineRoute(Chat.queryVisitors, (request) =>
  Effect.gen(function* () {
    const actors = yield* Actors;
    const actor = yield* actors
      .fromHeaders(request.headers)
      .pipe(
        Effect.catchCause((cause) =>
          Cause.squash(cause) instanceof SessionEndedModule.SessionEnded
            ? Effect.succeed(null)
            : Effect.failCause(cause),
        ),
      );
    if (!actor) {
      return HttpServerResponse.jsonUnsafe(
        { reason: 'Owner session required.' },
        { status: 401, headers: privateNoStore },
      );
    }
    const db = yield* SyncDb.Database;
    const { searchParams: params } = new URL(request.url, 'http://studio.local');
    const rawFilter = params.get('filter');
    const filter = PublicChat.visitorChatFilters.find((value) => value === rawFilter);
    const body = yield* Conversations.listPublicTurns(db, actor.organizationId, {
      filter,
      sinceMs: finiteNumberOf(params, 'sinceMs'),
      limit: finiteNumberOf(params, 'limit'),
    });
    return HttpServerResponse.jsonUnsafe(body, { headers: privateNoStore });
  }),
);
