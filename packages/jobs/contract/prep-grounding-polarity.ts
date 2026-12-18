import {
  isPrepAnaphoricReversal,
  isPrepFrameClause,
  isPrepPluralAnaphor,
  isPrepPluralTargetClause,
  isPrepTopicToken,
  maskPrepCancelledNeg,
  splitKeepingAdverbialYet,
} from '@repo/jobs/contract/prep-grounding-paren';

/**
 * Pure clause-scoped directional metric binding and negation-polarity guards
 * for interview prep and role-problem validation.
 */

const metricClauseSplitRe =
  /[•·‣»›«‹\u2012\u2015\u2190-\u21FF\u25A0-\u27FF\u2900-\u297F]+|(?:[.!?;,\n–—|]|(?![°©®™\u2190-\u21FF\u25A0-\u27FF\u2900-\u297F])\p{So}|-[->]|=>)+|(?<!\s)\s+&\s+|(?<!\s)\s+\+\s+(?![\d$€£¥])|(?<!\s)(?:\s+\/\s*|\/(?:\s+|(?=[([])))|(?<=[)\]])\/\s*|\b(?:and|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|after|before|until|once|so|despite|alongside|plus|versus|vs|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b/giu;
const metricNegationSplitRe =
  /[.!?;,\n–—]+|\b(?:but|however|yet)\b|(?=\b(?:while|whilst|whereas|though|although|even\s+(?:though|if|when|while)|because|since|unless)\b)|\band\s+(?=(?:i|we|my|our|also|still|instead|only)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|don['’]t|do\s+not|never)\b)/giu;
const prepPronounStopRe =
  /^(?:i|we|you|they|he|she|me|us|my|our|your|their|it|its|them|this|that|these|those|and|or|but|the|an|to|of|in|on|at|for|by|with|from|as)$/iu;
const optGap8 = "(?:[\\p{L}\\p{N}/&+#'’-]+\\s+){0,8}";
const negationCueRe = new RegExp(
  String.raw`\b(?:no|not|never|neither|nor|without|zero|yet\s+to|avoid(?:s|ed|ing)?|dislike(?:s|d|ing)?|hate(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|skip(?:s|ped|ping)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|exclud(?:e|es|ed|ing)|deprioriti[sz](?:e|es|ed|ing)|ditch(?:es|ed|ing)?|abandon(?:s|ed|ing)?|(?:stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\s+up)\s+(?:targeting|seeking|considering|joining|applying\s+to|picking|choosing|pursuing|wanting|preferring|liking|exploring|entertaining)|uninterested|disinterested|against|averse|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk|step|back|mov)(?:s|ed|es|ing)?\s+${optGap8}away\s+from|mov(?:e|es|ed|ing)\s+(?:on\s+from|past)|(?:giv(?:e|es|en|ing)|gave)\s+up\s+on|sw(?:ear(?:s|ing)?|ore|orn)\s+off|pass(?:es|ed|ing)?\s+${optGap8}(?:on|up|over)|turn(?:s|ed|ing)?\s+${optGap8}down|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\s+${optGap8}out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\s+${optGap8}off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\s+${optGap8}aside|(?:leav(?:e|es|ing)|left)\s+${optGap8}out|steer(?:s|ed|ing)?\s+${optGap8}clear\s+of|opt(?:s|ed|ing)?\s+${optGap8}out\s+of|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b`,
  'iu',
);
const genericEntityHeadRe =
  /^(?:compan(?:y|ies)|startups?|firms?|orgs?|organizations?|enterprises?|employers?|businesses?|teams?|roles?|jobs?|positions?|workplaces?|cultures?|environments?|agenc(?:y|ies)|consultanc(?:y|ies)|projects?|systems?|products?|services?|clients?|customers?|markets?|industr(?:y|ies))$/iu;
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

export const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/giu;
export const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|higher|slower|longer|larger)\b/giu;

export const trailingCopulaNegRe =
  /\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|should|does|do|did)\s+(?:(?!(?:and|or|but|that|which|who|when|where|because|since|if|unless|while)\b)[a-z0-9/'’-]+\s+){0,5}(?:not|never|rarely|hardly|no\s+longer|yet\s+to)|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|couldn['’]t|mustn['’]t|doesn['’]t|don['’]t|didn['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/giu;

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
  const firstNegWordEnd = firstNeg
    ? firstNeg.index + (firstNeg[0].match(/^\S+/u)?.[0].length ?? 0)
    : Number.POSITIVE_INFINITY;
  const trailStarts = [...seg.matchAll(spec.trailRe)].map((m) => m.index);
  const checkLead = (s: number) => s >= firstNegWordEnd;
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

const nonSpecificModRe =
  /^(?:all|any|every|each|some|no|none|zero|such|single|entire|whole|other|another|few|several|various|certain|remaining|additional|further|more|extra|actual|real|possible|potential|available|existing|new|current|future|upcoming|next|open|active|individual|separate|specific|particular|given|those|these|that|this|the|my|our|their|your|its)$/iu;
const universalQuantBeforeRe = /\b(?:all|any|every|each)\b/iu;
const restrictivePostModRe =
  /^\s*(?:that|which|who|where|with(?!\s+no\s+exceptions?\b)|without(?!\s+exceptions?\b)|offering|requiring|using|having|above|over|under|below)\b/iu;
const prevWordRe = /([\p{L}\p{N}]+)\s*$/u;

const isPrepQualifiedGenericHead = (seg: string, start: number, end: number): boolean => {
  const prevWord =
    prevWordRe.exec(seg.slice(Math.max(0, start - 40), start))?.[1]?.toLowerCase() ?? '';
  const hasPre =
    prevWord !== '' &&
    isPrepTopicToken(prevWord) &&
    !genericEntityHeadRe.test(prevWord) &&
    !negationWordRe.test(prevWord) &&
    !nonSpecificModRe.test(prevWord);
  const hasPost =
    !universalQuantBeforeRe.test(seg.slice(Math.max(0, start - 20), start)) &&
    restrictivePostModRe.test(seg.slice(end, end + 36));
  return hasPre || hasPost;
};

function recordPrepClauseTokens(
  seg: string,
  spec: NegMatcherSpec,
  tokenize: (text: string) => ReadonlyArray<string>,
  positive: Set<string>,
  negated: Set<string>,
): { readonly clausePos: Array<string>; readonly hasNegTopic: boolean } {
  const clausePos: Array<string> = [];
  let hasNegTopic = false;
  let isNegated: ((start: number, end: number) => boolean) | undefined;
  for (const match of seg.matchAll(/[\p{L}\p{N}]+/gu)) {
    const token = match[0];
    if (token.length < 2 || prepPronounStopRe.test(token) || negationWordRe.test(token)) {
      continue;
    }
    const [stemmed] = tokenize(token);
    if (!stemmed) {
      continue;
    }
    const end = match.index + token.length;
    const keep =
      genericEntityHeadRe.test(token) && isPrepQualifiedGenericHead(seg, match.index, end);
    isNegated ??= createClauseNegMatcher(maskPrepCancelledNeg(seg), spec);
    if (isNegated(match.index, end)) {
      negated.add(stemmed);
      if (!keep) {
        positive.delete(stemmed);
      }
      hasNegTopic ||= isPrepTopicToken(token);
    } else {
      positive.add(stemmed);
      if (!keep) {
        negated.delete(stemmed);
      }
      if (isPrepTopicToken(token)) {
        clausePos.push(stemmed);
      }
    }
  }
  return { clausePos, hasNegTopic };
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
  let lastPositiveStems: Array<string> = [];
  let lastPositivePlural = false;
  let lastPluralPositiveStems: Array<string> = [];
  for (const text of texts) {
    for (const seg of splitKeepingAdverbialYet(text.toLowerCase(), metricNegationSplitRe)) {
      if (seg.trim() === '') {
        continue;
      }
      if (isPrepAnaphoricReversal(seg)) {
        const usePlural =
          isPrepPluralAnaphor(seg) && !lastPositivePlural && lastPluralPositiveStems.length > 0;
        const target = usePlural ? lastPluralPositiveStems : lastPositiveStems;
        for (const stemmed of target) {
          negated.add(stemmed);
          positive.delete(stemmed);
        }
        lastPositiveStems = [];
        lastPositivePlural = false;
        lastPluralPositiveStems =
          usePlural || isPrepPluralTargetClause(seg) ? [] : lastPluralPositiveStems;
        continue;
      }
      const { clausePos, hasNegTopic } = recordPrepClauseTokens(
        seg,
        spec,
        tokenize,
        positive,
        negated,
      );
      const frameOnly = isPrepFrameClause(seg);
      if (clausePos.length > 0 && !frameOnly) {
        lastPositiveStems = clausePos;
        lastPositivePlural = isPrepPluralTargetClause(seg);
        lastPluralPositiveStems = lastPositivePlural ? clausePos : lastPluralPositiveStems;
      } else if (hasNegTopic && !frameOnly) {
        lastPositiveStems = [];
        lastPositivePlural = false;
        lastPluralPositiveStems = isPrepPluralTargetClause(seg) ? [] : lastPluralPositiveStems;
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

const sharedCount = (a: ReadonlySet<string>, b: ReadonlySet<string>): number => {
  let count = 0;
  for (const item of a) {
    count += b.has(item) ? 1 : 0;
  }
  return count;
};

const isSubsetOf = (sub: ReadonlySet<string>, sup: ReadonlySet<string>): boolean =>
  sub.size > 0 && [...sub].every((item) => sup.has(item));

function isConflictingDirClause(cand: DirClause, sourceClauses: ReadonlyArray<DirClause>): boolean {
  if (cand.targets.size === 0) {
    return !sourceClauses.some((src) => src.dir === cand.dir);
  }
  let bestSame = 0;
  let bestOpp = 0;
  for (const src of sourceClauses) {
    const overlap = sharedCount(cand.targets, src.targets);
    if (src.dir === cand.dir) {
      bestSame = Math.max(bestSame, overlap);
    } else {
      bestOpp = Math.max(bestOpp, overlap);
    }
  }
  const smugglesOpp = sourceClauses.some(
    (src) =>
      src.dir !== cand.dir &&
      isSubsetOf(src.targets, cand.targets) &&
      !sourceClauses.some((same) => same.dir === cand.dir && isSubsetOf(src.targets, same.targets)),
  );
  return bestSame === 0 || bestOpp >= bestSame || smugglesOpp;
}

/** Whether `candidate` binds a direction to the wrong target metric or flips negation polarity. */
export function hasPolarityOrDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): boolean {
  const sourceClauses = dirClausesOf(sources, tokenize);
  for (const cand of dirClausesOf([candidate], tokenize)) {
    if (isConflictingDirClause(cand, sourceClauses)) {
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
