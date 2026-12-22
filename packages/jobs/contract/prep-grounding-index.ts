import * as PrepGroundingHash from '@repo/jobs/contract/prep-grounding-hash';
import type { BucketIndex, ExactHashState } from '@repo/jobs/contract/prep-grounding-hash';
import * as PrepGroundingReduce from '@repo/jobs/contract/prep-grounding-reduce';
import * as PrepGroundingRel from '@repo/jobs/contract/prep-grounding-rel';
import type { GroupedOccurrence, StemSet } from '@repo/jobs/contract/prep-grounding-tails';

/**
 * Deduplicated, candidate-filtered source indexing for claim-group matching
 * so large `extraTail` sets stay linear across repeated or distinct metrics.
 */

export type UniqueSrc = {
  readonly sample: GroupedOccurrence;
  readonly groupIds: number[];
  readonly groupIdSet: Set<number>;
};

export type SrcIndex = BucketIndex<UniqueSrc>;

export type CandStemScope = {
  readonly candDigits: Set<string>;
  readonly candAllStems: Set<string>;
  readonly candOwnByDigit: Map<string, Set<string>>;
  readonly hasCandExtra: boolean;
};

const addToSet = (dst: Set<string>, xs: Iterable<string>, also?: Set<string>): void => {
  for (const s of xs) {
    dst.add(s);
    also?.add(s);
  }
};

/** Collects candidate digits and queried stems to project source `extraTail` sets linearly. */
export function collectCandStemScope(candOccs: ReadonlyArray<GroupedOccurrence>): CandStemScope {
  const candDigits = new Set<string>();
  const candAllStems = new Set<string>();
  const candOwnByDigit = new Map<string, Set<string>>();
  const seenExtras = new Set<StemSet>();
  let hasCandExtra = false;
  for (const cand of candOccs) {
    candDigits.add(cand.digits);
    const own = candOwnByDigit.get(cand.digits) ?? new Set<string>();
    candOwnByDigit.set(cand.digits, own);
    addToSet(candAllStems, cand.subjectStems, own);
    addToSet(candAllStems, cand.tailStems, own);
    if (cand.extraTail && cand.extraTail.size > 0) {
      hasCandExtra = true;
      if (!seenExtras.has(cand.extraTail)) {
        seenExtras.add(cand.extraTail);
        addToSet(candAllStems, cand.extraTail);
      }
    }
  }
  return { candDigits, candAllStems, candOwnByDigit, hasCandExtra };
}

type ExtraIdCache = {
  readonly bySet: Map<StemSet, number>;
  readonly byKey: Map<string, number>;
  nextId: number;
};

const sortedKey = (xs: Iterable<string>): string => [...new Set(xs)].toSorted().join('\u0001');

const extraIdOf = (extra: StemSet | undefined, cache: ExtraIdCache): number => {
  if (!extra || extra.size === 0) {
    return 0;
  }
  const hit = cache.bySet.get(extra);
  if (hit !== undefined) {
    return hit;
  }
  const key = sortedKey(extra);
  let id = cache.byKey.get(key);
  if (id === undefined) {
    id = cache.nextId;
    cache.nextId += 1;
    cache.byKey.set(key, id);
  }
  cache.bySet.set(extra, id);
  return id;
};

const occSigOf = (occ: GroupedOccurrence, extraIds: ExtraIdCache): string =>
  `${occ.digits}\0${occ.plus ? '1' : '0'}\0${occ.rel}\0${sortedKey(occ.aliasPairs)}\0${sortedKey(occ.nounPairs)}\0${sortedKey(occ.subjectStems)}\0${sortedKey(occ.tailStems)}\0${extraIdOf(occ.extraTail, extraIds)}`;

function dedupSourceEntries(
  sourceOccs: ReadonlyArray<GroupedOccurrence>,
  candDigits: ReadonlySet<string>,
): UniqueSrc[] {
  const extraIds: ExtraIdCache = { bySet: new Map(), byKey: new Map(), nextId: 1 };
  const bySig = new Map<string, UniqueSrc>();
  const out: UniqueSrc[] = [];
  for (const src of sourceOccs) {
    if (!candDigits.has(src.digits)) {
      continue;
    }
    const sig = occSigOf(src, extraIds);
    const existing = bySig.get(sig);
    if (existing) {
      if (!existing.groupIdSet.has(src.groupId)) {
        existing.groupIdSet.add(src.groupId);
        existing.groupIds.push(src.groupId);
      }
      continue;
    }
    const entry: UniqueSrc = {
      sample: src,
      groupIds: [src.groupId],
      groupIdSet: new Set([src.groupId]),
    };
    bySig.set(sig, entry);
    out.push(entry);
  }
  return out;
}

const getActiveExtra = (
  extra: StemSet,
  scope: CandStemScope,
  cache: Map<StemSet, string[]>,
): string[] => {
  const hit = cache.get(extra);
  if (hit) {
    return hit;
  }
  const active = [...extra].filter((s) => scope.candAllStems.has(s));
  cache.set(extra, active);
  return active;
};

