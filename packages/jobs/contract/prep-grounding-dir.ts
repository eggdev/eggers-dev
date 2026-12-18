import { splitDelimKeepingAdverbialYet } from '@repo/jobs/contract/prep-grounding-paren';

/**
 * Linear-time clause-scoped directional metric extraction and conflict checking
 * with coordinated-object direction inheritance for interview prep validation.
 */

const metricClauseSplitGlobalRe =
  /[•·‣⁃⁌⁍‧∙⋅∘・･¦‖∣∥»›«‹\u2012\u2015\u2190-\u21FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF]+|>{2,}|<{2,}|(?:[.!?;,\n–—|]|(?![°©®™\u2190-\u21FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}|-[->]|=>)+|(?<!\s)\s+&\s+|(?<!\s)\s+\+\s+(?![\d$€£¥])|(?<!\s)(?:\s+\/\s*|\/(?:\s+|(?=[([])))|(?<=[)\]])\/\s*|\b(?:and|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|after|before|until|once|so|despite|alongside|plus|versus|vs|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b/giu;
const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/giu;
const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|higher|slower|longer|larger)\b/giu;
const dirCoordDelimRe =
  /^(?:,|&|\+|and|or|plus|as\s+well\s+as|along\s+with|together\s+with|alongside)$/iu;
const dirCoordBreakRe =
  /^\s*(?:i|we|you|they|he|she|it|there|not|no|never|without|to\s+[a-z]+)\b|\b(?:not|no|never|without|is|are|was|were|be|been|being|am|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must|build(?:s|ing)?|built|ship(?:s|ped|ping)?|writ(?:e|es|ing|ten)|wrote|design(?:s|ed|ing)?|deploy(?:s|ed|ing)?|run(?:s|ning)?|ran|lead(?:s|ing)?|led|manag(?:e|es|ed|ing)|maintain(?:s|ed|ing)?|support(?:s|ed|ing)?|creat(?:e|es|ed|ing)|fix(?:es|ed|ing)?|add(?:s|ed|ing)?|remov(?:e|es|ed|ing)|keep(?:s|ing)?|kept|ensur(?:e|es|ed|ing)|deliver(?:s|ed|ing)?|own(?:s|ed|ing)?|handl(?:e|es|ed|ing)|serv(?:e|es|ed|ing)|enabl(?:e|es|ed|ing)|scal(?:e|es|ed|ing)|migrat(?:e|es|ed|ing)|achiev(?:e|es|ed|ing)|sav(?:e|es|ed|ing)|improv(?:e|es|ed|ing)|optimi[sz](?:e|es|ed|ing)|prevent(?:s|ed|ing)?|caus(?:e|es|ed|ing)|avoid(?:s|ed|ing)?)\b/iu;

type Dir = 'increase' | 'decrease';
type DirClause = { readonly dir: Dir; readonly targets: ReadonlySet<string> };
type DirCue = { readonly dir: Dir; readonly start: number; readonly end: number };
type DirIndex = {
  hasAny: boolean;
  readonly unique: Array<ReadonlySet<string>>;
  readonly keys: Set<string>;
  readonly byToken: Map<string, Array<number>>;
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
): ReadonlyArray<DirClause> {
  const out: Array<DirClause> = [];
  for (const text of texts) {
    const parts = splitDelimKeepingAdverbialYet(text, metricClauseSplitGlobalRe);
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
            out.push({ dir: lastDir, targets });
          }
        } else if (seg.trim() !== '') {
          lastDir = undefined;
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

function bestFreqOverlap(freq: ReadonlyArray<string>, idx: DirIndex, initial: number): number {
  if (freq.length === 1) {
    return 1;
  }
  let best = initial;
  const counts = new Map<number, number>();
  const ordered = freq.toSorted(
    (a, b) => (idx.byToken.get(a)?.length ?? 0) - (idx.byToken.get(b)?.length ?? 0),
  );
  for (const tok of ordered) {
    for (const id of idx.byToken.get(tok) ?? []) {
      const next = (counts.get(id) ?? 0) + 1;
      counts.set(id, next);
      if (next > best) {
        best = next;
        if (best === freq.length) {
          return best;
        }
      }
    }
  }
  return best;
}

function bestOverlapOf(proj: ReadonlyArray<string>, projKey: string, idx: DirIndex): number {
  if (!idx.hasAny) {
    return 0;
  }
  if (idx.keys.has(projKey)) {
    return proj.length;
  }
  const rare: Array<string> = [];
  const freq: Array<string> = [];
  for (const tok of proj) {
    const len = idx.byToken.get(tok)?.length ?? 0;
    if (len > 0) {
      (len <= rareThreshold ? rare : freq).push(tok);
    }
  }
  let best = 0;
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
  return best < freq.length ? bestFreqOverlap(freq, idx, best) : best;
}

const makeIndex = (): DirIndex => ({
  hasAny: false,
  unique: [],
  keys: new Set(),
  byToken: new Map(),
});

/** Whether `candidate` binds a direction to an unsupported, swapped, or smuggled target. */
export function hasDirectionConflict(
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
  for (const src of dirClausesOf(sources, tokenize)) {
    addClauseToIndex(src.dir === 'increase' ? inc : dec, src.targets);
  }
  const unmatchedCache = new Map<Dir, Map<string, Array<ReadonlySet<string>>>>();
  const checked = new Set<string>();
  for (const cand of candClauses) {
    const same = cand.dir === 'increase' ? inc : dec;
    const opp = cand.dir === 'increase' ? dec : inc;
    if (cand.targets.size === 0) {
      if (!same.hasAny) {
        return true;
      }
      continue;
    }
    const proj = [...cand.targets].filter((t) => inc.byToken.has(t) || dec.byToken.has(t));
    if (proj.length === 0) {
      return true;
    }
    const projKey = proj.toSorted().join('\0');
    const memoKey = `${cand.dir}\0${projKey}`;
    if (checked.has(memoKey)) {
      continue;
    }
    const bestSame = bestOverlapOf(proj, projKey, same);
    if (bestSame === 0) {
      return true;
    }
    if (opp.hasAny) {
      if (bestOverlapOf(proj, projKey, opp) >= bestSame) {
        return true;
      }
      const oppDir: Dir = cand.dir === 'increase' ? 'decrease' : 'increase';
      let oppUnmatched = unmatchedCache.get(oppDir);
      if (!oppUnmatched) {
        oppUnmatched = buildUnmatchedByRarest(opp, same);
        unmatchedCache.set(oppDir, oppUnmatched);
      }
      const projSet = new Set(proj);
      const smuggled = proj.some((t) =>
        (oppUnmatched.get(t) ?? []).some((u) => u.size <= proj.length && isSetSubsetOf(u, projSet)),
      );
      if (smuggled) {
        return true;
      }
    }
    checked.add(memoKey);
  }
  return false;
}
