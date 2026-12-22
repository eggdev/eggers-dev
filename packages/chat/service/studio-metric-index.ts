import * as StudioMetricHash from '@repo/chat/service/studio-metric-hash';
import type { ChatBucketIndex, ChatExactHashState } from '@repo/chat/service/studio-metric-hash';
import * as StudioMetricReduce from '@repo/chat/service/studio-metric-reduce';
import * as StudioMetricRel from '@repo/chat/service/studio-metric-rel';
import type { GroupedChatOccurrence } from '@repo/chat/service/studio-metric-tails';

/**
 * Deduplicated, candidate-filtered source indexing for Studio chat claim-group
 * matching so large `extraTail` sets stay linear across repeated or distinct metrics.
 */

export type UniqueChatSrc = {
  readonly sample: GroupedChatOccurrence;
  readonly groupIds: number[];
  readonly groupIdSet: Set<number>;
};

export type ChatSrcIndex = ChatBucketIndex<UniqueChatSrc>;

export type ChatCandStemScope = {
  readonly candDigits: Set<string>;
  readonly candAllStems: Set<string>;
  readonly candOwnByDigit: Map<string, Set<string>>;
  readonly hasCandExtra: boolean;
};

type ChatExtraIdCache = {
  readonly bySet: Map<ReadonlySet<string>, number>;
  readonly byKey: Map<string, number>;
  nextId: number;
};

const chatExtraIdOf = (extra: ReadonlySet<string> | undefined, cache: ChatExtraIdCache): number => {
  if (!extra || extra.size === 0) {
    return 0;
  }
  const hit = cache.bySet.get(extra);
  if (hit !== undefined) {
    return hit;
  }
  const key = StudioMetricReduce.sortedUnique(extra);
  let id = cache.byKey.get(key);
  if (id === undefined) {
    id = cache.nextId;
    cache.nextId += 1;
    cache.byKey.set(key, id);
  }
  cache.bySet.set(extra, id);
  return id;
};

const chatOccSig = (occ: GroupedChatOccurrence, extraIds: ChatExtraIdCache): string =>
  `${occ.digits}\0${occ.plus ? '1' : '0'}\0${occ.rel}\0${StudioMetricReduce.sortedUnique(occ.aliasPairs)}\0${StudioMetricReduce.sortedUnique(occ.nounPairs)}\0${StudioMetricReduce.sortedUnique(occ.subjectStems)}\0${StudioMetricReduce.sortedUnique(occ.tailStems)}\0${chatExtraIdOf(occ.extraTail, extraIds)}`;

const addToChatSet = (dst: Set<string>, xs: Iterable<string>, also?: Set<string>): void => {
  for (const s of xs) {
    dst.add(s);
    also?.add(s);
  }
};

/** Collects candidate digits and queried stems to project chat `extraTail` sets linearly. */
export function collectChatCandStemScope(
  candOccs: ReadonlyArray<GroupedChatOccurrence>,
): ChatCandStemScope {
  const candDigits = new Set<string>();
  const candAllStems = new Set<string>();
  const candOwnByDigit = new Map<string, Set<string>>();
  const seenExtras = new Set<ReadonlySet<string>>();
  let hasCandExtra = false;
  for (const cand of candOccs) {
    candDigits.add(cand.digits);
    const own = candOwnByDigit.get(cand.digits) ?? new Set<string>();
    candOwnByDigit.set(cand.digits, own);
    addToChatSet(candAllStems, cand.subjectStems, own);
    addToChatSet(candAllStems, cand.tailStems, own);
    if (cand.extraTail && cand.extraTail.size > 0) {
      hasCandExtra = true;
      if (!seenExtras.has(cand.extraTail)) {
        seenExtras.add(cand.extraTail);
        addToChatSet(candAllStems, cand.extraTail);
      }
    }
  }
  return { candDigits, candAllStems, candOwnByDigit, hasCandExtra };
}

function dedupChatSourceEntries(
  sourceOccs: ReadonlyArray<GroupedChatOccurrence>,
  candDigits: ReadonlySet<string>,
): UniqueChatSrc[] {
  const extraIds: ChatExtraIdCache = { bySet: new Map(), byKey: new Map(), nextId: 1 };
  const bySig = new Map<string, UniqueChatSrc>();
  const out: UniqueChatSrc[] = [];
  for (const src of sourceOccs) {
    if (!candDigits.has(src.digits)) {
      continue;
    }
    const sig = chatOccSig(src, extraIds);
    const existing = bySig.get(sig);
    if (existing) {
      if (!existing.groupIdSet.has(src.groupId)) {
        existing.groupIdSet.add(src.groupId);
        existing.groupIds.push(src.groupId);
      }
      continue;
    }
    const entry: UniqueChatSrc = {
      sample: src,
      groupIds: [src.groupId],
      groupIdSet: new Set([src.groupId]),
    };
    bySig.set(sig, entry);
    out.push(entry);
  }
  return out;
}

const getActiveChatExtra = (
  extra: ReadonlySet<string>,
  scope: ChatCandStemScope,
  cache: Map<ReadonlySet<string>, string[]>,
): string[] => {
  const hit = cache.get(extra);
  if (hit) {
    return hit;
  }
  const active = [...extra].filter((s) => scope.candAllStems.has(s));
  cache.set(extra, active);
  return active;
};

function activeChatExtraForEntry(
  src: GroupedChatOccurrence,
  scope: ChatCandStemScope,
  cache: Map<ReadonlySet<string>, string[]>,
): string[] {
  if (!src.extraTail || src.extraTail.size === 0) {
    return [];
  }
  const active = getActiveChatExtra(src.extraTail, scope, cache);
  const own =
    !scope.hasCandExtra && active.length > 64 ? scope.candOwnByDigit.get(src.digits) : undefined;
  if (!own || Math.min(active.length, own.size) > 128) {
    return active;
  }
  return own.size < active.length
    ? [...own].filter((s) => src.extraTail?.has(s))
    : active.filter((s) => own.has(s));
}

