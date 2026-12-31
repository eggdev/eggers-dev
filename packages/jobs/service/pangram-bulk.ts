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

function isPlainObject(value: unknown): value is object {
  return Boolean(value) && typeof value === 'object' && !globalThis.Array.isArray(value);
}

function validateBulkFailedCount(payload: unknown): PangramFailed | null {
  if (!isPlainObject(payload) || !('failed' in payload)) {
    return null;
  }
  const raw = Reflect.get(payload, 'failed');
  if (raw === undefined) {
    return null;
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    return fail('unreadable', 'Pangram bulk status returned a non-integer failed count.');
  }
  return raw > 0 ? fail('rejected', 'Pangram bulk job reported failed items.') : null;
}

function validateBulkIdMatch(payload: object, expectedBulkId: string | null): PangramFailed | null {
  if (expectedBulkId === null || !('bulk_id' in payload)) {
    return null;
  }
  const raw = Reflect.get(payload, 'bulk_id');
  if (typeof raw !== 'string' || raw.trim() !== expectedBulkId) {
    return fail('unreadable', 'Pangram bulk response returned a mismatched bulk_id.');
  }
  return null;
}

function validateBulkEnvelope<Check>(
  cfg: PangramBulkConfig<Check>,
  payload: unknown,
  requireCompletedStage: boolean,
  expectedBulkId: string | null,
): PangramFailed | null {
  if (!isPlainObject(payload)) {
    return fail('unreadable', 'Pangram bulk response returned a non-object payload.');
  }
  const idMismatch = validateBulkIdMatch(payload, expectedBulkId);
  if (idMismatch) {
    return idMismatch;
  }
  const status = cfg.statusOf(payload);
  const stage = cfg.stageOf(payload);
  if (status === null || stage === null) {
    return fail('unreadable', 'Pangram bulk response returned a non-string status or stage.');
  }
  const lower = status.toLowerCase();
  if (
    isFailedStatus(lower) ||
    stage === 'STAGE_FAILED' ||
    ('error' in payload && (Reflect.get(payload, 'error') ?? null) !== null)
  ) {
    return fail('rejected', 'Pangram bulk job reported a failure status or stage.');
  }
  if (
    requireCompletedStage &&
    ((stage !== '' && stage !== 'STAGE_SUCCESS') || (lower !== '' && !isCompletedStatus(lower)))
  ) {
    return fail('unreadable', 'Pangram completed bulk response lacked completion metadata.');
  }
  return validateBulkFailedCount(payload);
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
    const status = cfg.statusOf(created);
    const ready = status !== null && isCompletedStatus(status.toLowerCase());
    const problem = validateBulkEnvelope(cfg, created, ready, null);
    if (problem) {
      return yield* problem;
    }
    const decoded = decodeBulkCreated(created);
    const bulkId = Option.isSome(decoded) ? decoded.value.bulk_id.trim() : '';
    if (bulkId === '') {
      return yield* fail('unreadable', 'Pangram bulk submission lacked a valid bulk_id.');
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
      const ready = status !== null && isCompletedStatus(status.toLowerCase());
      const problem = validateBulkEnvelope(cfg, polled, ready, bulkId);
      if (problem) {
        return yield* problem;
      }
      if (ready) {
        return;
      }
    }
    return yield* fail('no-answer', 'Pangram bulk polling exceeded bounded wait.');
  });
}

function resolveIndexField(
  entry: object,
  total: number,
  seenIndices: Set<number>,
): {
  readonly ok: true;
  readonly id: string | null;
  readonly items: ReadonlyArray<PangramBulkItem>;
} | null {
  if (!('index' in entry)) {
    return { ok: true, id: null, items: [] };
  }
  const rawIndex = Reflect.get(entry, 'index');
  if (rawIndex === undefined) {
    return { ok: true, id: null, items: [] };
  }
  if (
    typeof rawIndex !== 'number' ||
    !Number.isInteger(rawIndex) ||
    rawIndex < 0 ||
    rawIndex >= total ||
    seenIndices.has(rawIndex)
  ) {
    return null;
  }
  seenIndices.add(rawIndex);
  return { ok: true, id: String(rawIndex), items: [] };
}

