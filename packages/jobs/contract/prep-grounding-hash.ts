/**
 * Order-independent 64-bit XOR set hashing and known-stem candidate projection
 * for O(1) exact-bucket matching in interview prep grounding.
 */

type HashPair = readonly [number, number];
type SetHash = { readonly h1: number; readonly h2: number; readonly size: number };

export type ExactHashState = {
  readonly stemHashes: Map<string, HashPair>;
  readonly extraHashes: Map<ReadonlySet<string>, SetHash>;
};

export const createExactHashState = (): ExactHashState => ({
  stemHashes: new Map(),
  extraHashes: new Map(),
});

const stemHashOf = (s: string, cache: Map<string, HashPair>): HashPair => {
  const hit = cache.get(s);
  if (hit) {
    return hit;
  }
  let h1 = 0x81_1c_9d_c5;
  let h2 = 0x9e_37_79_b9;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.codePointAt(i) ?? 0;
    h1 = Math.imul(h1 ^ c, 0x01_00_01_93);
    h2 = Math.imul(h2 ^ c, 0x85_eb_ca_6b);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 0x7f_eb_35_2d);
  h1 = (h1 ^ (h1 >>> 15)) >>> 0;
  h2 = Math.imul(h2 ^ (h2 >>> 13), 0xc2_b2_ae_35);
  h2 = (h2 ^ (h2 >>> 16)) >>> 0;
  const pair: HashPair = [h1, h2];
  cache.set(s, pair);
  return pair;
};

type HashOcc = {
  readonly digits: string;
  readonly plus: boolean;
  readonly rel: string;
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
  readonly subjectStems: ReadonlySet<string>;
  readonly tailStems: ReadonlySet<string>;
  readonly extraTail?: ReadonlySet<string>;
};

const sortedKey = (xs: Iterable<string>): string => [...new Set(xs)].toSorted().join('\u0001');

/** Builds a canonical deduplication signature for a source metric occurrence. */
export const occSigOf = (occ: HashOcc, extraSigCache: Map<ReadonlySet<string>, string>): string => {
  let extraSig = '';
  if (occ.extraTail && occ.extraTail.size > 0) {
    const hit = extraSigCache.get(occ.extraTail);
    extraSig = hit ?? sortedKey(occ.extraTail);
    if (hit === undefined) {
      extraSigCache.set(occ.extraTail, extraSig);
    }
  }
  return `${occ.digits}\0${occ.plus ? '1' : '0'}\0${occ.rel}\0${sortedKey(occ.aliasPairs)}\0${sortedKey(occ.nounPairs)}\0${sortedKey(occ.subjectStems)}\0${sortedKey(occ.tailStems)}\0${extraSig}`;
};

const extraSetHashOf = (extra: ReadonlySet<string>, state: ExactHashState): SetHash => {
  const hit = state.extraHashes.get(extra);
  if (hit) {
    return hit;
  }
  let h1 = 0;
  let h2 = 0;
  for (const s of extra) {
    const [a, b] = stemHashOf(s, state.stemHashes);
    h1 = (h1 ^ a) >>> 0;
    h2 = (h2 ^ b) >>> 0;
  }
  const res = { h1, h2, size: extra.size };
  state.extraHashes.set(extra, res);
  return res;
};

/** Computes an order-independent digit + exact stem-set hash key for `src`. */
export function srcExactKeyOf(src: HashOcc, state: ExactHashState): string {
  const base =
    src.extraTail && src.extraTail.size > 0
      ? extraSetHashOf(src.extraTail, state)
      : { h1: 0, h2: 0, size: 0 };
  let { h1, h2, size } = base;
  const seen = new Set<string>();
  const add = (set: ReadonlySet<string>): void => {
    for (const s of set) {
      if (!seen.has(s) && !src.extraTail?.has(s)) {
        seen.add(s);
        const [a, b] = stemHashOf(s, state.stemHashes);
        h1 = (h1 ^ a) >>> 0;
        h2 = (h2 ^ b) >>> 0;
        size += 1;
      }
    }
  };
  add(src.subjectStems);
  add(src.tailStems);
  return `${src.digits}\0${size}\0${h1}\0${h2}`;
}

type ExtraCandMeta = {
  readonly knownId: number;
  readonly h1: number;
  readonly h2: number;
  readonly knownSize: number;
  readonly hasUnbacked: boolean;
};

export type CandMatchCache = {
  readonly extraMeta: Map<ReadonlySet<string>, ExtraCandMeta>;
  readonly keyToId: Map<string, number>;
  nextId: number;
};

export type CandMatchInfo = {
  readonly sig: string;
  readonly hasUnbacked: boolean;
  readonly knownSize: number;
  readonly exactKey: string;
};

export const createCandMatchCache = (): CandMatchCache => ({
  extraMeta: new Map(),
  keyToId: new Map(),
  nextId: 1,
});

