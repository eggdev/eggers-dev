import * as Filters from '@features/studio/model/companies-filters';
import * as JobAdd from '@features/studio/model/job-add-screen';
import * as Work from '@features/studio/model/jobs-screen';
import * as Routes from '@repo/application/ui/routes';
import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as Search from '@repo/jobs/contract/board-search';
import * as Boards from '@repo/jobs/contract/boards';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Query from '@repo/jobs/types/studio-query';
import * as Fields from '@repo/sync/contract/fields';
import * as StudioHttp from '@repo/sync/ui/studio-http';
import { Effect, Schema, Stream } from 'effect';
import { Command, Router, Subscription, UiSchema } from 'effect/ui';

const optional = Schema.optionalKey(Schema.String);
export const browseProps = Schema.Struct({
  view: optional,
  watched: optional,
  q: optional,
  sector: optional,
  size: optional,
  sort: optional,
  dir: optional,
  hasOpenings: optional,
  keywords: optional,
  place: optional,
  workplace: optional,
  posted: optional,
  openingSort: optional,
  hasPay: optional,
  softwareOnly: optional,
  pulseVersion: Schema.Int,
});

export type BrowseSearch = Omit<typeof browseProps.Type, 'pulseVersion'>;
export const defaultDirectory = {
  q: '',
  sector: '',
  size: '',
  sort: 'recent',
  dir: 'desc',
  watched: '',
  hasOpenings: '',
};
export const defaultOpenings = {
  keywords: '',
  place: '',
  workplace: 'all',
  posted: 'any',
  openingSort: 'newest:desc',
  hasPay: '',
  softwareOnly: '',
};
const yesNo = (value: string | undefined) => (value === 'yes' || value === 'no' ? value : '');

export function browseFilters(props: BrowseSearch) {
  const sort = Query.companySorts.find((item) => item === props.sort) ?? 'recent';
  const defaultDirection = sort === 'name' ? 'asc' : 'desc';
  const dir = props.dir === 'asc' || props.dir === 'desc' ? props.dir : defaultDirection;
  const view: 'jobs' | 'companies' = props.view === 'jobs' ? 'jobs' : 'companies';
  const size: Metadata.CompanySizeBand | '' =
    Metadata.sizeBands.find((item) => item === props.size) ?? '';
  return {
    view,
    q: props.q ?? '',
    sector: props.sector ?? '',
    size,
    sort,
    dir,
    watched: yesNo(props.watched),
    hasOpenings: yesNo(props.hasOpenings),
    keywords: props.keywords ?? '',
    place: props.place ?? '',
    workplace:
      Filters.workplaceFilterOptions.find((item) => item.value === props.workplace)?.value ?? 'all',
    posted: Filters.postedFilterOptions.find((item) => item.value === props.posted)?.value ?? 'any',
    openingSort:
      Filters.openingSortOptions.find(
        (item) =>
          item.value === props.openingSort || item.value.split(':')[0] === props.openingSort,
      )?.value ?? 'newest:desc',
    hasPay: props.hasPay === 'true' ? 'true' : '',
    softwareOnly: props.softwareOnly === 'true' ? 'true' : '',
  };
}

export type BrowseFilters = ReturnType<typeof browseFilters>;

export function filterCount(filters: BrowseFilters) {
  if (filters.view === 'jobs') {
    return [
      filters.keywords.trim(),
      filters.place.trim(),
      filters.workplace !== defaultOpenings.workplace,
      filters.posted !== defaultOpenings.posted,
      filters.openingSort !== defaultOpenings.openingSort,
      filters.hasPay,
      filters.softwareOnly,
    ].filter(Boolean).length;
  }
  return [
    filters.q.trim(),
    filters.sector.trim(),
    filters.size,
    filters.sort !== defaultDirectory.sort || filters.dir !== defaultDirectory.dir,
    filters.watched,
    filters.hasOpenings,
  ].filter(Boolean).length;
}

export function browseHref(props: BrowseSearch, change: Partial<BrowseSearch>) {
  const next = { ...browseFilters(props), ...change };
  const search = {
    ...next,
    view: next.view === 'jobs' ? 'jobs' : '',
    sort: next.sort === 'recent' ? '' : next.sort,
    dir: next.dir === (next.sort === 'name' ? 'asc' : 'desc') ? '' : next.dir,
    workplace: next.workplace === 'all' ? '' : next.workplace,
    posted: next.posted === 'any' ? '' : next.posted,
    openingSort: next.openingSort === 'newest:desc' ? '' : next.openingSort,
  };
  return Routes.WebRoute.Companies.href({
    search: Object.fromEntries(Object.entries(search).filter(([, value]) => value)),
  });
}

export function companyQueryOf(state: BrowseFilters): Query.CompaniesQuery {
  return {
    q: state.q.trim(),
    sector: state.sector.trim(),
    size: state.size || undefined,
    sort: state.sort,
    dir: state.dir,
    watched: state.watched ? state.watched === 'yes' : undefined,
    hasOpenings: state.hasOpenings ? state.hasOpenings === 'yes' : undefined,
    limit: Work.pageSize,
  };
}

