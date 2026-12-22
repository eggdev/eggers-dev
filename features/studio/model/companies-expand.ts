import * as JobAdd from '@features/studio/model/job-add-screen';
import * as Work from '@features/studio/model/jobs-screen';
import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as Search from '@repo/jobs/contract/board-search';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import type * as Query from '@repo/jobs/types/studio-query';
import * as Fields from '@repo/sync/contract/fields';
import * as StudioHttp from '@repo/sync/ui/studio-http';
import { Effect, Schema } from 'effect';
import { Command, UiSchema } from 'effect/ui';

const boardOpeningSchema = Schema.declare(
  (value): value is BoardOpenings.BoardOpening =>
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'id') === 'string' &&
    typeof Reflect.get(value, 'title') === 'string' &&
    typeof Reflect.get(value, 'url') === 'string',
);

const boardOpeningsPayload = Schema.declare((value): value is BoardOpenings.BoardOpenings =>
  Fields.matches(BoardOpenings.boardOpeningsFields, value),
);

export const boardCompaniesPayload = Schema.declare(
  (value): value is Search.BoardCompanySearchResult =>
    Fields.matches(Search.boardCompanySearchFields, value),
);

export const boardEntrySchema = Schema.Struct({
  status: Schema.Literals(['loading', 'ready', 'failed']),
  openings: Schema.Array(boardOpeningSchema),
  problem: Schema.String,
});

export type BoardEntry = typeof boardEntrySchema.Type;

export function fetchCompanyBoard(boardUrl: string) {
  const query = new URLSearchParams({ url: boardUrl });
  return StudioHttp.StudioHttp.pipe(
    Effect.flatMap((http) =>
      http.getJson(`${BoardOpenings.readBoardOpenings.path}?${query}`, boardOpeningsPayload),
    ),
    Effect.match({
      onSuccess: (data): BoardEntry => ({
        status: 'ready',
        openings: data.openings,
        problem: '',
      }),
      onFailure: (): BoardEntry => ({
        status: 'failed',
        openings: [],
        problem: 'The job board is unavailable. Try again or visit the employer’s jobs page.',
      }),
    }),
  );
}

export function companyMatchesActive(state: {
  readonly keywords: string;
  readonly place: string;
  readonly workplace: string;
  readonly posted: string;
  readonly hasPay: boolean;
  readonly softwareOnly: boolean;
}) {
  return Boolean(
    state.keywords.trim() ||
    state.place.trim() ||
    state.workplace !== 'all' ||
    state.posted !== 'any' ||
    state.hasPay ||
    state.softwareOnly,
  );
}

export function nameMapFromOpenings(
  current: Readonly<globalThis.Record<string, string>>,
  openings: ReadonlyArray<Search.IndexedOpening>,
) {
  const next = { ...current };
  for (const opening of openings) {
    if (opening.boardUrl && opening.companyName) {
      next[opening.boardUrl] = opening.companyName;
    }
  }
  return next;
}

export function nameMapFromCompanies(
  current: Readonly<globalThis.Record<string, string>>,
  companies: ReadonlyArray<Query.CompanySummary>,
) {
  const next = { ...current };
  for (const company of companies) {
    if (company.board?.url && company.name) {
      next[company.board.url] = company.name;
    }
  }
  return next;
}

export const watchChange = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  boardUrl: Schema.String,
  watchId: Schema.String,
});

export const indexedOpening = Schema.declare((value): value is Search.IndexedOpening => {
  const fields = Search.indexedOpeningFields;
  return Fields.matches(fields, value);
});

export function toggleCompany(input: typeof watchChange.Type) {
  if (input.watchId) {
    return Work.runStudioCommand(Jobs.removeCompany, { id: input.watchId });
  }
  const board = Boards.boardOf(input.boardUrl);
  if (!board) {
    return Effect.succeed('Choose a supported company board.');
  }
  return Work.runStudioCommand(Jobs.addCompany, {
    name: input.name,
    boardUrl: Boards.boardUrlOf(board),
  });
}

function trackOpening(opening: Search.IndexedOpening, id: string) {
  const board = Boards.boardOf(opening.boardUrl);
  return Work.runStudioCommand(Jobs.addJob, {
    id,
    url: opening.url,
    read: Boolean(board && opening.id),
    ...(board && opening.id ? { readUrl: Boards.postingUrlOf(board, opening.id) } : {}),
    ...(opening.uniqueName === undefined ? {} : { matchByName: opening.uniqueName }),
    company: opening.companyName,
    title: opening.title,
    place: opening.place,
  });
}

export const action = UiSchema.TaggedEnum({
  Watch: watchChange.fields,
  Track: { opening: indexedOpening },
  Index: {},
});
export const result = Schema.Struct({ problem: Schema.String, jobId: Schema.String });

export class SaveCompanies extends Command.Service<SaveCompanies>()('StudioJobs/SaveCompanies', {
  args: { action },
  success: result,
}) {
  static readonly layer = this.toLayer(
    Work.withSyncClient(({ action: request }) =>
      action.match(request, {
        Watch: (change) =>
          toggleCompany(change).pipe(Effect.map((problem) => ({ problem, jobId: '' }))),
        Track: ({ opening }) =>
          Effect.gen(function* () {
            const jobId = yield* JobAdd.newJobId;
            const problem = yield* trackOpening(opening, jobId);
            return { jobId, problem };
          }),
        Index: () =>
          Work.runStudioCommand(BoardIndex.indexDirectory, {}).pipe(
            Effect.map((problem) => ({ problem, jobId: '' })),
          ),
      }),
    ),
  );
}
