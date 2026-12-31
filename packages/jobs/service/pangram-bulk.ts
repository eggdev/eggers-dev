import { PangramFailed } from '@repo/jobs/types/pangram-failed';
import type { PangramProblem } from '@repo/jobs/types/pangram-failed';
import type { Duration } from 'effect';
import { Effect, Option, Schema } from 'effect';

/**
 * Pangram Bulk API (`/bulk` -> `/bulk/{bulk_id}` -> `/bulk/{bulk_id}/results`)
 * helper for batch human-written resume verification. Fails closed on missing,
 * duplicate, failed, or malformed batch items.
 */

export type PangramBulkItem = {
  readonly id: string;
  readonly text: string;
};

const maxBulkBatchItems = 1000;
const bulkResultsPageLimit = 100;

const bulkCreatedSchema = Schema.Struct({
  bulk_id: Schema.String,
});

const decodeBulkCreated = Schema.decodeUnknownOption(bulkCreatedSchema);

const fail = (problem: PangramProblem, detail: string) => new PangramFailed({ problem, detail });

type PangramJsonFetcher = (
  url: string,
  init: RequestInit,
  timeout: Duration.Input,
) => Effect.Effect<unknown, PangramFailed>;

type PangramBulkConfig<Check> = {
  readonly key: string;
  readonly bulkApiUrl: string;
  readonly bulkModel: string;
  readonly requestTimeout: Duration.Input;
  readonly bulkPollInterval: Duration.Input;
  readonly bulkMaxPolls: number;
  readonly fetchJson: PangramJsonFetcher;
  readonly parseCheck: (json: unknown) => Check | undefined;
  readonly stageOf: (payload: unknown) => string | null;
  readonly statusOf: (payload: unknown) => string | null;
};

const bulkBaseUrlOf = (bulkApiUrl: string): string => bulkApiUrl.replace(/\/+$/u, '');

const bulkStatusUrlOf = (bulkApiUrl: string, bulkId: string): string =>
  `${bulkBaseUrlOf(bulkApiUrl)}/${encodeURIComponent(bulkId)}`;

const bulkResultsUrlOf = (
  bulkApiUrl: string,
  bulkId: string,
  offset: number,
  limit: number,
): string =>
  `${bulkStatusUrlOf(bulkApiUrl, bulkId)}/results?offset=${String(offset)}&limit=${String(limit)}`;

const isFailedStatus = (lower: string): boolean =>
  lower === 'failed' || lower === 'cancelled' || lower === 'canceled';

const isCompletedStatus = (lower: string): boolean =>
  lower === 'succeeded' || lower === 'completed';

function validateBulkFailedCount(payload: unknown): PangramFailed | null {
  if (!payload || typeof payload !== 'object' || !('failed' in payload)) {
    return null;
  }
  const raw = Reflect.get(payload, 'failed');
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    return fail('unreadable', 'Pangram bulk status returned a non-integer failed count.');
  }
  return raw > 0 ? fail('rejected', 'Pangram bulk job reported failed items.') : null;
}

function validateBulkBatch(items: ReadonlyArray<PangramBulkItem>): Effect.Effect<
  {
    readonly normalizedItems: ReadonlyArray<PangramBulkItem>;
    readonly idSet: ReadonlySet<string>;
  },
  PangramFailed
> {
  if (items.length === 0 || items.length > maxBulkBatchItems) {
    return Effect.fail(fail('rejected', 'Pangram bulk batch must hold 1 to 1000 items.'));
  }
  const idSet = new Set<string>();
  const normalizedItems: PangramBulkItem[] = [];
  for (const item of items) {
    const cleanId = item.id.trim();
    if (cleanId === '' || idSet.has(cleanId) || item.text.trim() === '') {
      return Effect.fail(
        fail('rejected', 'Pangram bulk items require unique IDs and non-empty resume text.'),
      );
    }
    idSet.add(cleanId);
    normalizedItems.push({ id: cleanId, text: item.text });
  }
  return Effect.succeed({ normalizedItems, idSet });
}