function activeExtraForEntry(
  src: GroupedOccurrence,
  scope: CandStemScope,
  cache: Map<StemSet, string[]>,
): string[] {
  if (!src.extraTail || src.extraTail.size === 0) {
    return [];
  }
  const active = getActiveExtra(src.extraTail, scope, cache);
  const own =
    !scope.hasCandExtra && active.length > 64 ? scope.candOwnByDigit.get(src.digits) : undefined;
  if (!own || Math.min(active.length, own.size) > 128) {
    return active;
  }
  return own.size < active.length
    ? [...own].filter((s) => src.extraTail?.has(s))
    : active.filter((s) => own.has(s));
}

function recordExtraBucket(
  src: GroupedOccurrence,
  active: ReadonlyArray<string>,
  entry: UniqueSrc,
  scope: CandStemScope,
  activeCache: Map<StemSet, string[]>,
  seenExtraSets: Set<StemSet>,
  extraBySetAndDigit: Map<StemSet, Map<string, UniqueSrc[]>>,
  extraSetsByDigit: Map<string, StemSet[]>,
  extraSetsByStem: Map<string, StemSet[]>,
  stemFreq: Map<string, number>,
  extraWeight: number,
): void {
  const extra = src.extraTail;
  if (!extra || active.length === 0) {
    return;
  }
  const byDigit = extraBySetAndDigit.get(extra) ?? new Map<string, UniqueSrc[]>();
  extraBySetAndDigit.set(extra, byDigit);
  if (!byDigit.has(src.digits)) {
    PrepGroundingReduce.pushArr(extraSetsByDigit, src.digits, extra);
  }
  PrepGroundingReduce.pushArr(byDigit, src.digits, entry);
  if (!seenExtraSets.has(extra)) {
    seenExtraSets.add(extra);
    for (const s of getActiveExtra(extra, scope, activeCache)) {
      PrepGroundingReduce.pushArr(extraSetsByStem, s, extra);
      stemFreq.set(s, (stemFreq.get(s) ?? 0) + extraWeight);
    }
  }
}

function recordOwnStems(
  src: GroupedOccurrence,
  entry: UniqueSrc,
  active: ReadonlyArray<string>,
  inlineExtra: boolean,
  candAllStems: ReadonlySet<string>,
  byDigitOwnStem: Map<string, UniqueSrc[]>,
  stemFreq: Map<string, number>,
): void {
  for (const s of new Set([
    ...src.subjectStems,
    ...src.tailStems,
    ...(inlineExtra ? active : []),
  ])) {
    if (inlineExtra || !src.extraTail?.has(s) || !candAllStems.has(s)) {
      PrepGroundingReduce.pushArr(byDigitOwnStem, `${src.digits}\0${s}`, entry);
      stemFreq.set(s, (stemFreq.get(s) ?? 0) + 1);
    }
  }
}

/** Deduplicates sources first, filters `extraTail` to queried stems, then indexes buckets linearly. */
export function indexUniqueSources(
  sourceOccs: ReadonlyArray<GroupedOccurrence>,
  scope: CandStemScope,
  hashState: ExactHashState,
): SrcIndex {
  const emptyByDigits = new Map<string, UniqueSrc[]>();
  const byDigitOwnStem = new Map<string, UniqueSrc[]>();
  const extraBySetAndDigit = new Map<StemSet, Map<string, UniqueSrc[]>>();
  const extraSetsByStem = new Map<string, StemSet[]>();
  const extraSetsByDigit = new Map<string, StemSet[]>();
  const exactByDigitHash = new Map<string, UniqueSrc[]>();
  const seenExtraSets = new Set<StemSet>();
  const activeCache = new Map<StemSet, string[]>();
  const stemFreq = new Map<string, number>();
  const uniqueEntries = dedupSourceEntries(sourceOccs, scope.candDigits);
  const entryActives = uniqueEntries.map((e) => activeExtraForEntry(e.sample, scope, activeCache));
  const bigUniqueUses = new Map<StemSet, number>();
  for (const [idx, entry] of uniqueEntries.entries()) {
    const extra = entry.sample.extraTail;
    if (extra && (entryActives[idx]?.length ?? 0) > 64) {
      bigUniqueUses.set(extra, (bigUniqueUses.get(extra) ?? 0) + 1);
    }
  }
  for (const [idx, entry] of uniqueEntries.entries()) {
    const src = entry.sample;
    if (!PrepGroundingRel.occHasAnyStem(src)) {
      PrepGroundingReduce.pushArr(emptyByDigits, src.digits, entry);
      continue;
    }
    PrepGroundingReduce.pushArr(
      exactByDigitHash,
      PrepGroundingHash.srcExactKeyOf(src, hashState),
      entry,
    );
    const active = entryActives[idx] ?? [];
    const inlineExtra =
      active.length <= 64 ||
      (src.extraTail !== undefined && (bigUniqueUses.get(src.extraTail) ?? 0) <= 64);
    recordOwnStems(src, entry, active, inlineExtra, scope.candAllStems, byDigitOwnStem, stemFreq);
    if (!inlineExtra) {
      recordExtraBucket(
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
