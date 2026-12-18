import { splitChatDelimKeepingAdverbialYet } from '@repo/chat/service/studio-polarity-frame';

/**
 * Linear-time clause-scoped directional metric extraction and conflict checking
 * with coordinated-object direction inheritance for Studio chat grounding.
 */

const chatDirSplitGlobalRe =
  /[•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎…\u2012\u2015\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF]+|>{2,}|<{2,}|≫{2,}|≪{2,}|~{2,}|[>≫~](?!\s*(?:=|\d|[-+−~≈$€£¥]\s*\d))|<(?!\s*(?:=|\d|[-+−~≈$€£¥]\s*\d)|\/?[a-z])|(?<!\s)\s+\*+\s+(?!\d|[-+−~≈$€£¥]\s*\d)|(?:[.!?;,\n–—|]|(?![°©®™¦\u2190-\u21FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}|(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u2900-\u297F])\p{Sm}|-[->]|=>)+|(?<!\s)\s+&\s+|(?<!\s)\s+\+\s+(?![\d$€£¥])|(?<!\s)(?:\s+\/\s*|\/(?:\s+|(?=[([])))|(?<=[)\]])\/\s*|\b(?:and|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b/giu;
const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop(?!-in\b)|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/giu;
const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth(?!-stage\b)|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|higher|slower|longer|larger)\b/giu;
const dirCoordDelimRe =
  /^(?:,|&|\+|and|or|plus|as\s+well\s+as|along\s+with|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|alongside|besides|also|additionally|furthermore|moreover|simultaneously|concurrently|then)$/iu;
const dirCoordBreakRe =
  /^\s*(?:i|we|you|they|he|she|it|there|not|no|never|without|to\s+[a-z]+)\b|\b(?:not|no|never|without|is|are|was|were|be|been|being|am|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must)\b/iu;

type Dir = 'increase' | 'decrease';
type DirClause = {
  readonly dir: Dir;
  readonly targets: ReadonlySet<string>;
  readonly inherited?: boolean;
};
type DirCue = { readonly dir: Dir; readonly start: number; readonly end: number };
type DirIndex = {
  hasAny: boolean;
  readonly unique: Array<ReadonlySet<string>>;
  readonly keys: Set<string>;
  readonly byToken: Map<string, Array<number>>;
  readonly overlapCache: Map<string, number>;
  readonly freqCache: Map<string, number>;
};

const rareThreshold = 64;

const cuesInSegment = (seg: string): ReadonlyArray<DirCue> => {
  const cues: Array<DirCue> = [];
  for (const m of seg.matchAll(increaseDirRe)) {
    cues.push({ dir: 'increase', start: m.index, end: m.index + m[0].length });
  }
  for (const m of seg.matchAll(decreaseDirRe)) {
    cues.push({ dir: 'decrease', start: m.index, end: m.index + m[0].length });
  }
  return cues.toSorted((a, b) => a.start - b.start);
};

function emitMixedCues(
  seg: string,
  cues: ReadonlyArray<DirCue>,
  tokenize: (text: string) => ReadonlyArray<string>,
  out: Array<DirClause>,
): void {
  const afterTargetsList = cues.map((cue, i) => {
    const nextStart = cues[i + 1]?.start ?? seg.length;
    return new Set(tokenize(seg.slice(cue.end, nextStart)));
  });
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (!cue) {
      continue;
    }
    let targets = afterTargetsList[i] ?? new Set<string>();
    const nextCueEmpty = i + 1 < cues.length && (afterTargetsList[i + 1]?.size ?? 0) === 0;
    if (targets.size === 0 || nextCueEmpty) {
      const prevEnd = i === 0 ? 0 : (cues[i - 1]?.end ?? 0);
      const beforeTargets = new Set(tokenize(seg.slice(prevEnd, cue.start)));
      if (targets.size === 0 || beforeTargets.size > 0) {
        targets = beforeTargets;
      }
    }
    out.push({ dir: cue.dir, targets });
  }
}