function submitBulkJob<Check>(
  cfg: PangramBulkConfig<Check>,
  normalizedItems: ReadonlyArray<PangramBulkItem>,
): Effect.Effect<{ readonly bulkId: string; readonly ready: boolean }, PangramFailed> {
  return Effect.gen(function* () {
    const created = yield* cfg.fetchJson(
      bulkBaseUrlOf(cfg.bulkApiUrl),
      {
        method: 'POST',
        headers: {
          'x-api-key': cfg.key,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({ model: cfg.bulkModel, items: normalizedItems }),
      },
      cfg.requestTimeout,
    );
    const initialStatus = cfg.statusOf(created);
    if (initialStatus === null) {
      return yield* fail('unreadable', 'Pangram bulk submission returned a non-string status.');
    }
    const lower = initialStatus.toLowerCase();
    if (isFailedStatus(lower)) {
      return yield* fail('rejected', `Pangram bulk submission reported ${lower}.`);
    }
    const decoded = decodeBulkCreated(created);
    const bulkId = Option.isSome(decoded) ? decoded.value.bulk_id.trim() : '';
    if (bulkId === '') {
      return yield* fail('unreadable', 'Pangram bulk submission lacked a valid bulk_id.');
    }
    const ready = isCompletedStatus(lower);
    const countProblem = ready ? validateBulkFailedCount(created) : null;
    if (countProblem) {
      return yield* countProblem;
    }
    return { bulkId, ready };
  });
}

function pollBulkUntilReady<Check>(
  cfg: PangramBulkConfig<Check>,
  bulkId: string,
  alreadyReady: boolean,
): Effect.Effect<void, PangramFailed> {
  return Effect.gen(function* () {
    if (alreadyReady) {
      return;
    }
    const statusUrl = bulkStatusUrlOf(cfg.bulkApiUrl, bulkId);
    for (let attempt = 0; attempt < cfg.bulkMaxPolls; attempt += 1) {
      yield* Effect.sleep(cfg.bulkPollInterval);
      const polled = yield* cfg.fetchJson(
        statusUrl,
        { method: 'GET', headers: { 'x-api-key': cfg.key, accept: 'application/json' } },
        cfg.requestTimeout,
      );
      const status = cfg.statusOf(polled);
      if (status === null) {
        return yield* fail('unreadable', 'Pangram bulk status returned a non-string status.');
      }
      const lower = status.toLowerCase();
      if (isFailedStatus(lower)) {
        return yield* fail('rejected', `Pangram bulk job reported ${lower}.`);
      }
      if (isCompletedStatus(lower)) {
        const countProblem = validateBulkFailedCount(polled);
        if (countProblem) {
          return yield* countProblem;
        }
        return;
      }
    }
    return yield* fail('no-answer', 'Pangram bulk polling exceeded bounded wait.');
  });
}

function resolveBulkEntryId<Check>(
  entry: object,
  normalizedItems: ReadonlyArray<PangramBulkItem>,
  idSet: ReadonlySet<string>,
  seen: ReadonlyMap<string, Check>,
): string | null {
  const rawId = Reflect.get(entry, 'id');
  if (rawId !== undefined && rawId !== null) {
    if (typeof rawId !== 'string') {
      return null;
    }
    const trimmed = rawId.trim();
    return idSet.has(trimmed) && !seen.has(trimmed) ? trimmed : null;
  }
  const rawIndex = Reflect.get(entry, 'index');
  if (
    typeof rawIndex !== 'number' ||
    !Number.isInteger(rawIndex) ||
    rawIndex < 0 ||
    rawIndex >= normalizedItems.length
  ) {
    return null;
  }
  const mapped = normalizedItems[rawIndex]?.id ?? null;
  return mapped !== null && !seen.has(mapped) ? mapped : null;
}

function parseBulkEntry<Check>(
  cfg: PangramBulkConfig<Check>,
  entry: unknown,
  normalizedItems: ReadonlyArray<PangramBulkItem>,
  idSet: ReadonlySet<string>,
  into: Map<string, Check>,
): Effect.Effect<void, PangramFailed> {
  if (!entry || typeof entry !== 'object') {
    return Effect.fail(fail('unreadable', 'Pangram bulk result entry was not an object.'));
  }
  const entryStage = cfg.stageOf(entry);
  if (
    entryStage === null ||
    (entryStage !== '' && entryStage !== 'STAGE_SUCCESS' && entryStage !== 'STAGE_FAILED')
  ) {
    return Effect.fail(fail('unreadable', 'Pangram bulk item had an invalid stage.'));
  }
  if (entryStage === 'STAGE_FAILED' || (Reflect.get(entry, 'error') ?? null) !== null) {
    return Effect.fail(fail('rejected', 'Pangram bulk item reported a failure.'));
  }
  const resolvedId = resolveBulkEntryId(entry, normalizedItems, idSet, into);
  if (resolvedId === null) {
    return Effect.fail(
      fail('unreadable', 'Pangram bulk item had an invalid or duplicate identifier.'),
    );
  }
  const rawResult = 'result' in entry ? Reflect.get(entry, 'result') : entry;
  const parsed = cfg.parseCheck(rawResult);
  if (!parsed) {
    return Effect.fail(fail('unreadable', 'Pangram bulk item lacked valid score fields.'));
  }
  into.set(resolvedId, parsed);
  return Effect.void;
}

function parseBulkResultsPage<Check>(
  cfg: PangramBulkConfig<Check>,
  page: unknown,
  normalizedItems: ReadonlyArray<PangramBulkItem>,
  idSet: ReadonlySet<string>,
  into: Map<string, Check>,
): Effect.Effect<number, PangramFailed> {
  return Effect.gen(function* () {
    if (!page || typeof page !== 'object') {
      return yield* fail('unreadable', 'Pangram bulk results returned a non-object payload.');
    }
    const failedItems = 'failed_items' in page ? Reflect.get(page, 'failed_items') : undefined;
    if (failedItems !== undefined && failedItems !== null) {
      if (!globalThis.Array.isArray(failedItems)) {
        return yield* fail('unreadable', 'Pangram bulk failed_items was not an array.');
      }
      if (failedItems.length > 0) {
        return yield* fail('rejected', 'Pangram bulk results reported failed_items.');
      }
    }
    const rawItems = Reflect.get(page, 'items');
    if (!globalThis.Array.isArray(rawItems)) {
      return yield* fail('unreadable', 'Pangram bulk results lacked an items array.');
    }
    for (const entry of rawItems) {
      yield* parseBulkEntry(cfg, entry, normalizedItems, idSet, into);
    }
    return rawItems.length;
  });
}

/** Submits, polls, and collects paginated results for a Pangram Bulk API batch. */
export function runPangramBulkCheck<Check>(
  cfg: PangramBulkConfig<Check>,
  items: ReadonlyArray<PangramBulkItem>,
): Effect.Effect<ReadonlyMap<string, Check>, PangramFailed> {
  return Effect.gen(function* () {
    const { normalizedItems, idSet } = yield* validateBulkBatch(items);
    const { bulkId, ready } = yield* submitBulkJob(cfg, normalizedItems);
    yield* pollBulkUntilReady(cfg, bulkId, ready);

    const byId = new Map<string, Check>();
    const maxPages = Math.ceil(normalizedItems.length / bulkResultsPageLimit);
    for (
      let pageIndex = 0;
      pageIndex < maxPages && byId.size < normalizedItems.length;
      pageIndex += 1
    ) {
      const page = yield* cfg.fetchJson(
        bulkResultsUrlOf(cfg.bulkApiUrl, bulkId, byId.size, bulkResultsPageLimit),
        { method: 'GET', headers: { 'x-api-key': cfg.key, accept: 'application/json' } },
        cfg.requestTimeout,
      );
      const count = yield* parseBulkResultsPage(cfg, page, normalizedItems, idSet, byId);
      if (count === 0) {
        break;
      }
    }
    if (byId.size !== normalizedItems.length) {
      return yield* fail('unreadable', 'Pangram bulk results did not include every item.');
    }
    const ordered = new Map<string, Check>();
    for (const item of normalizedItems) {
      const check = byId.get(item.id);
      if (check) {
        ordered.set(item.id, check);
      }
    }
    return ordered;
  });
}