const extraCandMetaOf = (
  extra: ReadonlySet<string>,
  knownStems: ReadonlySet<string>,
  hashState: ExactHashState,
  cache: CandMatchCache,
): ExtraCandMeta => {
  const hit = cache.extraMeta.get(extra);
  if (hit) {
    return hit;
  }
  const known: Array<string> = [];
  let h1 = 0;
  let h2 = 0;
  let hasUnbacked = false;
  for (const s of extra) {
    if (knownStems.has(s)) {
      known.push(s);
      const [a, b] = stemHashOf(s, hashState.stemHashes);
      h1 = (h1 ^ a) >>> 0;
      h2 = (h2 ^ b) >>> 0;
    } else {
      hasUnbacked = true;
    }
  }
  const key = known.length === 0 ? '' : known.toSorted().join('\u0001');
  let knownId = key === '' ? 0 : cache.keyToId.get(key);
  if (knownId === undefined) {
    knownId = cache.nextId++;
    cache.keyToId.set(key, knownId);
  }
  const meta: ExtraCandMeta = { knownId, h1, h2, knownSize: known.length, hasUnbacked };
  cache.extraMeta.set(extra, meta);
  return meta;
};

const bit = (flag: boolean | undefined): string => (flag ? '1' : '0');

function projectStemSet(
  set: ReadonlySet<string>,
  extra: ReadonlySet<string> | undefined,
  knownStems: ReadonlySet<string>,
  stemHashes: Map<string, HashPair>,
  seen: Set<string>,
  acc: { h1: number; h2: number; size: number },
) {
  const out: Array<string> = [];
  let unbacked = false;
  for (const s of set) {
    if (!knownStems.has(s)) {
      unbacked = true;
      continue;
    }
    out.push(s);
    if (!seen.has(s) && !extra?.has(s)) {
      seen.add(s);
      const [a, b] = stemHashOf(s, stemHashes);
      acc.h1 = (acc.h1 ^ a) >>> 0;
      acc.h2 = (acc.h2 ^ b) >>> 0;
      acc.size += 1;
    }
  }
  return { key: out.length === 0 ? '' : out.toSorted().join('\u0001'), unbacked };
}

/** Projects `cand` onto `knownStems` to deduplicate unbacked variants and hash exact matches. */
export function candMatchInfoOf(
  cand: HashOcc,
  knownStems: ReadonlySet<string>,
  hashState: ExactHashState,
  cache: CandMatchCache,
): CandMatchInfo {
  const extra = cand.extraTail && cand.extraTail.size > 0 ? cand.extraTail : undefined;
  const ex = extra ? extraCandMetaOf(extra, knownStems, hashState, cache) : undefined;
  const acc = { h1: ex?.h1 ?? 0, h2: ex?.h2 ?? 0, size: ex?.knownSize ?? 0 };
  const seen = new Set<string>();
  const subj = projectStemSet(
    cand.subjectStems,
    extra,
    knownStems,
    hashState.stemHashes,
    seen,
    acc,
  );
  const tail = projectStemSet(cand.tailStems, extra, knownStems, hashState.stemHashes, seen, acc);
  const hasUnbacked = subj.unbacked || tail.unbacked || Boolean(ex?.hasUnbacked);
  const hasAny = cand.subjectStems.size > 0 || cand.tailStems.size > 0 || extra !== undefined;
  const flags = `${bit(subj.unbacked)}${bit(tail.unbacked)}${bit(ex?.hasUnbacked)}${bit(cand.tailStems.size > 0)}${bit(extra !== undefined)}${bit(hasAny)}`;
  const sig = `${cand.digits}\0${bit(cand.plus)}\0${cand.rel}\0${sortedKey(cand.aliasPairs)}\0${sortedKey(cand.nounPairs)}\0${subj.key}\0${tail.key}\0${ex?.knownId ?? 0}\0${flags}`;
  return {
    sig,
    hasUnbacked,
    knownSize: acc.size,
    exactKey: `${cand.digits}\0${acc.size}\0${acc.h1}\0${acc.h2}`,
  };
}

export type BucketIndex<T> = {
  readonly emptyByDigits: Map<string, Array<T>>;
  readonly byDigitOwnStem: Map<string, Array<T>>;
  readonly extraBySetAndDigit: Map<ReadonlySet<string>, Map<string, Array<T>>>;
  readonly extraSetsByStem: Map<string, Array<ReadonlySet<string>>>;
  readonly exactByDigitHash: Map<string, Array<T>>;
  readonly countCache: Map<string, number>;
};

export type BucketCandOcc = {
  readonly digits: string;
  readonly subjectStems: ReadonlySet<string>;
  readonly tailStems: ReadonlySet<string>;
  readonly extraTail?: ReadonlySet<string>;
};