function dirClausesOf(
  texts: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
  neutrals?: Array<ReadonlySet<string>>,
): ReadonlyArray<DirClause> {
  const out: Array<DirClause> = [];
  for (const text of texts) {
    const parts = splitChatDelimKeepingAdverbialYet(text, chatDirSplitGlobalRe);
    let lastDir: Dir | undefined;
    for (let p = 0; p < parts.length; p += 2) {
      const seg = parts[p] ?? '';
      const sep = p > 0 ? (parts[p - 1] ?? '').trim() : '';
      if (sep !== '' && !dirCoordDelimRe.test(sep)) {
        lastDir = undefined;
      }
      const cues = cuesInSegment(seg);
      if (cues.length === 0) {
        if (lastDir !== undefined && !dirCoordBreakRe.test(seg)) {
          const targets = new Set(tokenize(seg));
          if (targets.size > 0) {
            out.push({ dir: lastDir, targets, inherited: true });
          }
        } else if (seg.trim() !== '') {
          lastDir = undefined;
          const targets = neutrals ? new Set(tokenize(seg)) : undefined;
          if (neutrals && targets && targets.size > 0) {
            neutrals.push(targets);
          }
        }
        continue;
      }
      const hasInc = cues.some((cue) => cue.dir === 'increase');
      const hasDec = cues.some((cue) => cue.dir === 'decrease');
      if (hasInc === hasDec) {
        emitMixedCues(seg, cues, tokenize, out);
      } else {
        const stripped = seg.replaceAll(increaseDirRe, ' ').replaceAll(decreaseDirRe, ' ');
        out.push({ dir: hasInc ? 'increase' : 'decrease', targets: new Set(tokenize(stripped)) });
      }
      lastDir = cues.at(-1)?.dir;
    }
  }
  return out;
}

const keyOf = (tokens: ReadonlySet<string>): string => [...tokens].toSorted().join('\0');

function addClauseToIndex(idx: DirIndex, targets: ReadonlySet<string>): void {
  idx.hasAny = true;
  if (targets.size === 0) {
    return;
  }
  const key = keyOf(targets);
  if (idx.keys.has(key)) {
    return;
  }
  const id = idx.unique.length;
  idx.keys.add(key);
  idx.unique.push(targets);
  for (const tok of targets) {
    let list = idx.byToken.get(tok);
    if (!list) {
      list = [];
      idx.byToken.set(tok, list);
    }
    list.push(id);
  }
}

const isSetSubsetOf = (sub: ReadonlySet<string>, sup: ReadonlySet<string>): boolean => {
  if (sub.size > sup.size) {
    return false;
  }
  for (const tok of sub) {
    if (!sup.has(tok)) {
      return false;
    }
  }
  return true;
};

function isCoveredByIndex(targets: ReadonlySet<string>, other: DirIndex): boolean {
  if (other.keys.has(keyOf(targets))) {
    return true;
  }
  let rarestTok = '';
  let rarestLen = Number.POSITIVE_INFINITY;
  for (const tok of targets) {
    const len = other.byToken.get(tok)?.length ?? 0;
    if (len < rarestLen) {
      rarestLen = len;
      rarestTok = tok;
    }
  }
  if (rarestLen === 0 || rarestTok === '') {
    return false;
  }
  const posting = other.byToken.get(rarestTok) ?? [];
  return posting.some((id) => {
    const sup = other.unique[id];
    return sup !== undefined && isSetSubsetOf(targets, sup);
  });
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
    let rarestTok = '';
    let rarestLen = Number.POSITIVE_INFINITY;
    for (const tok of targets) {
      const len = (own.byToken.get(tok)?.length ?? 0) + (other.byToken.get(tok)?.length ?? 0);
      if (len < rarestLen) {
        rarestLen = len;
        rarestTok = tok;
      }
    }
    if (rarestTok === '') {
      continue;
    }
    let list = out.get(rarestTok);
    if (!list) {
      list = [];
      out.set(rarestTok, list);
    }
    list.push(targets);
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
    const maxHere = ordered.length - j;
    const tok = ordered[j];
    if (tok === undefined) {
      continue;
    }
    for (const id of idx.byToken.get(tok) ?? []) {
      const set = idx.unique[id];
      if (!set) {
        continue;
      }
      const hits = 1 + countTailHits(set, ordered, j + 1);
      if (hits > best) {
        best = hits;
        if (best >= maxHere) {
          break;
        }
      }
    }
  }
  idx.freqCache.set(freqKey, best);
  return best;
}

