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
