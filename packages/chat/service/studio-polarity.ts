import { normalizeChatRelativePeriods } from '@repo/chat/service/studio-metric-lex';
import {
  finiteClauseVerbRe,
  isFrameClause,
  isPluralTargetClause,
  splitClauses,
  stripOwnerExperiencer,
} from '@repo/chat/service/studio-polarity-frame';
import type { FrameClauseChecks } from '@repo/chat/service/studio-polarity-frame';

/**
 * Clause-level polarity analysis and coordinated-list splitting for guided
 * studio interview grounding across turns and preference reversals.
 */

const wordSet = (words: string) => new Set(words.split(' '));
export const chatStopwords = wordSet(
  'a across actually an and are as at basically be been but by can compared contrast could did do does during for frankly from had has have he her his honestly how in into is it its like looking may me might my of ok okay on onto or our per prefer relative she should sure that the their them these they this those through throughout to versus via vs want was we were well whereas will with within would yes you your',
);

const chatStemRules: ReadonlyArray<readonly [number, string, string]> =
  '6:ing: 5:ed: 5:ies:y 5:es: 4:s:'.split(' ').map((entry) => {
    const [min, suf, rep = ''] = entry.split(':');
    return [Number(min), suf ?? '', rep] as const;
  });

export function stemChatWord(word: string): string {
  const lower = word.toLowerCase();
  const hit = chatStemRules.find(([min, suf]) => lower.length >= min && lower.endsWith(suf));
  return hit ? `${lower.slice(0, -hit[1].length)}${hit[2]}` : lower;
}

