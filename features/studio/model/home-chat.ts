import * as Workbench from '@features/studio/model/resume-workbench-screen';
import * as Bank from '@repo/bank/contract/bank';
import * as Coach from '@repo/bank/contract/coach';
import * as BankUi from '@repo/bank/ui/bank';
import * as Chat from '@repo/chat/contract/chat';
import type { StudioAnswer } from '@repo/chat/contract/studio-chat';
import type { StudioChatClient } from '@repo/chat/ui/studio-chat-client';
import * as Boards from '@repo/jobs/contract/boards';
import * as Direction from '@repo/jobs/contract/career-direction';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as JobsClient from '@repo/jobs/ui/client';
import * as JobsHttp from '@repo/jobs/ui/http';
import * as ProfileChecks from '@repo/profile/contract/checks';
import * as Profile from '@repo/profile/contract/profile';
import * as Sync from '@repo/sync/ui/client';
import { Array, Effect, Option, Result, Stream } from 'effect';

type ChatTurn = {
  readonly said: string;
  readonly answer: string;
};

export type ChatReply = {
  readonly text: string;
  readonly points: ReadonlyArray<string>;
  readonly failed: boolean;
};

export type ChatAskInput = {
  readonly message: string;
  readonly turns: ReadonlyArray<ChatTurn>;
  readonly mode: 'default' | 'interview';
};

export type PostingInput = {
  readonly postingKey: string;
  readonly url: string;
  readonly title: string;
  readonly company: string;
};

function interviewContext(
  bank: typeof Workbench.bankRecordsSchema.Type,
  profile: Profile.Profile | undefined,
  preferences: Preferences.PreferenceLists,
) {
  const gaps = [
    [!(profile?.howIWork ?? '').trim(), 'Missing "How I work" statement (1–220 characters)'],
    [!preferences.targetProblems.trim(), 'Missing target problems you want to work on'],
    [!preferences.careerDirection.trim(), 'Missing 3–5 year career direction'],
    [!preferences.workPace.trim(), 'Missing preferred hours, pressure, and work pace'],
    [
      Array.isReadonlyArrayEmpty(preferences.targetStages),
      'Missing preferred company stages (seed, early, growth, public)',
    ],
    [
      Array.isReadonlyArrayEmpty(preferences.priorities),
      'Missing ranked career priorities (work, money, growth, balance)',
    ],
  ].flatMap(([missing, text]) => (missing && typeof text === 'string' ? [text] : []));
  const coachGaps = [
    ...gaps,
    ...bank.roles.flatMap((role) =>
      Coach.roleChecks(role, bank.roles).map(({ problem }) =>
        `${[role.title, role.employer].filter(Boolean).join(' at ') || 'Role'}: ${problem}`.slice(
          0,
          240,
        ),
      ),
    ),
    ...bank.projects.flatMap((project) =>
      Coach.projectChecks(
        project,
        bank.facts.filter((fact) => fact.projectId === project.id),
      ).map(({ problem }) =>
        `${project.name.trim() || 'Untitled project'}: ${problem}`.slice(0, 240),
      ),
    ),
  ].slice(0, Chat.studioChatLimits.coachGaps);
  const profileContext = [
    profile?.headline.trim() && `Headline: ${profile.headline.trim()}`,
    `How I work: ${profile?.howIWork?.trim() || '(not set)'}`,
    ...Direction.careerDirectionLinesOf(preferences),
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, Chat.studioChatLimits.profileContext);
  return { coachGaps, profileContext };
}

function syncPoint(
  result: Effect.Effect<string, never, Sync.ClientSync>,
  success: string,
  failure: string,
) {
  return result.pipe(
    Effect.flatMap(Workbench.syncResult),
    Effect.map((error) => (error ? `${failure}: ${error}` : success)),
  );
}

function applyUpdates(updates: StudioAnswer['updates']) {
  if (!updates) {
    return Effect.succeed([]);
  }
  return Effect.gen(function* () {
    const { howIWork, ...preferencePatch } = updates;
    const facts = [];
    if (howIWork) {
      const problem = ProfileChecks.fieldProblem('howIWork', howIWork);
      const result =
        problem ||
        (yield* syncPoint(
          Sync.runCommand(Profile.editProfile, { howIWork }),
          `Updated How I work: ${howIWork}`,
          'Could not update How I work',
        ));
      facts.push(result);
    }
    if (Array.isReadonlyArrayNonEmpty(Object.keys(preferencePatch))) {
      const result = yield* syncPoint(
        JobsClient.runCommand(Jobs.editPreferences, preferencePatch),
        'Updated your career direction.',
        'Could not update your career direction',
      );
      facts.push(result);
    }
    return facts;
  });
}