export function openingsQueryOf(
  input: Pick<BrowseFilters, 'keywords' | 'place'> & {
    workplace: string;
    posted: string;
    openingSort: string;
    hasPay: boolean;
    softwareOnly: boolean;
  },
  cursor?: string,
): Search.BoardSearchQuery {
  const { sortBy, sortDir } = Filters.parseOpeningSortOption(input.openingSort);
  return {
    q: [input.keywords.trim(), input.place.trim()].filter(Boolean).join(' '),
    workplace: input.workplace,
    posted: input.posted,
    sort: sortBy,
    dir: sortDir,
    cursor,
    pageSize: Work.pageSize,
    hasPay: input.hasPay,
    softwareOnly: input.softwareOnly,
  };
}

export const indexedQuery = (filters: BrowseFilters, cursor?: string) =>
  openingsQueryOf(
    {
      ...filters,
      hasPay: Boolean(filters.hasPay),
      softwareOnly: Boolean(filters.softwareOnly),
    },
    cursor,
  );
const directoryKeyOf = (filters: BrowseFilters) => JSON.stringify(companyQueryOf(filters));
export const openingsKeyOf = (filters: BrowseFilters) => JSON.stringify(indexedQuery(filters));
export const openingKey = (opening: Pick<Search.IndexedOpening, 'boardId' | 'id'>) =>
  JSON.stringify([opening.boardId, opening.id]);
const readKey = (key: string, pulse: number, revision: number) =>
  JSON.stringify([key, pulse, revision]);
export function currentReadKey(
  filters: BrowseFilters,
  pulse: number,
  revision: number,
  jobs: boolean,
) {
  return readKey(jobs ? openingsKeyOf(filters) : directoryKeyOf(filters), pulse, revision);
}

type ReplaceCompanySearch = { readonly service: 'StudioJobs/ReplaceCompanySearch' };
export const ReplaceCompanySearch = Command.Service<ReplaceCompanySearch>()(
  'StudioJobs/ReplaceCompanySearch',
  { args: { href: Schema.String }, success: Router.Outcome },
);
export const replaceCompanySearchLayer = ReplaceCompanySearch.toLayer(
  Effect.map(
    Router.Router,
    (router) =>
      ({ href }) =>
        router.navigate(href, { replace: true }),
  ),
);

export function appendUnique<A>(
  loaded: ReadonlyArray<A>,
  incoming: ReadonlyArray<A>,
  key: (row: A) => string,
): A[] {
  const rows = new Map(loaded.map((row) => [key(row), row]));
  for (const row of incoming) {
    rows.set(key(row), row);
  }
  return [...rows.values()];
}

export const cursorLoad = Schema.Struct({ key: Schema.String, cursor: Schema.String });

export function pageReads<A, E, R, M>(
  name: string,
  key: string,
  loaded: boolean,
  load: typeof cursorLoad.Type | null,
  read: (cursor?: string) => Effect.Effect<A, E, R>,
  received: (result: { key: string; cursor: string | null; page: A | null; problem: string }) => M,
  problemOf: (error: E) => string,
  debounce = false,
) {
  const subscription = (cursor: string | null) =>
    Subscription.make(cursor ? `${name}-more` : name, [key, cursor], () =>
      Stream.fromEffect(
        (debounce && !cursor ? Effect.sleep('200 millis') : Effect.void).pipe(
          Effect.andThen(read(cursor ?? undefined)),
          Effect.match({
            onSuccess: (page) => received({ key, cursor, page, problem: '' }),
            onFailure: (error) => received({ key, cursor, page: null, problem: problemOf(error) }),
          }),
        ),
      ),
    );
  if (loaded) {
    return load?.key === key ? [subscription(load.cursor)] : [];
  }
  return [subscription(null)];
}

const boardOpeningSchema = Schema.declare(
  (value): value is BoardOpenings.BoardOpening =>
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'id') === 'string' &&
    typeof Reflect.get(value, 'title') === 'string' &&
    typeof Reflect.get(value, 'url') === 'string',
);

export const boardOpeningsPayload = Schema.declare((value): value is BoardOpenings.BoardOpenings =>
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

export function readCompanyBoard(boardUrl: string) {
  const query = new URLSearchParams({ url: boardUrl });
  return StudioHttp.StudioHttp.pipe(
    Effect.flatMap((http) =>
      http.getJson(`${BoardOpenings.readBoardOpenings.path}?${query}`, boardOpeningsPayload),
    ),
  );
}

export function fetchCompanyBoard(boardUrl: string) {
  return readCompanyBoard(boardUrl).pipe(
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
  readonly hasPay: string;
  readonly softwareOnly: string;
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

export function trackOpening(
  opening: Pick<
    Search.IndexedOpening,
    'boardUrl' | 'id' | 'url' | 'uniqueName' | 'companyName' | 'title' | 'place'
  >,
  id: string,
) {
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
