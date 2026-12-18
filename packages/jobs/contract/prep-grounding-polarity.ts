/**
 * Pure clause-scoped directional metric binding and negation-polarity guards
 * for interview prep and role-problem validation.
 */

const metricClauseSplitRe =
  /[.!?;,\n–—]+|(?<!\s)\s+[&+|-]\s+|(?<!\s)\s+\/\s+|\b(?:and|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|after|before|until|once|so|despite|alongside|plus|versus|vs|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b/giu;
const metricNegationSplitRe =
  /[.!?;,\n–—]+|\b(?:but|however|though|although|while|whereas|yet)\b|\band\s+(?=(?:i|we|my|our|also|still|instead|only)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|don['’]t|do\s+not|never)\b)/giu;
const negationCueRe =
  /\b(?:no|not|never|neither|nor|without|zero|yet\s+to|avoid(?:s|ed|ing)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed)?|skip(?:s|ped)?|oppose(?:s|d)?|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

const advYetAfterRe = /^\s*(?:$|[.,;:!?)\]"'”’]|to\b)/iu;
const advYetPrepAfterRe =
  /^\s*(?:in|on|at|for|with|by|from|across|under|over|as|of|during|within)\b/iu;
const advYetClauseDelimRe = /[.!?;,\n–—]/gu;
const advYetBreakBeforeRe = /(?:[,;–—]\s*|\band\s+)$/iu;
const advYetNegWordRe =
  /\b(?:not|never|nor|neither|cannot|hardly|barely|scarcely|without|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|shouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const advYetBeforeEndRe =
  /(?:\b(?:not|never|nor|neither|cannot|hardly|barely|scarcely|without|as|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|should)|n['’]t)(?:\s+(?:[a-z'’-]{3,}ly|even|just|quite|still|really|fully|actually|only|ever|very|so|too|almost|nearly|truly|more|less)){0,2}\s*$/iu;

export function isAdverbialYet(text: string, index: number): boolean {
  const before = text.slice(0, index);
  if (advYetBreakBeforeRe.test(before)) {
    return false;
  }
  const after = text.slice(index + 3);
  if (advYetAfterRe.test(after)) {
    return true;
  }
  const windowStart = Math.max(0, index - 80);
  const windowBefore = text.slice(windowStart, index);
  let lastDelim = -1;
  for (const hit of windowBefore.matchAll(advYetClauseDelimRe)) {
    lastDelim = hit.index;
  }
  const prior = windowBefore.slice(lastDelim + 1);
  if (prior.trim() === '') {
    return false;
  }
  return (
    advYetBeforeEndRe.test(prior) || (advYetPrepAfterRe.test(after) && advYetNegWordRe.test(prior))
  );
}

const parenHedgeExpr = String.raw`(?:as\s+(?:of\s+)?yet|as\s+of\s+now|so\s+far|for\s+now|for\s+the\s+time\s+being|to\s+date|until\s+now|up\s+to\s+now|at\s+(?:present|this\s+(?:point|stage|time|moment)|the\s+moment)|right\s+now|even\s+now|still|currently|presently|honestly|frankly|personally|officially|formally|technically|actually|really|in\s+fact|of\s+course|by\s+any\s+means|at\s+all)`;
const parenHedgeRe = new RegExp(
  String.raw`(?:,\s*(${parenHedgeExpr})\s*,|[–—]\s*(${parenHedgeExpr})\s*[–—]|\(\s*(${parenHedgeExpr})\s*\))`,
  'giu',
);

export const flattenParentheticalHedges = (text: string): string =>
  text.replaceAll(
    parenHedgeRe,
    (_, a?: string, b?: string, c?: string) => ` ${a ?? b ?? c ?? ''} `,
  );

export function splitKeepingAdverbialYet(text: string, delimGlobalRe: RegExp): Array<string> {
  const normalized = flattenParentheticalHedges(text);
  const out: Array<string> = [];
  let pos = 0;
  for (const m of normalized.matchAll(delimGlobalRe)) {
    if (m[0].length === 0 && m.index === pos) {
      continue;
    }
    if (/^yet$/iu.test(m[0]) && isAdverbialYet(normalized, m.index)) {
      continue;
    }
    out.push(normalized.slice(pos, m.index));
    pos = m.index + m[0].length;
  }
  out.push(normalized.slice(pos));
  return out;
}

export function splitDelimKeepingAdverbialYet(text: string, delimGlobalRe: RegExp): Array<string> {
  const out: Array<string> = [];
  let pos = 0;
  for (const m of text.matchAll(delimGlobalRe)) {
    if (m[0].length === 0 && m.index === pos) {
      continue;
    }
    if (/^yet$/iu.test(m[0].trim()) && isAdverbialYet(text, m.index)) {
      continue;
    }
    out.push(text.slice(pos, m.index), m[0]);
    pos = m.index + m[0].length;
  }
  out.push(text.slice(pos));
  return out;
}

export const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/giu;
export const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|higher|slower|longer|larger)\b/giu;

const trailingCopulaNegRe =
  /\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|should|does|do|did)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:not|never|rarely|hardly|no\s+longer|yet\s+to)|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|couldn['’]t|mustn['’]t|doesn['’]t|don['’]t|didn['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/giu;

const subordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;

type DirClause = {
  readonly dir: 'increase' | 'decrease';
  readonly targets: ReadonlySet<string>;
};

type DirCue = {
  readonly dir: 'increase' | 'decrease';
  readonly start: number;
  readonly end: number;
};

type Span = readonly [number, number];

function withinWordLimit(
  runs: ReadonlyArray<Span>,
  cursor: { i: number },
  from: number,
  to: number,
  limit: number,
): boolean {
  while (cursor.i < runs.length && (runs[cursor.i]?.[1] ?? 0) <= from) {
    cursor.i += 1;
  }
  let count = 0;
  for (let k = cursor.i; k < runs.length && (runs[k]?.[0] ?? to) < to; k += 1) {
    count += 1;
    if (count > limit) {
      return false;
    }
  }
  return true;
}

const andOrGlobalRe = /\b(?:and|or)\b/giu;
const andOrRe = /\b(?:and|or)\b/iu;

export type NegMatcherSpec = {
  readonly negRe: RegExp;
  readonly trailRe: RegExp;
  readonly subordRe: RegExp;
  readonly maxWords: number;
  readonly stickyImmediateRe?: RegExp;
  readonly posVerbGlobalRe?: RegExp;
};

type NegTailState = {
  readonly conjEnds: ReadonlyArray<number>;
  readonly posSpans: ReadonlyArray<Span>;
  cIdx: number;
  pIdx: number;
  lastConjEnd: number;
  latestPosStart: number;
};

function advanceTailPos(s: NegTailState, start: number): boolean {
  while (s.cIdx < s.conjEnds.length && (s.conjEnds[s.cIdx] ?? 0) <= start) {
    s.lastConjEnd = s.conjEnds[s.cIdx++] ?? 0;
  }
  while (s.pIdx < s.posSpans.length && (s.posSpans[s.pIdx]?.[1] ?? 0) <= start) {
    s.latestPosStart = s.posSpans[s.pIdx++]?.[0] ?? -1;
  }
  return s.latestPosStart >= s.lastConjEnd;
}

/** Precomputes O(N) leading and trailing negation matching across a single clause segment. */
export function createClauseNegMatcher(
  seg: string,
  spec: NegMatcherSpec,
): (start: number, end: number) => boolean {
  const firstNeg = spec.negRe.exec(seg);
  const firstNegIdx = firstNeg?.index ?? Number.POSITIVE_INFINITY;
  const firstNegEnd = firstNeg ? firstNeg.index + firstNeg[0].length : Number.POSITIVE_INFINITY;
  const trailStarts = [...seg.matchAll(spec.trailRe)].map((m) => m.index);
  const checkLead = (s: number) =>
    s >= firstNegEnd || (s > firstNegIdx && spec.negRe.test(seg.slice(firstNegIdx, s)));
  const checkImm = (end: number) => {
    if (!spec.stickyImmediateRe) {
      return false;
    }
    spec.stickyImmediateRe.lastIndex = end;
    return spec.stickyImmediateRe.test(seg);
  };
  if (trailStarts.length === 0) {
    return (start, end) => checkLead(start) || checkImm(end);
  }
  const runs: Array<Span> = [...seg.matchAll(/\S+/gu)].map((m) => [m.index, m.index + m[0].length]);
  const tail: NegTailState | undefined = spec.posVerbGlobalRe
    ? {
        conjEnds: [...seg.matchAll(andOrGlobalRe)].map((m) => m.index + m[0].length),
        posSpans: [...seg.matchAll(spec.posVerbGlobalRe)].map((m) => [
          m.index,
          m.index + m[0].length,
        ]),
        cIdx: 0,
        pIdx: 0,
        lastConjEnd: 0,
        latestPosStart: -1,
      }
    : undefined;
  const cursor = { i: 0 };
  let tIdx = 0;
  return (start, end) => {
    if (checkLead(start) || checkImm(end)) {
      return true;
    }
    while (tIdx < trailStarts.length && (trailStarts[tIdx] ?? 0) < end) {
      tIdx += 1;
    }
    const tStart = trailStarts[tIdx];
    if (tStart === undefined || !withinWordLimit(runs, cursor, end, tStart, spec.maxWords)) {
      return false;
    }
    const between = seg.slice(end, tStart);
    return (
      !spec.subordRe.test(between) &&
      !(tail && advanceTailPos(tail, start) && andOrRe.test(between))
    );
  };
}

function polarityStemsOf(
  texts: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): {
  readonly positive: ReadonlySet<string>;
  readonly negated: ReadonlySet<string>;
} {
  const positive = new Set<string>();
  const negated = new Set<string>();
  const spec: NegMatcherSpec = {
    negRe: negationCueRe,
    trailRe: trailingCopulaNegRe,
    subordRe: subordinatorRe,
    maxWords: 8,
  };
  for (const text of texts) {
    for (const seg of splitKeepingAdverbialYet(text.toLowerCase(), metricNegationSplitRe)) {
      let isNegated: ((start: number, end: number) => boolean) | undefined;
      for (const match of seg.matchAll(/[\p{L}\p{N}]+/gu)) {
        const token = match[0];
        if (negationWordRe.test(token)) {
          continue;
        }
        const [stemmed] = tokenize(token);
        if (!stemmed) {
          continue;
        }
        isNegated ??= createClauseNegMatcher(seg, spec);
        if (isNegated(match.index, match.index + token.length)) {
          negated.add(stemmed);
          positive.delete(stemmed);
        } else {
          positive.add(stemmed);
          negated.delete(stemmed);
        }
      }
    }
  }
  return { positive, negated };
}

function cuesInSegment(seg: string): ReadonlyArray<DirCue> {
  const cues: Array<DirCue> = [];
  for (const m of seg.matchAll(increaseDirRe)) {
    cues.push({ dir: 'increase', start: m.index, end: m.index + m[0].length });
  }
  for (const m of seg.matchAll(decreaseDirRe)) {
    cues.push({ dir: 'decrease', start: m.index, end: m.index + m[0].length });
  }
  return cues.toSorted((a, b) => a.start - b.start);
}

function dirClausesOf(
  texts: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): ReadonlyArray<DirClause> {
  const out: Array<DirClause> = [];
  for (const text of texts) {
    for (const seg of splitKeepingAdverbialYet(text, metricClauseSplitRe)) {
      const cues = cuesInSegment(seg);
      if (cues.length === 0) {
        continue;
      }
      const hasInc = cues.some((cue) => cue.dir === 'increase');
      const hasDec = cues.some((cue) => cue.dir === 'decrease');
      if (hasInc !== hasDec) {
        const stripped = seg.replaceAll(increaseDirRe, ' ').replaceAll(decreaseDirRe, ' ');
        out.push({ dir: hasInc ? 'increase' : 'decrease', targets: new Set(tokenize(stripped)) });
        continue;
      }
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
  }
  return out;
}

const sharesTarget = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => {
  for (const item of a) {
    if (b.has(item)) {
      return true;
    }
  }
  return false;
};

/** Whether `candidate` binds a direction to the wrong target metric or flips negation polarity. */
export function hasPolarityOrDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): boolean {
  const sourceClauses = dirClausesOf(sources, tokenize);
  for (const cand of dirClausesOf([candidate], tokenize)) {
    const opposite = cand.dir === 'increase' ? 'decrease' : 'increase';
    if (
      cand.targets.size > 0 &&
      sourceClauses.some((src) => src.dir === opposite && sharesTarget(cand.targets, src.targets))
    ) {
      return true;
    }
    const hasSame = sourceClauses.some(
      (src) =>
        src.dir === cand.dir &&
        (cand.targets.size === 0 || sharesTarget(cand.targets, src.targets)),
    );
    if (!hasSame) {
      return true;
    }
  }
  const candPol = polarityStemsOf([candidate], tokenize);
  const srcPol = polarityStemsOf(sources, tokenize);
  for (const token of candPol.positive) {
    if (srcPol.negated.has(token) && !srcPol.positive.has(token)) {
      return true;
    }
  }
  for (const token of candPol.negated) {
    if (srcPol.positive.has(token) && !srcPol.negated.has(token)) {
      return true;
    }
  }
  return false;
}