function applyAnswer(answer: StudioAnswer, message: string) {
  const { job, add, correct, updates } = answer;
  if (job) {
    return syncPoint(
      JobsClient.runCommand(Jobs.addJob, {
        ...job,
        url: '',
        read: false,
        place: '',
        posting: message.slice(0, Jobs.jobsLimits.posting),
      }),
      `Added "${job.title}" at Found. Open it in Jobs to check the title and the company.`,
      'The studio could not add this job. Use the form in Jobs.',
    ).pipe(Effect.map((status) => [status]));
  }
  return Effect.gen(function* () {
    const pool = yield* Sync.ClientSync;
    const additions = yield* Effect.forEach(add, (fact) =>
      syncPoint(
        BankUi.runBankCommand(Bank.addFact, { projectId: fact.projectId, text: fact.text }),
        `Added to ${fact.projectName}: ${fact.text}`,
        `Could not add to ${fact.projectName}`,
      ),
    );
    const corrections = yield* Effect.forEach(correct, (fact) => {
      if (pool.get(Bank.factRecord, fact.factId)?.text !== fact.before) {
        return Effect.succeed(`Could not correct in ${fact.projectName}: the fact has changed.`);
      }
      return syncPoint(
        BankUi.runBankCommand(Bank.editFact, { id: fact.factId, text: fact.text }),
        `Corrected in ${fact.projectName}: "${fact.before}" is now "${fact.text}"`,
        `Could not correct in ${fact.projectName}`,
      );
    });
    const changes = yield* applyUpdates(updates);
    return [...additions, ...corrections, ...changes];
  });
}

export function askChatReply(
  chat: typeof StudioChatClient.Service,
  input: ChatAskInput,
): Effect.Effect<ChatReply, never, Sync.ClientSync> {
  return Effect.gen(function* () {
    const pool = yield* Sync.ClientSync;
    const context = yield* Effect.gen(function* () {
      if (input.mode !== 'interview') {
        return {};
      }
      const bank = yield* Stream.runHead(Workbench.studioBankRecords);
      const preferences = yield* Stream.runHead(JobsClient.preferences);
      const profile = pool.get(Profile.profileRecord, Profile.profileId);
      return Option.isSome(bank)
        ? interviewContext(
            bank.value,
            profile,
            Option.getOrElse(preferences, () => Preferences.noPreferences),
          )
        : {};
    });
    const result = yield* Effect.result(chat.ask({ ...input, ...context }));
    if (Result.isFailure(result)) {
      return {
        text:
          result.failure.status === 503
            ? 'The studio chat is not connected.'
            : result.failure.message,
        points: [],
        failed: true,
      };
    }
    const { success: answer } = result;
    const points = yield* applyAnswer(answer, input.message);
    return { text: answer.reply, points, failed: false };
  });
}

export function promotePostingError(
  item: PostingInput,
): Effect.Effect<string, never, Sync.ClientSync> {
  const url = ProfileChecks.webAddress(item.url) ?? '';
  const board = url && Boards.boardOf(url);
  const readUrl =
    board && board.postingId !== '' ? Boards.postingUrlOf(board, board.postingId) : '';
  return JobsClient.runCommand(Jobs.addJob, {
    read: Boolean(readUrl),
    company: item.company,
    title: item.title,
    place: '',
    url: readUrl || url,
    ...(readUrl ? { readUrl, matchByName: true } : {}),
    screenedKey: item.postingKey,
    posting: '',
  }).pipe(Effect.flatMap(Workbench.syncResult));
}

export function readAlerts() {
  return JobsHttp.queryJobs({ hasAlerts: true, excludeClosed: true, limit: 10 }).pipe(
    Effect.match({
      onSuccess: ({ jobs, total }) => ({ alerts: jobs, total }),
      onFailure: () => ({ alerts: [], total: 0 }),
    }),
  );
}
