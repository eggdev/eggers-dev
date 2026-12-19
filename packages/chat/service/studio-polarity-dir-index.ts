/**
 * Linear-time posting-list index and overlap helpers for directional metric
 * conflict checking in Studio chat grounding.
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

const dirApproxExpr =
  '(?:approx(?:imately)?\\.?|about|around|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)';
const boundAdvWordExpr =
  '(?:strictly|well|far|just|right|always|safely|reliably|consistently|comfortably|permanently|continuously|tightly|firmly|steadily|directly|exactly|precisely|slightly|significantly|substantially|considerably|marginally|barely|narrowly|closely|routinely|typically|normally|generally|usually|still|currently|presently|effectively|essentially|ideally)';
const optCopulaAdv = `(?:${boundAdvWordExpr}\\s+){0,2}`;
const dirNegExceedExpr = String.raw`(?:(?:(?:does|did|do|has|have|had|is|are|was|were|must|should|shall|will|would|can|could|may|might)\s+)?(?:not(?:\s+ever)?(?:\s+to)?|never(?:\s+to)?)|(?:cannot|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)(?:\s+ever)?)\s+(?:${boundAdvWordExpr}\s+)?exceed(?:s|ed|ing)?`;
const singleCmpStickyRe = new RegExp(
  String.raw`(?:<=|>=|!==|===|!=|==|<>|[<>≤≥≦≧≠≢=~≈∼≃≅≡≲≳±∓]|(?:up|down)\s+to\b|(?:at|no)\s+(?:most|least)\b|at\s+or\s+(?:below|under|above|over)\b|(?:(?:no|not|never|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\s+)?(?:more|less|fewer|greater|higher|lower)\s+than\b|${dirNegExceedExpr}\b|exceed(?:s|ed|ing)?\b|beyond\b|short\s+of\b|under\b|below\b|over\b|above\b|within\b|${dirApproxExpr}(?:\s+equal\s+to)?\b|equal\s+to\b|plus(?:\s+or\s+|\s*[-/–—]\s*)minus\b|${boundAdvWordExpr}\b)\s*`,
  'iyu',
);
const signedNumStickyRe =
  /(?:(?:negative|minus)\s+(?:[$€£¥]\s*)?|[-+−]\s*(?:[$€£¥]\s*)?|[$€£¥]\s*(?:[-+−]\s*)?)?\d/iuy;
const passiveBoundExpr =
  '(?:kept|held|maintained|capped(?:\\s+at)?|limited(?:\\s+to)?|bounded(?:\\s+by)?|restricted(?:\\s+to)?|set(?:\\s+(?:to|at))?|fixed(?:\\s+at)?|pinned(?:\\s+(?:to|at))?|targeted(?:\\s+at)?|measured(?:\\s+at)?|recorded(?:\\s+at)?|reported(?:\\s+at)?|observed(?:\\s+at)?)';
const optNegAdv = '(?:(?:not(?:\\s+ever)?|never|ever)\\s+)?';
const pureModalExpr =
  "(?:(?:must|should|shall|will|would|can|could|may|might)(?:\\s+(?:not(?:\\s+ever)?|never))?|cannot(?:\\s+ever)?|(?:mustn|shouldn|wouldn|couldn|won|can)['’]t(?:\\s+ever)?)";
const doAuxLead =
  "(?:(?:(?:does|did|do)(?:\\s+(?:not(?:\\s+ever)?|never))?|(?:doesn|didn|don)['’]t(?:\\s+ever)?)\\s+)?";
const beAuxLead =
  "(?:(?:is|are|was|were)(?:\\s+(?:not(?:\\s+ever)?|never))?|(?:isn|aren|wasn|weren)['’]t(?:\\s+ever)?)";
const haveBeenExprBase = String.raw`(?:(?:has|have|had)(?:\s+(?:not(?:\s+ever)?|never))?|(?:hasn|haven|hadn)['’]t(?:\s+ever)?)\s+${optCopulaAdv}been`;
const semiParticipleExpr =
  '(?:expected|required|supposed|meant|designed|configured|intended|scheduled|set|guaranteed|bound|going|projected|slated|likely|unlikely|able|unable|allowed|permitted|forced|obligated)';
const semiBeLead = `(?:${beAuxLead}|${haveBeenExprBase})`;
const semiModalExpr = `(?:${doAuxLead}(?:has|have|had|needs?|needed|ought|oughtn['’]t(?:\\s+ever)?|aims?|aimed|tends?|tended|continues?|continued)\\s+${optNegAdv}${optCopulaAdv}to|${semiBeLead}\\s+${optCopulaAdv}${semiParticipleExpr}\\s+${optNegAdv}${optCopulaAdv}to)`;
const modalLeadExpr = `(?:${pureModalExpr}(?:\\s+${optCopulaAdv}(?:be\\s+${optCopulaAdv}${semiParticipleExpr}|have|need|continue)\\s+${optNegAdv}${optCopulaAdv}to)?|${semiModalExpr})`;
const copulaStateExpr = `(?:be(?:\\s+${optCopulaAdv}(?:being\\s+${optCopulaAdv})?${passiveBoundExpr})?|stay|remain|go)`;
const beFiniteExpr = `${beAuxLead}(?:\\s+${optCopulaAdv}(?:staying|remaining|going|(?:being\\s+${optCopulaAdv})?${passiveBoundExpr}))?`;
const haveBeenExpr = `${haveBeenExprBase}(?:\\s+${optCopulaAdv}(?:staying|remaining|going|${passiveBoundExpr}))?`;
const stateFiniteExpr = `(?:${doAuxLead}${optNegAdv}${optCopulaAdv}(?:stays?|stayed|remains?|remained|go(?:es)?|went))`;
const bareInfStateExpr = `(?:(?:not(?:\\s+ever)?|never)\\s+)?to\\s+${optNegAdv}${optCopulaAdv}${copulaStateExpr}`;
const labelCopulaExpr = `(?:${modalLeadExpr}(?:\\s+${optNegAdv}${optCopulaAdv}${copulaStateExpr})?|${bareInfStateExpr}|${copulaStateExpr}|${beFiniteExpr}|${haveBeenExpr}|${stateFiniteExpr})`;
const labelCopulaStickyRe = new RegExp(String.raw`${labelCopulaExpr}\s+`, 'iyu');
const labelPrefixStickyRe = /\s*(?:(?:[:—–=([-]|->|=>)\s*){0,4}/uy;
const inlineLeadRe = new RegExp(
  String.raw`(?:[:—–=([]|(?<=\s)-)\s*|(?<![<>+*/%^&|~!?@#\\=:-])(?:<=|>=|!==|===|!=|==|<>|[<>≤≥≦≧≠≢=~≈∼≃≅≡≲≳±∓])\s*|(?:^|\s)${labelCopulaExpr}\s+`,
  'giu',
);
const metricLabelSepRe = /^(?:[:—–=([-]+|->|=>|::|:=)$/u;
const labelFillerRe = /^\s*(?:(?:[:—–=([-]|->|=>)\s*){0,4}$/u;

function peelCmpToNum(text: string, start: number) {
  let pos = start;
  while (pos < text.length) {
    signedNumStickyRe.lastIndex = pos;
    if (signedNumStickyRe.test(text)) {
      return { matched: true, end: pos };
    }
    singleCmpStickyRe.lastIndex = pos;
    if (!singleCmpStickyRe.test(text)) {
      return { matched: false, end: pos };
    }
    pos = singleCmpStickyRe.lastIndex;
  }
  return { matched: false, end: pos };
}

function isChatMetricLabelVal(val: string): boolean {
  if (!/\d/u.test(val)) {
    return false;
  }
  labelPrefixStickyRe.lastIndex = 0;
  labelPrefixStickyRe.exec(val);
  let pos = labelPrefixStickyRe.lastIndex;
  labelCopulaStickyRe.lastIndex = pos;
  if (labelCopulaStickyRe.test(val)) {
    pos = labelCopulaStickyRe.lastIndex;
  }
  return peelCmpToNum(val, pos).matched;
}

/** Whether `clause` contains an inline chat metric-label assignment like `latency — has to stay below 28 ms`. */
export function hasChatInlineMetricLabel(clause: string): boolean {
  if (!/\d/u.test(clause)) {
    return false;
  }
  let checkedUntil = -1;
  for (const m of clause.matchAll(inlineLeadRe)) {
    const start = m.index + m[0].length;
    if (start <= checkedUntil) {
      continue;
    }
    const res = peelCmpToNum(clause, start);
    if (res.matched) {
      return true;
    }
    checkedUntil = res.end;
  }
  return false;
}

/** Marks chat clause positions whose trailing separator chains into a metric-label numeric value. */
export function computeChatMetricLabelTails(parts: ReadonlyArray<string>): Uint8Array {
  const hits = new Uint8Array(parts.length);
  let tailHit = false;
  for (let p = parts.length - 1; p >= 0; p -= 2) {
    if (p + 2 < parts.length) {
      const sep = (parts[p + 1] ?? '').trim();
      const val = parts[p + 2] ?? '';
      tailHit =
        metricLabelSepRe.test(sep) &&
        (isChatMetricLabelVal(val) || (tailHit && labelFillerRe.test(val)));
    } else {
      tailHit = false;
    }
    if (tailHit) {
      hits[p] = 1;
    }
  }
  return hits;
}
