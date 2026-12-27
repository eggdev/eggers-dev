import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
import * as PrepGroundingDirLex from '@repo/jobs/contract/prep-grounding-dir-lex';
import * as PrepGroundingHeads from '@repo/jobs/contract/prep-grounding-heads';
import * as PrepGroundingParen from '@repo/jobs/contract/prep-grounding-paren';

/** Pure clause-scoped negation-polarity guards for interview prep and role-problem validation. */

const metricNegationSplitRe =
  /[.!?;—\n]+|–{2,}|(?<!\p{L})–|–(?!\p{L})|,(?!\s+(?:or|nor)\s+(?!(?:i|we|you|they|he|she|it|there|my|our|their|your|not|no|never)\b))|\b(?:but|yet)\b|(?<!\blive(?:\s{1,8}[a-z'’\u2010-\u2013-]{1,20}){0,4}\s{1,8})\bhowever(?![-\u2010-\u2013])\b|(?=\b(?:while|whilst|whereas|though|although|even\s+(?:though|if|when|while)|because|since|unless)\b)|\band\s+(?=(?:i|we|my|our|instead|only|not|no|never|have|has|had|am|is|are|was|were|will|would|can|could|should|did|does|(?:also|still)(?!\s+(?:[a-z]{3,}ly\s+)?(?!(?:during|including|excluding|regarding|concerning|following|pending|according|barring|something|anything|everything|nothing|morning|evening|spring|string|bring|cling|fling|sling|sting|swing|wring|thing|bling)\b)(?:[a-z]{2,}[-\u2010-\u2013])?[a-z]{2,}ing\b))\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|ruled|filtered|screened|weeded|counted|phased|closed|passed|turned|crossed|written|wrote|struck|scratched|cast|set|put|left|steered|opted|stopped|quit|ceased|ditched|abandoned|excluded|dismissed|eschewed|shunned|boycotted|opposed|don['’]t|do\s+not|never)\b(?![-\u2010\u2011]))|\bor\s+(?=(?:i|we|my|our|not|no|never|have|has|had|am|is|are|was|were|will|would|can|could|should|did|does)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|ruled|filtered|screened|weeded|counted|phased|closed|passed|turned|crossed|written|wrote|struck|scratched|cast|set|put|left|steered|opted|stopped|quit|ceased|ditched|abandoned|excluded|dismissed|eschewed|shunned|boycotted|opposed|don['’]t|do\s+not|never)\b(?![-\u2010\u2011]))/giu;
const prepPronounStopRe =
  /^(?:i|we|you|they|he|she|me|us|my|our|your|their|it|its|them|this|that|these|those|and|or|but|the|an|to|of|in|on|at|for|by|with|from|as)$/iu;
const { parenGap8 } = PrepGroundingParen;
const negationCueRe = new RegExp(
  String.raw`\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|not${PrepGroundingHeads.prepCmpNegGuard}|never${PrepGroundingHeads.prepCmpNegGuard}|neither|nor|without|zero|yet\s+to|${PrepGroundingParen.directRejectVerbExpr}|${PrepGroundingParen.cessativePrefVerbExpr}|uninterested|disinterested|against|averse|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk|step|back|mov)(?:s|ed|es|ing)?\s+${parenGap8('away')}away\s+from|mov(?:e|es|ed|ing)\s+(?:on\s+from|past)|(?:giv(?:e|es|en|ing)|gave)\s+up\s+on|sw(?:ear(?:s|ing)?|ore|orn)\s+off|pass(?:es|ed|ing)?\s+${parenGap8('on|up|over')}(?:on|up|over)|turn(?:s|ed|ing)?\s+${parenGap8('down')}down|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\s+${parenGap8('out')}out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\s+${parenGap8('off')}off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\s+${parenGap8('aside')}aside|(?:leav(?:e|es|ing)|left)\s+${parenGap8('out')}out|steer(?:s|ed|ing)?\s+${parenGap8('clear')}clear\s+of|opt(?:s|ed|ing)?\s+${parenGap8('out')}out\s+of|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${PrepGroundingHeads.prepExceedNegGuard}|(?:isn|aren|wasn|weren)['’]t${PrepGroundingHeads.prepCmpNegGuard})\b`,
  'iu',
);
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

export const trailingCopulaNegRe = new RegExp(
  String.raw`\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|shall|should|must|does|do|did)\s+(?:(?!(?:and|or|but|that|which|who|when|where|because|since|if|unless|while)\b)[a-z0-9/'’-]+\s+){0,5}(?:not${PrepGroundingHeads.prepCmpNegGuard}|never${PrepGroundingHeads.prepCmpNegGuard}|rarely|hardly|no\s+longer(?!\s+than\b)|yet\s+to)|(?:isn|aren|wasn|weren)['’]t${PrepGroundingHeads.prepCmpNegGuard}|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${PrepGroundingHeads.prepExceedNegGuard})\b`,
  'giu',
);

export const subordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;

export type Span = readonly [number, number];

export function withinWordLimit(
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
export const andOrRe = /\b(?:and|or)\b/iu;

export type NegTailState = {
  readonly conjEnds: ReadonlyArray<number>;
  readonly posSpans: ReadonlyArray<Span>;
  cIdx: number;
  pIdx: number;
  lastConjEnd: number;
  latestPosStart: number;
};

export type NegMatcherSpec = {
  readonly negRe: RegExp;
  readonly trailRe: RegExp;
  readonly subordRe: RegExp;
  readonly maxWords: number;
  readonly stickyImmediateRe?: RegExp;
  readonly posVerbGlobalRe?: RegExp;
  readonly needsExtraCheck?: (seg: string, firstNeg: RegExpExecArray | null) => boolean;
  readonly buildExtraCheck?: (
    seg: string,
    tail: NegTailState,
    runs: ReadonlyArray<Span>,
  ) => (start: number, end: number) => boolean;
};

export function advanceTailPos(s: NegTailState, start: number): boolean {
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
  const needsExtra = spec.needsExtraCheck?.(seg, firstNeg) ?? false;
  if (trailStarts.length === 0 && !needsExtra) {
    return (start, end) => checkLead(start) || checkImm(end);
  }
  const runs: Span[] = [...seg.matchAll(/\S+/gu)].map((m) => [m.index, m.index + m[0].length]);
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
  const checkExtra = needsExtra && tail ? spec.buildExtraCheck?.(seg, tail, runs) : undefined;
  const cursor = { i: 0 };
  let tIdx = 0;
  return (start, end) => {
    if (checkLead(start) || checkImm(end) || checkExtra?.(start, end)) {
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

const prepHyphenRe = /[-\u2010\u2011\u2013]/u;
const prepCompoundTokenRe = /[\p{L}\p{N}]+(?:[-\u2010\u2011\u2013][\p{L}\p{N}]+){0,6}/gu;
const prepWsOnlyRe = /^\s+$/u;

const stemPrepPolarityToken = (token: string, tokenize: (t: string) => ReadonlyArray<string>) => {
  if (!prepHyphenRe.test(token)) {
    const [single] = tokenize(token);
    const parts: ReadonlyArray<string> = [];
    return single ? { main: single, parts } : undefined;
  }
  const parts: string[] = [];
  const main = token
    .split(prepHyphenRe)
    .map((part) => {
      const [s] = tokenize(part);
      if (s) {
        parts.push(s);
      }
      return s ?? part.toLowerCase();
    })
    .join('-');
  return parts.length === 0
    ? undefined
    : { main, parts: PrepGroundingHeads.prepCompoundStemRe.test(main) ? [] : parts };
};

const prepActionPartObjRe =
  /\b(?:starting|launching|founding|building|running|creating|bootstrapping|growing|scaling|leading|advising|mentoring|backing)\s+(?:(?!(?:and|or|but|not|never|no|without|avoid\w*|skip\w*|reject\w*|refuse\w*|oppose\w*|hate\w*|dislike\w*|for|to|from|in|on|at|with|by|of|as|that|which|who|where|when|while|if|unless|because|since|so)\b)[a-z0-9'’\u2010\u2011-]+\s+){0,4}$/iu;
const prepDirectNegBeforePartRe =
  /\b(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d|ing)?|dislike(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\s+up|without|not|never|no|against|averse\s+to|tired\s+of|done\s+with|sick\s+of|fed\s+up\s+with)\s+(?:[a-z'’-]+\s+){0,2}$/iu;
const prepCoordPosVpBeforePartRe =
  /\band\s+(?:live|stay|work|move|travel|relocate|settle|consult|freelance|operate|remain|continue|focus|plan|build|run)\b(?:\s+(?!(?:and|or|but|not|never|no|without|avoid\w*|skip\w*|hate\w*|dislike\w*|refuse\w*|reject\w*|oppose\w*)\b)[a-z0-9'’\u2010\u2011-]+){1,5}\s+$/iu;
const prepPrevWordBeforePartRe = /([\p{L}\p{N}]+)\s+$/u;
export const isPrepUnnegatedActionPartObj = (seg: string, index: number): boolean => {
  const tailStart = Math.max(0, index - 96);
  const m = prepActionPartObjRe.exec(seg.slice(tailStart, index));
  if (!m) {
    return false;
  }
  const partIdx = tailStart + m.index;
  const before = seg.slice(Math.max(0, partIdx - 80), partIdx);
  const prev = prepPrevWordBeforePartRe.exec(before)?.[1] ?? '';
  return (
    prepCoordPosVpBeforePartRe.test(before) &&
    !prepDirectNegBeforePartRe.test(before) &&
    !(prev !== '' && PrepGroundingHeads.genericEntityHeadRe.test(prev))
  );
};
type PrepPairState = { pns: string; pne: number; pps: string; ppe: number };
function recordPairAdjacency(
  seg: string,
  st: PrepPairState,
  sets: { positive: Set<string>; negated: Set<string>; clausePos: string[] },
  item: {
    idx: number;
    end: number;
    main: string;
    hasParts: boolean;
    topicHit: boolean;
    neg: boolean;
    expand: boolean;
  },
): void {
  const prevStem = item.neg ? st.pns : st.pps;
  const prevEnd = item.neg ? st.pne : st.ppe;
  if (
    item.expand &&
    !item.hasParts &&
    prevStem &&
    prepWsOnlyRe.test(seg.slice(prevEnd, item.idx))
  ) {
    const pair = `${prevStem}-${item.main}`;
    (item.neg ? sets.negated : sets.positive).add(pair);
    if (item.neg) {
      sets.positive.delete(pair);
    } else if (item.topicHit) {
      sets.clausePos.push(pair);
    }
  }
  const next = item.hasParts ? '' : item.main;
  st.pns = item.neg ? next : '';
  st.pne = item.neg ? item.end : st.pne;
  st.pps = item.neg ? '' : next;
  st.ppe = item.neg ? st.ppe : item.end;
}

export type PolarityTokenOpts = {
  readonly isStop: (tok: string) => boolean;
  readonly isNegToken: (tok: string) => boolean;
  readonly isTopic: (tok: string) => boolean;
  readonly stemToken: (
    token: string,
  ) => { readonly main: string; readonly parts: ReadonlyArray<string> } | undefined;
  readonly isNegated: (start: number, end: number) => boolean;
};

/** Records clause polarity tokens and compound-pair adjacencies into `positive`/`negated` sets. */
export function recordPolarityTokens(
  seg: string,
  positive: Set<string>,
  negated: Set<string>,
  expandCompounds: boolean,
  opts: PolarityTokenOpts,
): { readonly clausePos: string[]; readonly hasNegTopic: boolean } {
  const clausePos: string[] = [];
  let hasNegTopic = false;
  const st: PrepPairState = { pns: '', pne: -1, pps: '', ppe: -1 };
  const sets = { positive, negated, clausePos };
  const apply = (s: string, neg: boolean, keep: boolean): void => {
    (neg ? negated : positive).add(s);
    if (!keep) {
      (neg ? positive : negated).delete(s);
    }
  };
  for (const match of seg.matchAll(prepCompoundTokenRe)) {
    const token = match[0];
    const end = match.index + token.length;
    if (token.length < 2 || opts.isStop(token) || opts.isNegToken(token)) {
      continue;
    }
    const stemmed = opts.stemToken(token);
    if (!stemmed || stemmed.main === '') {
      continue;
    }
    const { main, parts } = stemmed;
    const keep =
      PrepGroundingHeads.genericEntityHeadRe.test(token) &&
      PrepGroundingHeads.isPrepQualifiedGenericHead(
        seg,
        match.index,
        end,
        opts.isTopic,
        opts.isNegToken,
      );
    const neg = opts.isNegated(match.index, end);
    if (neg && isPrepUnnegatedActionPartObj(seg, match.index)) {
      st.pns = '';
      continue;
    }
    const topicHit =
      opts.isTopic(token) || (parts.length > 0 && token.split(prepHyphenRe).some(opts.isTopic));
    const stems = expandCompounds && parts.length > 0 ? [main, ...parts] : [main];
    for (const s of stems) {
      apply(s, neg, keep);
    }
    if (neg) {
      hasNegTopic ||= topicHit;
    } else if (topicHit) {
      clausePos.push(...stems);
    }
    recordPairAdjacency(seg, st, sets, {
      idx: match.index,
      end,
      main,
      hasParts: parts.length > 0,
      topicHit,
      neg,
      expand: expandCompounds,
    });
  }
  return { clausePos, hasNegTopic };
}

function recordPrepClauseTokens(
  seg: string,
  spec: NegMatcherSpec,
  tokenize: (text: string) => ReadonlyArray<string>,
  positive: Set<string>,
  negated: Set<string>,
  expandCompounds: boolean,
): { readonly clausePos: string[]; readonly hasNegTopic: boolean } {
  const negCache: { fn?: (start: number, end: number) => boolean } = {};
  return recordPolarityTokens(seg, positive, negated, expandCompounds, {
    isStop: (tok) => prepPronounStopRe.test(tok),
    isNegToken: (tok) => negationWordRe.test(tok),
    isTopic: PrepGroundingParen.isPrepTopicToken,
    stemToken: (tok) => stemPrepPolarityToken(tok, tokenize),
    isNegated: (start, end) =>
      (negCache.fn ??= createClauseNegMatcher(PrepGroundingParen.maskPrepCancelledNeg(seg), spec))(
        start,
        end,
      ),
  });
}

function polarityStemsOf(
  texts: ReadonlyArray<string>,
  tokenize: (t: string) => ReadonlyArray<string>,
  expandCompounds = true,
) {
  const positive = new Set<string>();
  const negated = new Set<string>();
  const spec: NegMatcherSpec = {
    negRe: negationCueRe,
    trailRe: trailingCopulaNegRe,
    subordRe: subordinatorRe,
    maxWords: 8,
  };
  let lastPositiveStems: string[] = [];
  let lastPositivePlural = false;
  let lastPluralPositiveStems: string[] = [];
  for (const text of texts) {
    for (const seg of PrepGroundingParen.splitKeepingAdverbialYet(
      PrepGroundingHeads.normalizePrepCompounds(
        PrepGroundingDirLex.normalizeClauseEnDashes(text).toLowerCase(),
      ),
      metricNegationSplitRe,
    ).flatMap(PrepGroundingHeads.splitPrepCausalSo)) {
      if (seg.trim() === '') {
        continue;
      }
      if (PrepGroundingParen.isPrepAnaphoricReversal(seg)) {
        const usePlural =
          PrepGroundingParen.isPrepPluralAnaphor(seg) &&
          !lastPositivePlural &&
          lastPluralPositiveStems.length > 0;
        const target = usePlural ? lastPluralPositiveStems : lastPositiveStems;
        for (const stemmed of target) {
          negated.add(stemmed);
          positive.delete(stemmed);
        }
        lastPositiveStems = [];
        lastPositivePlural = false;
        lastPluralPositiveStems =
          usePlural || PrepGroundingParen.isPrepPluralTargetClause(seg)
            ? []
            : lastPluralPositiveStems;
        continue;
      }
      const { clausePos, hasNegTopic } = recordPrepClauseTokens(
        seg,
        spec,
        tokenize,
        positive,
        negated,
        expandCompounds,
      );
      const frameOnly = PrepGroundingParen.isPrepFrameClause(seg);
      if (clausePos.length > 0 && !frameOnly) {
        lastPositiveStems = clausePos;
        lastPositivePlural = PrepGroundingParen.isPrepPluralTargetClause(seg);
        lastPluralPositiveStems = lastPositivePlural ? clausePos : lastPluralPositiveStems;
      } else if (hasNegTopic && !frameOnly) {
        lastPositiveStems = [];
        lastPositivePlural = false;
        lastPluralPositiveStems = PrepGroundingParen.isPrepPluralTargetClause(seg)
          ? []
          : lastPluralPositiveStems;
      }
    }
  }
  return { positive, negated };
}

const hasConflictingPrepCompound = (
  cand: ReadonlySet<string>,
  srcPos: ReadonlySet<string>,
  srcNeg: ReadonlySet<string>,
): boolean => {
  const allSrc = [...srcPos, ...srcNeg];
  return [...cand].some((tok) => {
    if (!PrepGroundingHeads.prepCompoundStemRe.test(tok) || srcPos.has(tok) || srcNeg.has(tok)) {
      return false;
    }
    const base = tok.slice(tok.lastIndexOf('-') + 1);
    return allSrc.some((s) => s === base || s.endsWith(`-${base}`));
  });
};

/** Whether `candidate` binds a direction to the wrong target metric or flips negation polarity. */
export function hasPolarityOrDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): boolean {
  if (hasDirectionConflict(candidate, sources, tokenize)) {
    return true;
  }
  const candPol = polarityStemsOf([candidate], tokenize, false);
  const srcPol = polarityStemsOf(sources, tokenize, true);
  return (
    hasConflictingPrepCompound(candPol.positive, srcPol.positive, srcPol.negated) ||
    hasConflictingPrepCompound(candPol.negated, srcPol.positive, srcPol.negated) ||
    [...candPol.positive].some((t) => srcPol.negated.has(t) && !srcPol.positive.has(t)) ||
    [...candPol.negated].some((t) => srcPol.positive.has(t) && !srcPol.negated.has(t))
  );
}