function resolveBulkEntryId<Check>(
  entry: object,
  normalizedItems: ReadonlyArray<PangramBulkItem>,
  idSet: ReadonlySet<string>,
  seenIds: ReadonlyMap<string, Check>,
  seenIndices: Set<number>,
): string | null {
  const indexRes = resolveIndexField(entry, normalizedItems.length, seenIndices);
  if (indexRes === null) {
    return null;
  }
  const mappedByIndex =
    indexRes.id === null ? null : (normalizedItems[Number(indexRes.id)]?.id ?? null);
  const rawId = 'id' in entry ? Reflect.get(entry, 'id') : undefined;
  let explicitId: string | null = null;
  if (rawId !== undefined && rawId !== null) {
    if (typeof rawId !== 'string') {
      return null;
    }
    const trimmed = rawId.trim();
    if (!idSet.has(trimmed)) {
      return null;
    }
    explicitId = trimmed;
  }
  if (explicitId !== null && mappedByIndex !== null && explicitId !== mappedByIndex) {
    return null;
  }
  const resolved = explicitId ?? mappedByIndex;
  return resolved !== null && !seenIds.has(resolved) ? resolved : null;
}

function validateBulkItemMeta<Check>(
  cfg: PangramBulkConfig<Check>,
  entry: object,
): PangramFailed | null {
  const entryStage = cfg.stageOf(entry);
  const entryStatus = cfg.statusOf(entry);
  if (entryStage === null || entryStatus === null) {
    return fail('unreadable', 'Pangram bulk item returned a non-string stage or status.');
  }
  const lowerStatus = entryStatus.toLowerCase();
  if (
    entryStage === 'STAGE_FAILED' ||
    isFailedStatus(lowerStatus) ||
    (Reflect.get(entry, 'error') ?? null) !== null
  ) {
    return fail('rejected', 'Pangram bulk item reported a failure.');
  }
  if (
    (entryStage !== '' && entryStage !== 'STAGE_SUCCESS') ||
    (lowerStatus !== '' && !isCompletedStatus(lowerStatus))
  ) {
    return fail('unreadable', 'Pangram bulk item did not report completion.');
  }
  return null;
}

function parseBulkEntry<Check>(
  cfg: PangramBulkConfig<Check>,
  entry: unknown,
  normalizedItems: ReadonlyArray<PangramBulkItem>,
  idSet: ReadonlySet<string>,
  into: Map<string, Check>,
  seenIndices: Set<number>,
): Effect.Effect<void, PangramFailed> {
  if (!isPlainObject(entry)) {
    return Effect.fail(fail('unreadable', 'Pangram bulk result entry was not an object.'));
  }
  const metaProblem = validateBulkItemMeta(cfg, entry);
  if (metaProblem) {
    return Effect.fail(metaProblem);
  }
  const resolvedId = resolveBulkEntryId(entry, normalizedItems, idSet, into, seenIndices);
  if (resolvedId === null) {
    return Effect.fail(
      fail('unreadable', 'Pangram bulk item had an invalid, mismatched, or duplicate identifier.'),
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
  bulkId: string,
  normalizedItems: ReadonlyArray<PangramBulkItem>,
  idSet: ReadonlySet<string>,
  into: Map<string, Check>,
  seenIndices: Set<number>,
): Effect.Effect<number, PangramFailed> {
  return Effect.gen(function* () {
    const envProblem = validateBulkEnvelope(cfg, page, true, bulkId);
    if (envProblem) {
      return yield* envProblem;
    }
    if (!isPlainObject(page)) {
      return yield* fail('unreadable', 'Pangram bulk results returned a non-object payload.');
    }
    if ('failed_items' in page) {
      const failedItems = Reflect.get(page, 'failed_items');
      if (failedItems !== undefined) {
        if (!globalThis.Array.isArray(failedItems)) {
          return yield* fail('unreadable', 'Pangram bulk failed_items was not an array.');
        }
        if (failedItems.length > 0) {
          return yield* fail('rejected', 'Pangram bulk results reported failed_items.');
        }
      }
    }
    const rawItems = Reflect.get(page, 'items');
    if (!globalThis.Array.isArray(rawItems)) {
      return yield* fail('unreadable', 'Pangram bulk results lacked an items array.');
    }
    for (const entry of rawItems) {
      yield* parseBulkEntry(cfg, entry, normalizedItems, idSet, into, seenIndices);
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
    const seenIndices = new Set<number>();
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
      const count = yield* parseBulkResultsPage(
        cfg,
        page,
        bulkId,
        normalizedItems,
        idSet,
        byId,
        seenIndices,
      );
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