const negationCueRe =
  /\b(?:no|not|never|neither|nor|without|zero|none|avoid(?:s|ed|ing)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|skip(?:s|ped|ping)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|uninterested|disinterested|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|hardly|barely|scarcely|rarely|seldom|exclud(?:e|ed|es|ing)|except(?:ing)?|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?away\s+from|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:on|up|over)|turn(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?down|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?off|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?clear\s+of|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b|\b(?:no|zero|little|none)\b[^,]{1,48}\b(?:in|for|to|on|at|of|toward|towards|about|regarding|with)\b/iu;

const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

const trailingCopulaNegRe =
  /\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|should|does|do|did)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:not|never|rarely|hardly|no\s+longer)|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|doesn['’]t|don['’]t|didn['’]t)\b/iu;

const subordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;

const positivePrefVerbRe =
  /\b(?:prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|prioriti[sz](?:e|es|ed|ing)|focus(?:es|ed|ing)?|valu(?:e|es|ed|ing)|target(?:s|ed|ing)?)\b/iu;

const copulaRe = /\b(?:is|are|was|were|seems?|feels?)\b/iu;
const relOrPronRe = /\b(?:that|which)\b|\b(?=(?:i|we)\b)/iu;
const relOrPronSpanRe = /\b(?:(that|which)|(?:i|we))\b/giu;
const cleftBreakInLeftRe =
  /\b(?:and|but|however|because|since|when|where|if|unless|until|before|after|so|while|whilst|though|although)\b/iu;
const cleftBreakGlobalRe = /[.!?;,\n–—]+|\b(?:but|however|though|although|whereas)\b/giu;
const cleftOwnerRefRe = /\b(?:i|we|me|us|my|our)\b/iu;
const cleftDoubleNegRe = /\b(?:don['’]t|do\s+not)\s+mind\b|\b(?:can['’]t|cannot)\s+wait\b/iu;
const cleftImpersonalNegRe =
  /\b(?:not|never|no\s+longer|hardly|barely|rarely|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot)\b[^.!?;,\n]{0,32}\b(?:for\s+(?:me|us)|a\s+(?:fit|match|priority|preference|goal)|my\s+(?:preference|goal|priority|style)|work\s+for\s+(?:me|us))\b/iu;
const trailingCopulaNegGlobalRe = new RegExp(trailingCopulaNegRe.source, 'giu');
const positivePrefVerbGlobalRe = new RegExp(positivePrefVerbRe.source, 'giu');
const andOrGlobalRe = /\b(?:and|or)\b/giu;
const andOrRe = /\b(?:and|or)\b/iu;

type Span = readonly [number, number];
type TailPos = {
  readonly conjEnds: ReadonlyArray<number>;
  readonly posSpans: ReadonlyArray<Span>;
  cIdx: number;
  pIdx: number;
  lastConjEnd: number;
  latestPosStart: number;
};

function countRunsAtMost(runs: ReadonlyArray<Span>, cur: { i: number }, from: number, to: number) {
  while (cur.i < runs.length && (runs[cur.i]?.[1] ?? 0) <= from) {
    cur.i += 1;
  }
  let count = 0;
  for (let k = cur.i; k < runs.length && (runs[k]?.[0] ?? to) < to; k += 1) {
    count += 1;
    if (count > 8) {
      return false;
    }
  }
  return true;
}

function hasPosVerbInTailBefore(s: TailPos, start: number): boolean {
  while (s.cIdx < s.conjEnds.length && (s.conjEnds[s.cIdx] ?? 0) <= start) {
    s.lastConjEnd = s.conjEnds[s.cIdx++] ?? 0;
  }
  while (s.pIdx < s.posSpans.length && (s.posSpans[s.pIdx]?.[1] ?? 0) <= start) {
    s.latestPosStart = s.posSpans[s.pIdx++]?.[0] ?? -1;
  }
  return s.latestPosStart >= s.lastConjEnd;
}

function createCleftChecker(seg: string, tail: TailPos, runs: ReadonlyArray<Span>) {
  const relHits = [...seg.matchAll(relOrPronSpanRe)].map((m) => ({
    start: m.index,
    end: m[1] === undefined ? m.index : m.index + m[0].length,
  }));
  const breaks = [...seg.matchAll(cleftBreakGlobalRe)].map((m) => m.index);
  const cache = Array.from<boolean | undefined>({ length: relHits.length });
  const rwCursor = { i: 0 };
  let rIdx = 0;
  let bIdx = 0;
  const relClauseNeg = (idx: number): boolean => {
    if (cache[idx] !== undefined) {
      return cache[idx];
    }
    const relEnd = relHits[idx]?.end ?? seg.length;
    while (bIdx < breaks.length && (breaks[bIdx] ?? 0) < relEnd) {
      bIdx += 1;
    }
    const relClause = seg.slice(relEnd, breaks[bIdx] ?? seg.length);
    const neg =
      !cleftDoubleNegRe.test(relClause) &&
      ((cleftOwnerRefRe.test(relClause) && negationCueRe.test(relClause)) ||
        cleftImpersonalNegRe.test(relClause));
    cache[idx] = neg;
    return neg;
  };
  return (start: number, end: number): boolean => {
    while (rIdx < relHits.length && (relHits[rIdx]?.start ?? 0) < end) {
      rIdx += 1;
    }
    const hit = relHits[rIdx];
    if (!hit || !countRunsAtMost(runs, rwCursor, end, hit.start)) {
      return false;
    }
    const leftOfRel = seg.slice(end, hit.start);
    const copulaHit = copulaRe.exec(leftOfRel);
    return (
      copulaHit !== null &&
      !positivePrefVerbRe.test(leftOfRel.slice(0, copulaHit.index)) &&
      !(hasPosVerbInTailBefore(tail, start) && andOrRe.test(leftOfRel)) &&
      !cleftBreakInLeftRe.test(leftOfRel.slice(copulaHit.index)) &&
      relClauseNeg(rIdx)
    );
  };
}

const spanHits = (seg: string, re: RegExp): Array<Span> =>
  [...seg.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);

function createSegmentNegChecker(seg: string): (start: number, end: number) => boolean {
  const firstNeg = negationCueRe.exec(seg);
  const firstNegIdx = firstNeg?.index ?? Number.POSITIVE_INFINITY;
  const firstNegEnd = firstNeg ? firstNeg.index + firstNeg[0].length : Number.POSITIVE_INFINITY;
  const checkLead = (s: number) =>
    s >= firstNegEnd || (s > firstNegIdx && negationCueRe.test(seg.slice(firstNegIdx, s)));
  const trailStarts = [...seg.matchAll(trailingCopulaNegGlobalRe)].map((m) => m.index);
  const canCleft =
    copulaRe.test(seg) &&
    relOrPronRe.test(seg) &&
    (firstNeg !== null || cleftImpersonalNegRe.test(seg));
  if (trailStarts.length === 0 && !canCleft) {
    return checkLead;
  }
  const runs = spanHits(seg, /\S+/gu);
  const tail: TailPos = {
    conjEnds: [...seg.matchAll(andOrGlobalRe)].map((m) => m.index + m[0].length),
    posSpans: spanHits(seg, positivePrefVerbGlobalRe),
    cIdx: 0,
    pIdx: 0,
    lastConjEnd: 0,
    latestPosStart: -1,
  };
  const checkCleft = canCleft ? createCleftChecker(seg, tail, runs) : undefined;
  const twCursor = { i: 0 };
  let tIdx = 0;
  return (start, end) => {
    if (checkLead(start) || checkCleft?.(start, end)) {
      return true;
    }
    while (tIdx < trailStarts.length && (trailStarts[tIdx] ?? 0) < end) {
      tIdx += 1;
    }
    const tStart = trailStarts[tIdx];
    if (tStart === undefined || !countRunsAtMost(runs, twCursor, end, tStart)) {
      return false;
    }
    const between = seg.slice(end, tStart);
    return (
      !subordinatorRe.test(between) &&
      !(hasPosVerbInTailBefore(tail, start) && andOrRe.test(between))
    );
  };
}

const negationCueGlobalRe = new RegExp(negationCueRe.source, 'giu');

const reversalNonTopicWords = wordSet(
  'am now today anymore longer recently currently instead rather actually really totally completely definitely honestly simply genuinely absolutely utterly just only still ever either neither both all any some none every what which who whom whose where when why too much many more less very quite well here there one ones thing things something anything nothing days nowadays lately presently forward prefer preferred preferring want wanted wanting like liked love loved enjoy enjoyed interest interested care cared consider considered join joined apply applied pick picked choose chose target targeted seek sought need needed fit match suit appeal work worked do did does done going used seem seems feel feels',
);

const reversalAdverbRe = /^(?!early$|family$|daily$|weekly$|monthly$|yearly$)[a-z]{3,}ly$/u;
const yearTokenRe = /^(?:19|20)\d{2}$/u;

const isPolarityTopicToken = (t: string): boolean =>
  !chatStopwords.has(t) &&
  !negationWordRe.test(t) &&
  !reversalNonTopicWords.has(t) &&
  !reversalAdverbRe.test(t) &&
  !yearTokenRe.test(t);

function clauseTopicStemsOf(seg: string): ReadonlyArray<string> {
  const stripped = seg.replace(negationCueGlobalRe, ' ');
  const stems: Array<string> = [];
  for (const match of stripped.toLowerCase().matchAll(/[\p{L}\p{N}]{2,}/gu)) {
    const token = match[0];
    if (!isPolarityTopicToken(token)) {
      continue;
    }
    stems.push(stemChatWord(token));
  }
  return stems;
}

const nonReversalNegRe = /\bnot\s+(?:just|only|merely|simply)\b/iu;
const pluralAnaphorRe = /\b(?:them|those|these)\b/iu;

const anaphoricNegObjectRe =
  /\b(?:(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?on|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?clear\s+of|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?away\s+from|don['’]t\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join|apply)|do\s+not\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join|apply)|no\s+longer\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join)|against|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|(?:uninterested|disinterested|not\s+(?:[a-z'’-]+\s+)?interested)\s+in)\s+(?:them|those|these|that|it)(?!\s+to\b)|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?out|pass(?:es|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?(?:up|over)|turn(?:s|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?down|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?off)\b/iu;

const negatedNegVerbRe =
  /\b(?:not|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|never|hardly|rarely|seldom)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:on|up|over)|turn(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?down|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?off|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?clear\s+of|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?away\s+from)\b/iu;

