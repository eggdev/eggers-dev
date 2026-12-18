/**
 * Linear-time posting-list index and overlap helpers for directional metric
 * conflict checking in interview prep validation.
 */

export type Dir = 'increase' | 'decrease';

export type DirIndex = {
  hasAny: boolean;
  readonly unique: Array<ReadonlySet<string>>;
  readonly keys: Set<string>;
  readonly byToken: Map<string, Array<number>>;
  readonly overlapCache: Map<string, number>;
  readonly freqCache: Map<string, number>;
};

export type UnmatchedMap = Map<Dir, Map<string, Array<ReadonlySet<string>>>>;

const rareThreshold = 64;

export const keyOf = (s: ReadonlySet<string>): string => [...s].toSorted().join('\0');

export const projOf = (s: ReadonlySet<string>, inc: DirIndex, dec: DirIndex): Array<string> =>
  [...s].filter((t) => inc.byToken.has(t) || dec.byToken.has(t)).toSorted();

const pushList = <K, V>(map: Map<K, Array<V>>, key: K, val: V): void => {
  const list = map.get(key);
  if (list) {
    list.push(val);
  } else {
    map.set(key, [val]);
  }
};

const rarestToken = (tokens: ReadonlySet<string>, lenOf: (tok: string) => number): string => {
  let bestTok = '';
  let bestLen = Number.POSITIVE_INFINITY;
  for (const tok of tokens) {
    const len = lenOf(tok);
    if (len < bestLen) {
      bestLen = len;
      bestTok = tok;
    }
  }
  return bestLen === 0 ? '' : bestTok;
};

export const makeIndex = (): DirIndex => ({
  hasAny: false,
  unique: [],
  keys: new Set(),
  byToken: new Map(),
  overlapCache: new Map(),
  freqCache: new Map(),
});

export function addClauseToIndex(idx: DirIndex, targets: ReadonlySet<string>): void {
  idx.hasAny = true;
  const key = keyOf(targets);
  if (targets.size === 0 || idx.keys.has(key)) {
    return;
  }
  const id = idx.unique.length;
  idx.keys.add(key);
  idx.unique.push(targets);
  for (const tok of targets) {
    pushList(idx.byToken, tok, id);
  }
}

function isSetSubsetOf(sub: ReadonlySet<string>, sup: ReadonlySet<string>): boolean {
  if (sub.size > sup.size) {
    return false;
  }
  for (const tok of sub) {
    if (!sup.has(tok)) {
      return false;
    }
  }
  return true;
}

function isCoveredByIndex(targets: ReadonlySet<string>, other: DirIndex): boolean {
  if (other.keys.has(keyOf(targets))) {
    return true;
  }
  const tok = rarestToken(targets, (t) => other.byToken.get(t)?.length ?? 0);
  return (
    tok !== '' &&
    (other.byToken.get(tok) ?? []).some((id) => {
      const sup = other.unique[id];
      return sup !== undefined && isSetSubsetOf(targets, sup);
    })
  );
}

function buildUnmatchedByRarest(
  own: DirIndex,
  other: DirIndex,
): Map<string, Array<ReadonlySet<string>>> {
  const out = new Map<string, Array<ReadonlySet<string>>>();
  for (const targets of own.unique) {
    if (isCoveredByIndex(targets, other)) {
      continue;
    }
    const tok = rarestToken(
      targets,
      (t) => (own.byToken.get(t)?.length ?? 0) + (other.byToken.get(t)?.length ?? 0),
    );
    if (tok !== '') {
      pushList(out, tok, targets);
    }
  }
  return out;
}

function countTailHits(set: ReadonlySet<string>, ord: ReadonlyArray<string>, from: number) {
  let hits = 0;
  for (let k = from; k < ord.length; k += 1) {
    if (set.has(ord[k] ?? '')) {
      hits += 1;
    }
  }
  return hits;
}

function bestFreqOverlap(freq: ReadonlyArray<string>, idx: DirIndex): number {
  if (freq.length <= 1) {
    return freq.length;
  }
  const freqKey = freq.join('\0');
  const cached = idx.freqCache.get(freqKey);
  if (cached !== undefined) {
    return cached;
  }
  const ordered = freq.toSorted(
    (a, b) => (idx.byToken.get(a)?.length ?? 0) - (idx.byToken.get(b)?.length ?? 0),
  );
  let best = 1;
  for (let j = 0; j < ordered.length && ordered.length - j > best; j += 1) {
    const tok = ordered[j];
    for (const id of tok === undefined ? [] : (idx.byToken.get(tok) ?? [])) {
      const set = idx.unique[id];
      const hits = set ? 1 + countTailHits(set, ordered, j + 1) : 0;
      if (hits > best) {
        best = hits;
        if (best >= ordered.length - j) {
          break;
        }
      }
    }
  }
  idx.freqCache.set(freqKey, best);
  return best;
}

export function bestOverlapOf(proj: ReadonlyArray<string>, idx: DirIndex): number {
  if (!idx.hasAny) {
    return 0;
  }
  const present = proj.filter((tok) => idx.byToken.has(tok));
  if (present.length === 0) {
    return 0;
  }
  const key = present.join('\0');
  const cached = idx.overlapCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  if (idx.keys.has(key)) {
    idx.overlapCache.set(key, present.length);
    return present.length;
  }
  const rare: Array<string> = [];
  const freq: Array<string> = [];
  for (const tok of present) {
    ((idx.byToken.get(tok)?.length ?? 0) <= rareThreshold ? rare : freq).push(tok);
  }
  let best = 0;
  if (rare.length > 0) {
    const counts = new Map<number, number>();
    for (const tok of rare) {
      for (const id of idx.byToken.get(tok) ?? []) {
        const next = (counts.get(id) ?? 0) + 1;
        const total =
          next +
          (next === 1 && freq.length > 0 ? freq.filter((f) => idx.unique[id]?.has(f)).length : 0);
        counts.set(id, total);
        best = Math.max(best, total);
      }
    }
  }
  if (best < freq.length) {
    best = Math.max(best, bestFreqOverlap(freq, idx));
  }
  idx.overlapCache.set(key, best);
  return best;
}

export function isSmuggledFrom(
  proj: ReadonlyArray<string>,
  same: DirIndex,
  opp: DirIndex,
  oppDir: Dir,
  cache: UnmatchedMap,
): boolean {
  let oppUnmatched = cache.get(oppDir);
  if (!oppUnmatched) {
    oppUnmatched = buildUnmatchedByRarest(opp, same);
    cache.set(oppDir, oppUnmatched);
  }
  const projSet = new Set(proj);
  return proj.some((t) =>
    (oppUnmatched.get(t) ?? []).some((u) => u.size <= proj.length && isSetSubsetOf(u, projSet)),
  );
}