/** Counts unique source entries matching `(digits, stem)` across own and `extraTail` buckets with caching. */
function countBucket<T>(index: BucketIndex<T>, digits: string, stem: string): number {
  const key = `${digits}\0${stem}`;
  const hit = index.countCache.get(key);
  if (hit !== undefined) {
    return hit;
  }
  let count = index.byDigitOwnStem.get(key)?.length ?? 0;
  for (const set of index.extraSetsByStem.get(stem) ?? []) {
    count += index.extraBySetAndDigit.get(set)?.get(digits)?.length ?? 0;
  }
  index.countCache.set(key, count);
  return count;
}

/** Picks and caches per digit the rarest known stem in `extra` across own and `extraTail` buckets. */
function getExtraRepForDigit<T>(
  extra: ReadonlySet<string>,
  digits: string,
  knownStems: ReadonlySet<string>,
  index: BucketIndex<T>,
  repCacheByDigit: Map<string, Map<ReadonlySet<string>, string | undefined>>,
): string | undefined {
  let perDigit = repCacheByDigit.get(digits);
  if (!perDigit) {
    perDigit = new Map();
    repCacheByDigit.set(digits, perDigit);
  }
  if (perDigit.has(extra)) {
    return perDigit.get(extra);
  }
  let best: string | undefined;
  let bestCount = Number.POSITIVE_INFINITY;
  for (const s of extra) {
    if (!knownStems.has(s)) {
      continue;
    }
    const count = countBucket(index, digits, s);
    if (count < bestCount) {
      best = s;
      bestCount = count;
      if (count <= 1) {
        break;
      }
    }
  }
  perDigit.set(extra, best);
  return best;
}

function materializeBucket<T>(index: BucketIndex<T>, digits: string, stem: string): Array<T> {
  const arrays: Array<Array<T>> = [];
  const own = index.byDigitOwnStem.get(`${digits}\0${stem}`);
  if (own && own.length > 0) {
    arrays.push(own);
  }
  for (const set of index.extraSetsByStem.get(stem) ?? []) {
    const arr = index.extraBySetAndDigit.get(set)?.get(digits);
    if (arr && arr.length > 0) {
      arrays.push(arr);
    }
  }
  if (arrays.length <= 1) {
    return arrays[0] ?? [];
  }
  const seen = new Set<T>();
  for (const arr of arrays) {
    for (const u of arr) {
      seen.add(u);
    }
  }
  return [...seen];
}

/** Returns the smallest candidate-matching source bucket using cached own and `extraTail` counts. */
export function bucketForCandidate<T>(
  cand: BucketCandOcc,
  candInfo: CandMatchInfo,
  knownStems: ReadonlySet<string>,
  index: BucketIndex<T>,
  repCacheByDigit: Map<string, Map<ReadonlySet<string>, string | undefined>>,
): ReadonlyArray<T> {
  if (candInfo.hasUnbacked) {
    return candInfo.knownSize === 0
      ? (index.emptyByDigits.get(cand.digits) ?? [])
      : (index.exactByDigitHash.get(candInfo.exactKey) ?? []);
  }
  let bestStem: string | undefined;
  let bestCount = Number.POSITIVE_INFINITY;
  const check = (s: string): boolean => {
    const count = countBucket(index, cand.digits, s);
    if (count === 0) {
      return false;
    }
    if (count < bestCount) {
      bestStem = s;
      bestCount = count;
    }
    return true;
  };
  for (const s of new Set([...cand.subjectStems, ...cand.tailStems])) {
    if (knownStems.has(s) && !check(s)) {
      return [];
    }
  }
  if (cand.extraTail && cand.extraTail.size > 0) {
    const rep = getExtraRepForDigit(
      cand.extraTail,
      cand.digits,
      knownStems,
      index,
      repCacheByDigit,
    );
    if (rep !== undefined && !check(rep)) {
      return [];
    }
  }
  return bestStem === undefined
    ? (index.emptyByDigits.get(cand.digits) ?? [])
    : materializeBucket(index, cand.digits, bestStem);
}

/** Probes exact hash bucket first before falling back to rarest-stem bucket for singleton claims. */
export function hasSingletonMatch<T>(
  cand: BucketCandOcc,
  info: CandMatchInfo,
  knownStems: ReadonlySet<string>,
  index: BucketIndex<T>,
  repCacheByDigit: Map<string, Map<ReadonlySet<string>, string | undefined>>,
  matchesEntry: (entry: T) => boolean,
): boolean {
  const exactBucket =
    info.knownSize === 0
      ? (index.emptyByDigits.get(cand.digits) ?? [])
      : (index.exactByDigitHash.get(info.exactKey) ?? []);
  if (exactBucket.some(matchesEntry)) {
    return true;
  }
  return (
    !info.hasUnbacked &&
    bucketForCandidate(cand, info, knownStems, index, repCacheByDigit).some(matchesEntry)
  );
}