function recordChatExtraBucket(
  src: GroupedChatOccurrence,
  active: ReadonlyArray<string>,
  entry: UniqueChatSrc,
  scope: ChatCandStemScope,
  activeCache: Map<ReadonlySet<string>, string[]>,
  seenExtraSets: Set<ReadonlySet<string>>,
  extraBySetAndDigit: Map<ReadonlySet<string>, Map<string, UniqueChatSrc[]>>,
  extraSetsByDigit: Map<string, ReadonlySet<string>[]>,
  extraSetsByStem: Map<string, ReadonlySet<string>[]>,
  stemFreq: Map<string, number>,
  extraWeight: number,
): void {
  const extra = src.extraTail;
  if (!extra || active.length === 0) {
    return;
  }
  const byDigit = extraBySetAndDigit.get(extra) ?? new Map<string, UniqueChatSrc[]>();
  extraBySetAndDigit.set(extra, byDigit);
  if (!byDigit.has(src.digits)) {
    StudioMetricReduce.pushArr(extraSetsByDigit, src.digits, extra);
  }
  StudioMetricReduce.pushArr(byDigit, src.digits, entry);
  if (!seenExtraSets.has(extra)) {
    seenExtraSets.add(extra);
    for (const s of getActiveChatExtra(extra, scope, activeCache)) {
      StudioMetricReduce.pushArr(extraSetsByStem, s, extra);
      stemFreq.set(s, (stemFreq.get(s) ?? 0) + extraWeight);
    }
  }
}

function recordChatOwnStems(
  src: GroupedChatOccurrence,
  entry: UniqueChatSrc,
  active: ReadonlyArray<string>,
  inlineExtra: boolean,
  candAllStems: ReadonlySet<string>,
  byDigitOwnStem: Map<string, UniqueChatSrc[]>,
  stemFreq: Map<string, number>,
): void {
  for (const s of new Set([
    ...src.subjectStems,
    ...src.tailStems,
    ...(inlineExtra ? active : []),
  ])) {
    if (inlineExtra || !src.extraTail?.has(s) || !candAllStems.has(s)) {
      StudioMetricReduce.pushArr(byDigitOwnStem, `${src.digits}\0${s}`, entry);
      stemFreq.set(s, (stemFreq.get(s) ?? 0) + 1);
    }
  }
}

/** Deduplicates chat sources first, filters `extraTail` to queried stems, then indexes buckets linearly. */
export function indexUniqueChatSources(
  sourceOccs: ReadonlyArray<GroupedChatOccurrence>,
  scope: ChatCandStemScope,
  hashState: ChatExactHashState,
): ChatSrcIndex {
  const emptyByDigits = new Map<string, UniqueChatSrc[]>();
  const byDigitOwnStem = new Map<string, UniqueChatSrc[]>();
  const extraBySetAndDigit = new Map<ReadonlySet<string>, Map<string, UniqueChatSrc[]>>();
  const extraSetsByStem = new Map<string, ReadonlySet<string>[]>();
  const extraSetsByDigit = new Map<string, ReadonlySet<string>[]>();
  const exactByDigitHash = new Map<string, UniqueChatSrc[]>();
  const seenExtraSets = new Set<ReadonlySet<string>>();
  const activeCache = new Map<ReadonlySet<string>, string[]>();
  const stemFreq = new Map<string, number>();
  const uniqueEntries = dedupChatSourceEntries(sourceOccs, scope.candDigits);
  const entryActives = uniqueEntries.map((e) =>
    activeChatExtraForEntry(e.sample, scope, activeCache),
  );
  const bigUniqueUses = new Map<ReadonlySet<string>, number>();
  for (const [idx, entry] of uniqueEntries.entries()) {
    const extra = entry.sample.extraTail;
    if (extra && (entryActives[idx]?.length ?? 0) > 64) {
      bigUniqueUses.set(extra, (bigUniqueUses.get(extra) ?? 0) + 1);
    }
  }
  for (const [idx, entry] of uniqueEntries.entries()) {
    const src = entry.sample;
    if (!StudioMetricRel.chatOccHasAnyStem(src)) {
      StudioMetricReduce.pushArr(emptyByDigits, src.digits, entry);
      continue;
    }
    StudioMetricReduce.pushArr(
      exactByDigitHash,
      StudioMetricHash.chatSrcExactKeyOf(src, hashState),
      entry,
    );
    const active = entryActives[idx] ?? [];
    const inlineExtra =
      active.length <= 64 ||
      (src.extraTail !== undefined && (bigUniqueUses.get(src.extraTail) ?? 0) <= 64);
    recordChatOwnStems(
      src,
      entry,
      active,
      inlineExtra,
      scope.candAllStems,
      byDigitOwnStem,
      stemFreq,
    );
    if (!inlineExtra) {
      recordChatExtraBucket(
        src,
        active,
        entry,
        scope,
        activeCache,
        seenExtraSets,
        extraBySetAndDigit,
        extraSetsByDigit,
        extraSetsByStem,
        stemFreq,
        src.extraTail ? (bigUniqueUses.get(src.extraTail) ?? 1) : 1,
      );
    }
  }
  return {
    emptyByDigits,
    byDigitOwnStem,
    extraBySetAndDigit,
    extraSetsByStem,
    extraSetsByDigit,
    exactByDigitHash,
    countCache: new Map(),
    stemFreq,
    rarestByExtra: new Map(),
  };
}
