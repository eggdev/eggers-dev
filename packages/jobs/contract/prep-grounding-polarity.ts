import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
import {
  genericEntityHeadRe,
  isPrepQualifiedGenericHead,
  normalizePrepCompounds,
  prepCmpNegGuard,
  prepCompoundStemRe,
  prepExceedNegGuard,
  splitPrepCausalSo,
} from '@repo/jobs/contract/prep-grounding-heads';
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
 * Pure clause-scoped negation-polarity guards for interview prep and role-problem validation.
 */

const metricNegationSplitRe =
  /[.!?;—\n]+|(?<!\b(?:pay|work|billing|fiscal|calendar|school|academic|tax|business|trading|market|sprint|release|budget|shift|rotation|grace|trial|probation|notice|lockup|vesting|cooling|waiting|holding|quiet|blackout|early|late|mid|pre|post|seed|growth|full|part|long|short|half|quarter|self|co|non|cross|multi|inter|intra|in|on|off|sub|re|un|de|over|under|out|up|back|front|end|real|run|build|compile|client|server|user|rent|debt|risk|error|bug|zero|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|day|week|month|year|hour|bi|tri|semi))–|–(?!(?:periods?|weeks?|months?|years?|days?|hours?|cycles?|terms?|sprints?|quarters?|halves?|stages?|time|times|term|size|sized|profit|profits|employed|founder|founders|founded|founding|worker|workers|functional|house|site|office|call|facing|free|stack|end|source|line|scale|based|led|first|only|wide|long|round|day|week|month|year)\b)|,(?!\s+(?:or|nor)\s+(?!(?:i|we|you|they|he|she|it|there|my|our|their|your|not|no|never)\b))|\b(?:but|yet)\b|(?<!\blive(?:\s{1,8}[a-z'’\u2010-\u2013-]{1,20}){0,4}\s{1,8})\bhowever(?![-\u2010-\u2013])\b|(?=\b(?:while|whilst|whereas|though|although|even\s+(?:though|if|when|while)|because|since|unless)\b)|\band\s+(?=(?:i|we|my|our|instead|only|not|no|never|have|has|had|am|is|are|was|were|will|would|can|could|should|did|does|(?:also|still)(?!\s+(?:[a-z]{3,}ly\s+)?(?!(?:during|including|excluding|regarding|concerning|following|pending|according|barring|something|anything|everything|nothing|morning|evening|spring|string|bring|cling|fling|sling|sting|swing|wring|thing|bling)\b)(?:[a-z]{2,}[-\u2010-\u2013])?[a-z]{2,}ing\b))\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|ruled|filtered|screened|weeded|counted|phased|closed|passed|turned|crossed|written|wrote|struck|scratched|cast|set|put|left|steered|opted|stopped|quit|ceased|ditched|abandoned|excluded|dismissed|eschewed|shunned|boycotted|opposed|don['’]t|do\s+not|never)\b(?![-\u2010\u2011]))|\bor\s+(?=(?:i|we|my|our|not|no|never|have|has|had|am|is|are|was|were|will|would|can|could|should|did|does)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|ruled|filtered|screened|weeded|counted|phased|closed|passed|turned|crossed|written|wrote|struck|scratched|cast|set|put|left|steered|opted|stopped|quit|ceased|ditched|abandoned|excluded|dismissed|eschewed|shunned|boycotted|opposed|don['’]t|do\s+not|never)\b(?![-\u2010\u2011]))/giu;
const prepPronounStopRe =
  /^(?:i|we|you|they|he|she|me|us|my|our|your|their|it|its|them|this|that|these|those|and|or|but|the|an|to|of|in|on|at|for|by|with|from|as)$/iu;
const phrasalGap = (stop: string) =>
  `(?:(?!(?:${stop}|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|shall|should|must|but|however|yet|while|though|although)(?=\\s))[\\p{L}\\p{N}/&+#'’\\u2010\\u2011-]+\\s+){0,8}?`;
const negationCueRe = new RegExp(
  String.raw`\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|not${prepCmpNegGuard}|never${prepCmpNegGuard}|neither|nor|without|zero|yet\s+to|avoid(?:s|ed|ing)?|dislike(?:s|d|ing)?|hate(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|skip(?:s|ped|ping)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|exclud(?:e|es|ed|ing)|deprioriti[sz](?:e|es|ed|ing)|ditch(?:es|ed|ing)?|abandon(?:s|ed|ing)?|(?:stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\s+up)\s+(?:targeting|seeking|considering|joining|applying\s+to|picking|choosing|pursuing|wanting|preferring|liking|exploring|entertaining)|uninterested|disinterested|against|averse|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk|step|back|mov)(?:s|ed|es|ing)?\s+${phrasalGap('away')}away\s+from|mov(?:e|es|ed|ing)\s+(?:on\s+from|past)|(?:giv(?:e|es|en|ing)|gave)\s+up\s+on|sw(?:ear(?:s|ing)?|ore|orn)\s+off|pass(?:es|ed|ing)?\s+${phrasalGap('on|up|over')}(?:on|up|over)|turn(?:s|ed|ing)?\s+${phrasalGap('down')}down|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\s+${phrasalGap('out')}out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\s+${phrasalGap('off')}off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\s+${phrasalGap('aside')}aside|(?:leav(?:e|es|ing)|left)\s+${phrasalGap('out')}out|steer(?:s|ed|ing)?\s+${phrasalGap('clear')}clear\s+of|opt(?:s|ed|ing)?\s+${phrasalGap('out')}out\s+of|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${prepExceedNegGuard}|(?:isn|aren|wasn|weren)['’]t${prepCmpNegGuard})\b`,
  'iu',
);
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

export const trailingCopulaNegRe = new RegExp(
  String.raw`\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|shall|should|must|does|do|did)\s+(?:(?!(?:and|or|but|that|which|who|when|where|because|since|if|unless|while)\b)[a-z0-9/'’-]+\s+){0,5}(?:not${prepCmpNegGuard}|never${prepCmpNegGuard}|rarely|hardly|no\s+longer(?!\s+than\b)|yet\s+to)|(?:isn|aren|wasn|weren)['’]t${prepCmpNegGuard}|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${prepExceedNegGuard})\b`,
  'giu',
);

const subordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;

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

const prepHyphenRe = /[-\u2010\u2011]/u;
const prepCompoundTokenRe = /[\p{L}\p{N}]+(?:[-\u2010\u2011][\p{L}\p{N}]+){0,6}/gu;
const prepWsOnlyRe = /^\s+$/u;

const stemPrepPolarityToken = (token: string, tokenize: (t: string) => ReadonlyArray<string>) => {
  if (!prepHyphenRe.test(token)) {
    const [single] = tokenize(token);
    const parts: ReadonlyArray<string> = [];
    return single ? { main: single, parts } : undefined;
  }
  const parts: Array<string> = [];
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
    : { main, parts: prepCompoundStemRe.test(main) ? [] : parts };
};

const prepActionPartObjRe =
  /\b(?:starting|launching|founding|building|running|creating|bootstrapping|growing|scaling|leading|advising|mentoring|backing)\s+(?:(?!(?:and|or|but|not|never|no|without|avoid\w*|skip\w*|reject\w*|refuse\w*|oppose\w*|hate\w*|dislike\w*|for|to|from|in|on|at|with|by|of|as|that|which|who|where|when|while|if|unless|because|since|so)\b)[a-z0-9'’\u2010\u2011-]+\s+){0,4}$/iu;
const prepDirectNegBeforePartRe =
  /\b(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d|ing)?|dislike(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\s+up|without|not|never|no|against|averse\s+to|tired\s+of|done\s+with|sick\s+of|fed\s+up\s+with)\s+(?:[a-z'’-]+\s+){0,2}$/iu;
const prepCoordPosVpBeforePartRe =
  /\band\s+(?:live|stay|work|move|travel|relocate|settle|consult|freelance|operate|remain|continue|focus|plan|build|run)\b(?:\s+(?!(?:and|or|but|not|never|no|without|avoid\w*|skip\w*|hate\w*|dislike\w*|refuse\w*|reject\w*|oppose\w*)\b)[a-z0-9'’\u2010\u2011-]+){1,5}\s+$/iu;
const prepPrevWordBeforePartRe = /([\p{L}\p{N}]+)\s+$/u;
const isPrepUnnegatedActionPartObj = (seg: string, index: number): boolean => {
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
    !(prev !== '' && genericEntityHeadRe.test(prev))
  );
};
type PrepPairState = { pns: string; pne: number; pps: string; ppe: number };
function recordPairAdjacency(
  seg: string,
  st: PrepPairState,
  sets: { positive: Set<string>; negated: Set<string>; clausePos: Array<string> },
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

function recordPrepClauseTokens(
  seg: string,
  spec: NegMatcherSpec,
  tokenize: (text: string) => ReadonlyArray<string>,
  positive: Set<string>,
  negated: Set<string>,
  expandCompounds: boolean,
): { readonly clausePos: Array<string>; readonly hasNegTopic: boolean } {
  const clausePos: Array<string> = [];
  let hasNegTopic = false;
  const negCache: { fn?: (start: number, end: number) => boolean } = {};
  const checkNeg = (start: number, end: number) =>
    (negCache.fn ??= createClauseNegMatcher(maskPrepCancelledNeg(seg), spec))(start, end);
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
    if (token.length < 2 || prepPronounStopRe.test(token) || negationWordRe.test(token)) {
      continue;
    }
    const stemmed = stemPrepPolarityToken(token, tokenize);
    if (!stemmed) {
      continue;
    }
    const { main, parts } = stemmed;
    const keep =
      genericEntityHeadRe.test(token) &&
      isPrepQualifiedGenericHead(seg, match.index, end, isPrepTopicToken, (tok) =>
        negationWordRe.test(tok),
      );
    const neg = checkNeg(match.index, end);
    if (neg && isPrepUnnegatedActionPartObj(seg, match.index)) {
      st.pns = '';
      continue;
    }
    const topicHit =
      isPrepTopicToken(token) ||
      (parts.length > 0 && token.split(prepHyphenRe).some(isPrepTopicToken));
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
  let lastPositiveStems: Array<string> = [];
  let lastPositivePlural = false;
  let lastPluralPositiveStems: Array<string> = [];
  for (const text of texts) {
    for (const seg of splitKeepingAdverbialYet(
      normalizePrepCompounds(text.toLowerCase()),
      metricNegationSplitRe,
    ).flatMap(splitPrepCausalSo)) {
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
        expandCompounds,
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

const hasConflictingPrepCompound = (
  cand: ReadonlySet<string>,
  srcPos: ReadonlySet<string>,
  srcNeg: ReadonlySet<string>,
): boolean => {
  const allSrc = [...srcPos, ...srcNeg];
  return [...cand].some((tok) => {
    if (!prepCompoundStemRe.test(tok) || srcPos.has(tok) || srcNeg.has(tok)) {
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