const reversalSignalRe =
  /\b(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d)?|dislike(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|uninterested|disinterested|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?away\s+from|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:on|up|over)|turn(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?down|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?off|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?clear\s+of|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|anymore|no\s+longer|prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|interest(?:s|ed|ing)?|care(?:s|d)?|consider(?:s|ed|ing)?|join(?:s|ed|ing)?|appl(?:y|ies|ied|ying)|pick(?:s|ed|ing)?|choos(?:e|es|ing)|chose|target(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|fit(?:s|ted|ting)?|match(?:es|ed|ing)?|suit(?:s|ed|ing)?|appeal(?:s|ed|ing)?|for\s+(?:me|us)|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|do|did|does)\b/iu;

const intransitiveNotInterestedRe =
  /\b(?:(?:not|no\s+longer|never)\s+(?:[a-z'’-]+\s+)?(?:interested|keen)|uninterested|disinterested|(?:no|zero)\s+(?:[a-z'’-]+\s+)?interest)\b(?!\s+in\s+(?!(?:it|them|that|those|these)\b))/iu;

const frameChecksOf = (seg: string): FrameClauseChecks => {
  const trimmed = seg.trim();
  return {
    hasPositivePref: positivePrefVerbRe.test(stripOwnerExperiencer(trimmed)),
    hasFiniteVerb: finiteClauseVerbRe.test(trimmed),
    hasNegation: negationCueRe.test(trimmed),
    hasCancelledNeg: negatedNegVerbRe.test(trimmed) || cleftDoubleNegRe.test(trimmed),
  };
};

const isAnaphoricReversal = (seg: string): boolean =>
  negationCueRe.test(seg) &&
  !negatedNegVerbRe.test(seg) &&
  !cleftDoubleNegRe.test(seg) &&
  !nonReversalNegRe.test(seg) &&
  (anaphoricNegObjectRe.test(seg) ||
    intransitiveNotInterestedRe.test(seg) ||
    (!/\d/u.test(seg.replaceAll(/\b(?:19|20)\d{2}\b/gu, '')) &&
      reversalSignalRe.test(seg) &&
      clauseTopicStemsOf(seg).length === 0));

function recordClauseTokens(
  seg: string,
  positive: Set<string>,
  negated: Set<string>,
): Array<string> {
  const clausePos: Array<string> = [];
  const norm = normalizeChatRelativePeriods(seg);
  let isNegated: ((start: number, end: number) => boolean) | undefined;
  for (const match of norm.matchAll(/[\p{L}\p{N}]{2,}/gu)) {
    const token = match[0];
    if (chatStopwords.has(token) || negationWordRe.test(token)) {
      continue;
    }
    const stemmed = stemChatWord(token);
    isNegated ??= createSegmentNegChecker(norm);
    if (isNegated(match.index, match.index + token.length)) {
      negated.add(stemmed);
      positive.delete(stemmed);
    } else {
      positive.add(stemmed);
      negated.delete(stemmed);
      if (isPolarityTopicToken(token)) {
        clausePos.push(stemmed);
      }
    }
  }
  return clausePos;
}

/** Tracks final positive vs negated stem polarity across chronologically ordered owner turns. */
export function polarityStemsOf(texts: ReadonlyArray<string>): {
  readonly positive: ReadonlySet<string>;
  readonly negated: ReadonlySet<string>;
} {
  const positive = new Set<string>();
  const negated = new Set<string>();
  let lastPositiveStems: Array<string> = [];
  let lastPositivePlural = false;
  let lastPluralPositiveStems: Array<string> = [];
  for (const text of texts) {
    for (const seg of splitClauses(text.toLowerCase())) {
      if (isAnaphoricReversal(seg)) {
        const usePlural =
          pluralAnaphorRe.test(seg) && !lastPositivePlural && lastPluralPositiveStems.length > 0;
        const target = usePlural ? lastPluralPositiveStems : lastPositiveStems;
        for (const stemmed of target) {
          negated.add(stemmed);
          positive.delete(stemmed);
        }
        lastPositiveStems = [];
        lastPositivePlural = false;
        lastPluralPositiveStems =
          usePlural || isPluralTargetClause(seg) ? [] : lastPluralPositiveStems;
        continue;
      }
      const clausePos = recordClauseTokens(seg, positive, negated);
      const frameOnly = isFrameClause(seg, frameChecksOf(seg));
      if (clausePos.length > 0 && !frameOnly) {
        lastPositiveStems = clausePos;
        lastPositivePlural = isPluralTargetClause(seg);
        lastPluralPositiveStems = lastPositivePlural ? clausePos : lastPluralPositiveStems;
      } else if (clauseTopicStemsOf(seg).length > 0 && !frameOnly) {
        lastPositiveStems = [];
        lastPositivePlural = false;
        lastPluralPositiveStems = isPluralTargetClause(seg) ? [] : lastPluralPositiveStems;
      }
    }
  }
  return { positive, negated };
}

type MatchTrackState = {
  active: boolean;
  lastClausePositive: boolean;
  lastClausePlural: boolean;
  lastPluralActive: boolean;
};

function stepMatchSegment(seg: string, pattern: RegExp, state: MatchTrackState): void {
  const hits = [...seg.matchAll(new RegExp(pattern.source, 'giu'))];
  if (hits.length > 0) {
    const isNegated = createSegmentNegChecker(seg);
    for (const match of hits) {
      state.active = !isNegated(match.index, match.index + match[0].length);
    }
    state.lastClausePositive = state.active;
    state.lastClausePlural = state.active && isPluralTargetClause(seg);
    if (state.lastClausePlural) {
      state.lastPluralActive = true;
    } else if (!state.active && isPluralTargetClause(seg)) {
      state.lastPluralActive = false;
    }
    return;
  }
  const hasPluralTarget = state.lastPluralActive && pluralAnaphorRe.test(seg);
  if ((state.lastClausePositive || hasPluralTarget) && isAnaphoricReversal(seg)) {
    state.active = false;
    if (!state.lastClausePlural && hasPluralTarget) {
      state.lastPluralActive = false;
      return;
    }
    state.lastClausePositive = false;
    if (state.lastClausePlural) {
      state.lastPluralActive = false;
    }
    state.lastClausePlural = false;
    return;
  }
  if (clauseTopicStemsOf(seg).length > 0 && !isFrameClause(seg, frameChecksOf(seg))) {
    state.lastClausePositive = false;
    state.lastClausePlural = false;
    if (isPluralTargetClause(seg)) {
      state.lastPluralActive = false;
    }
  }
}

/** Returns whether `pattern` ends in a non-negated state across chronologically ordered turns. */
export function hasActivePositiveMatch(
  texts: ReadonlyArray<string>,
  pattern: RegExp,
  alsoPositive?: (text: string) => boolean,
): boolean {
  const state: MatchTrackState = {
    active: false,
    lastClausePositive: false,
    lastClausePlural: false,
    lastPluralActive: false,
  };
  for (const text of texts) {
    for (const seg of splitClauses(text)) {
      stepMatchSegment(seg, pattern, state);
    }
    if (alsoPositive?.(text)) {
      state.active = true;
      state.lastClausePositive = true;
      state.lastClausePlural = isPluralTargetClause(text);
      if (state.lastClausePlural) {
        state.lastPluralActive = true;
      }
    }
  }
  return state.active;
}