function bestOverlapOf(proj: ReadonlyArray<string>, idx: DirIndex): number {
  if (!idx.hasAny) {
    return 0;
  }
  const present = proj.filter((tok) => idx.byToken.has(tok));
  if (present.length === 0) {
    return 0;
  }
  const presentKey = present.join('\0');
  const cached = idx.overlapCache.get(presentKey);
  if (cached !== undefined) {
    return cached;
  }
  if (idx.keys.has(presentKey)) {
    idx.overlapCache.set(presentKey, present.length);
    return present.length;
  }
  const rare: Array<string> = [];
  const freq: Array<string> = [];
  for (const tok of present) {
    const len = idx.byToken.get(tok)?.length ?? 0;
    (len <= rareThreshold ? rare : freq).push(tok);
  }
  let best = 0;
  if (rare.length > 0) {
    const counts = new Map<number, number>();
    for (const tok of rare) {
      for (const id of idx.byToken.get(tok) ?? []) {
        const next = (counts.get(id) ?? 0) + 1;
        const extra =
          next === 1 && freq.length > 0 ? freq.filter((f) => idx.unique[id]?.has(f)).length : 0;
        const total = next + extra;
        counts.set(id, total);
        best = Math.max(best, total);
      }
    }
  }
  if (best < freq.length) {
    best = Math.max(best, bestFreqOverlap(freq, idx));
  }
  idx.overlapCache.set(presentKey, best);
  return best;
}

const makeIndex = (): DirIndex => ({
  hasAny: false,
  unique: [],
  keys: new Set(),
  byToken: new Map(),
  overlapCache: new Map(),
  freqCache: new Map(),
});

function isSmuggledFrom(
  proj: ReadonlyArray<string>,
  same: DirIndex,
  opp: DirIndex,
  oppDir: Dir,
  unmatchedCache: Map<Dir, Map<string, Array<ReadonlySet<string>>>>,
): boolean {
  let oppUnmatched = unmatchedCache.get(oppDir);
  if (!oppUnmatched) {
    oppUnmatched = buildUnmatchedByRarest(opp, same);
    unmatchedCache.set(oppDir, oppUnmatched);
  }
  const projSet = new Set(proj);
  return proj.some((t) =>
    (oppUnmatched.get(t) ?? []).some((u) => u.size <= proj.length && isSetSubsetOf(u, projSet)),
  );
}

function isCandConflict(
  cand: DirClause,
  inc: DirIndex,
  dec: DirIndex,
  neutral: DirIndex,
  unmatchedCache: Map<Dir, Map<string, Array<ReadonlySet<string>>>>,
  checked: Set<string>,
): boolean {
  const same = cand.dir === 'increase' ? inc : dec;
  const opp = cand.dir === 'increase' ? dec : inc;
  if (cand.targets.size === 0) {
    return !cand.inherited && !same.hasAny;
  }
  const proj = [...cand.targets].filter((t) => inc.byToken.has(t) || dec.byToken.has(t)).toSorted();
  if (proj.length === 0) {
    return !cand.inherited;
  }
  if (
    cand.inherited &&
    proj.length < cand.targets.size &&
    isCoveredByIndex(cand.targets, neutral)
  ) {
    return false;
  }
  const memoKey = `${cand.dir}\0${cand.inherited ? '1' : '0'}\0${proj.join('\0')}`;
  if (checked.has(memoKey)) {
    return false;
  }
  const bestSame = bestOverlapOf(proj, same);
  if (!cand.inherited && bestSame === 0) {
    return true;
  }
  if (opp.hasAny) {
    const bestOpp = bestOverlapOf(proj, opp);
    const oppWins = cand.inherited ? bestOpp > bestSame : bestOpp >= bestSame;
    const oppDir: Dir = cand.dir === 'increase' ? 'decrease' : 'increase';
    if (oppWins || isSmuggledFrom(proj, same, opp, oppDir, unmatchedCache)) {
      return true;
    }
  }
  checked.add(memoKey);
  return false;
}

/** Whether `candidate` binds a direction to an unsupported, swapped, or smuggled target in chat. */
export function hasChatDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): boolean {
  const candClauses = dirClausesOf([candidate], tokenize);
  if (candClauses.length === 0) {
    return false;
  }
  const inc = makeIndex();
  const dec = makeIndex();
  const neutral = makeIndex();
  const neutrals: Array<ReadonlySet<string>> = [];
  for (const src of dirClausesOf(sources, tokenize, neutrals)) {
    addClauseToIndex(src.dir === 'increase' ? inc : dec, src.targets);
  }
  for (const n of neutrals) {
    addClauseToIndex(neutral, n);
  }
  const unmatchedCache = new Map<Dir, Map<string, Array<ReadonlySet<string>>>>();
  const checked = new Set<string>();
  return candClauses.some((cand) =>
    isCandConflict(cand, inc, dec, neutral, unmatchedCache, checked),
  );
}
