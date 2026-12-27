import * as StudioMetricLex from '@repo/chat/service/studio-metric-lex';
import * as StudioPolarityCleft from '@repo/chat/service/studio-polarity-cleft';
import * as StudioPolarityFrame from '@repo/chat/service/studio-polarity-frame';
import type { FrameClauseChecks } from '@repo/chat/service/studio-polarity-frame';
import * as PrepGroundingDirLex from '@repo/jobs/contract/prep-grounding-dir-lex';
import * as PrepGroundingHeads from '@repo/jobs/contract/prep-grounding-heads';
import * as PrepGroundingParen from '@repo/jobs/contract/prep-grounding-paren';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import type { NegMatcherSpec } from '@repo/jobs/contract/prep-grounding-polarity';

/**
 * Clause-level polarity analysis and coordinated-list splitting for guided
 * studio interview grounding across turns and preference reversals.
 */

const wordSet = (words: string) => new Set(words.split(' '));
export const chatStopwords = wordSet(
  'a across actually although an and are as at basically be been both but by can compared contrast could did do does during for frankly from had has have he her his honestly how however in into is it its like looking may me might my of ok okay on onto or our per prefer relative she should sure that the their them these they this those though through throughout to versus via vs want was we were well whereas while whilst will with within would yes you your',
);

const chatStemRules: ReadonlyArray<readonly [number, string, string]> =
  '6:ing: 5:ed: 5:ies:y 5:es: 4:s:'
    .split(' ')
    .map((e) => [Number(e.split(':')[0]), e.split(':')[1] ?? '', e.split(':')[2] ?? ''] as const);

export function stemChatWord(word: string): string {
  const lower = word.toLowerCase();
  const hit = chatStemRules.find(([min, suf]) => lower.length >= min && lower.endsWith(suf));
  const base = hit ? `${lower.slice(0, -hit[1].length)}${hit[2]}` : lower;
  return base.length >= 5 && base.endsWith('e') ? base.slice(0, -1) : base;
}

const hyphenRe = /[-\u2010\u2011\u2013]/u;
const stemChatCompound = (
  token: string,
): { readonly main: string; readonly parts: ReadonlyArray<string> } => {
  if (!hyphenRe.test(token)) {
    return { main: stemChatWord(token), parts: [] };
  }
  const all = token.split(hyphenRe);
  const main = all.map(stemChatWord).join('-');
  if (PrepGroundingHeads.prepCompoundStemRe.test(main)) {
    return { main, parts: [] };
  }
  return {
    main,
    parts: all.filter((p) => p.length >= 2 && !chatStopwords.has(p)).map(stemChatWord),
  };
};

const collectMatchHeadStems = (seg: string, text: string, end: number): string[] =>
  [
    ...(text.match(/[\p{L}\p{N}]{2,}/gu) ?? []),
    /^\s+([\p{L}\p{N}]+)/u.exec(seg.slice(end))?.[1] ?? '',
  ]
    .filter((w) => PrepGroundingHeads.genericEntityHeadRe.test(w))
    .map(stemChatWord);

const negationCueRe = new RegExp(
  String.raw`\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|not${PrepGroundingHeads.prepCmpNegGuard}|never${PrepGroundingHeads.prepCmpNegGuard}|neither|nor|without|zero|none|yet\s+to|${PrepGroundingParen.directRejectVerbExpr}|${PrepGroundingParen.cessativePrefVerbExpr}|uninterested|disinterested|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|hardly|barely|scarcely|rarely|seldom|except(?:ing)?|done\s+with|finished\s+with|through\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|${PrepGroundingParen.phrasalRejectAnyExpr}|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${PrepGroundingHeads.prepExceedNegGuard}|(?:isn|aren|wasn|weren)['’]t${PrepGroundingHeads.prepCmpNegGuard})\b|\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|zero|little|none)\b[^,]{1,48}\b(?:in|for|to|on|at|of|toward|towards|about|regarding|with)\b`,
  'iu',
);
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');
const negationCueGlobalRe = new RegExp(negationCueRe.source, 'giu');
const positivePrefVerbGlobalRe = new RegExp(PrepGroundingParen.prepPositivePrefRe.source, 'giu');

const negatedNegVerbRe = new RegExp(
  String.raw`\b(?:(?:haven['’]t|hasn['’]t|hadn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|couldn['’]t|shouldn['’]t|(?:have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|should)\s+not|(?:i|we|you|they|he|she)['’](?:m|re|s|ve|d)\s+(?:not|never)|not|never|hardly|rarely|seldom)\s+${PrepGroundingParen.optGap2}(?:${PrepGroundingParen.directRejectVerbExpr}|${PrepGroundingParen.cessativePrefVerbExpr}|${PrepGroundingParen.phrasalRejectAnyExpr}|${PrepGroundingParen.phrasalRejectPostObjExpr}))\b|\bnot\s+(?:just|only|merely|simply|solely)\b`,
  'iu',
);
const negatedNegVerbGlobalRe = new RegExp(negatedNegVerbRe.source, 'giu');
const maskCancelledNeg = (seg: string): string =>
  negatedNegVerbRe.test(seg)
    ? seg.replaceAll(negatedNegVerbGlobalRe, (m) => ' '.repeat(m.length))
    : seg;

const chatNegSpec: NegMatcherSpec = {
  negRe: negationCueRe,
  trailRe: PrepGroundingPolarity.trailingCopulaNegRe,
  subordRe: PrepGroundingPolarity.subordinatorRe,
  maxWords: 8,
  posVerbGlobalRe: positivePrefVerbGlobalRe,
  needsExtraCheck: (scan, firstNeg) =>
    StudioPolarityCleft.copulaRe.test(scan) &&
    StudioPolarityCleft.relOrPronRe.test(scan) &&
    (firstNeg !== null || StudioPolarityCleft.cleftImpersonalNegRe.test(scan)),
  buildExtraCheck: (scan, tail, runs) =>
    StudioPolarityCleft.createCleftChecker(scan, tail, runs, negationCueRe, negationCueGlobalRe),
};

const createSegmentNegChecker = (seg: string): ((start: number, end: number) => boolean) =>
  PrepGroundingPolarity.createClauseNegMatcher(maskCancelledNeg(seg), chatNegSpec);

const reversalNonTopicWords = wordSet(
  'am now today yet anymore longer recently currently instead rather actually really totally completely entirely definitely honestly simply genuinely absolutely utterly just only still ever either neither both all any some none every such each other another few several single what which who whom whose where when why too much many more less very quite well here there one ones thing things something anything nothing days nowadays lately presently forward ll re ve done finished through tired sick fed burned burnt steer clear opt stay walk step back move moved moving swear swore sworn give gave given turn turned turning pass passed passing cross crossed crossing strike struck scratch scratched cast set put leave left rule ruled ruling filter filtered screen screened weed weeded count counted phase phased close closed write wrote writing written stop stopped quit ceased against averse reluctant hesitant unwilling uninterested disinterested lack lacks lacked lacking except excepting hardly barely scarcely rarely seldom without zero little nope out off down over away aside past prefer preferred preferring targeting seeking needing considering joining applying picking choosing pursuing pursue pursued want wanted wanting like liked liking love loved loving enjoy enjoyed enjoying interest interested care cared caring consider considered join joined apply applied pick picked choose chose target targeted seek sought need needed fit fitted fitting match matched matching suit suited suiting appeal appealed appealing work worked working do did does going used seem seems feel feels',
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
  const stems: string[] = [];
  for (const match of seg.toLowerCase().matchAll(/[\p{L}\p{N}]{2,}/gu)) {
    const token = match[0];
    if (!isPolarityTopicToken(token)) {
      continue;
    }
    stems.push(stemChatWord(token));
  }
  return stems;
}

const reversalSignalRe = new RegExp(
  String.raw`\b(?:${PrepGroundingParen.directRejectVerbExpr}|uninterested|disinterested|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|done\s+with|finished\s+with|through\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|${PrepGroundingParen.phrasalRejectAnyExpr}|anymore|no\s+longer|anything\s+to\s+do\s+with|prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|interest(?:s|ed|ing)?|care(?:s|d)?|consider(?:s|ed|ing)?|join(?:s|ed|ing)?|appl(?:y|ies|ied|ying)|pick(?:s|ed|ing)?|choos(?:e|es|ing)|chose|target(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|pursue(?:s|d|ing)?|fit(?:s|ted|ting)?|match(?:es|ed|ing)?|suit(?:s|ed|ing)?|appeal(?:s|ed|ing)?|for\s+(?:me|us)|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|couldn['’]t|shouldn['’]t|haven['’]t|hasn['’]t|hadn['’]t|do|did|does)\b`,
  'iu',
);

const frameChecksOf = (seg: string): FrameClauseChecks => {
  const t = seg.trim();
  return {
    hasPositivePref: PrepGroundingParen.prepPositivePrefRe.test(
      StudioPolarityFrame.stripOwnerExperiencer(t),
    ),
    hasFiniteVerb: StudioPolarityFrame.finiteClauseVerbRe.test(t),
    hasNegation: negationCueRe.test(t),
    hasCancelledNeg: negatedNegVerbRe.test(t) || StudioPolarityCleft.cleftDoubleNegRe.test(t),
  };
};
const hasUnnegatedCue = (seg: string) =>
  negationCueRe.test(maskCancelledNeg(seg)) &&
  !StudioPolarityCleft.cleftDoubleNegRe.test(seg) &&
  !PrepGroundingParen.prepNotJustOnlyRe.test(seg);
const isAnaphoricReversal = (seg: string) =>
  hasUnnegatedCue(seg) &&
  (PrepGroundingParen.prepAnaphoricNegRe.test(seg) ||
    PrepGroundingParen.prepIntransitiveNegRe.test(seg) ||
    (!/\d/u.test(seg.replaceAll(/\b(?:19|20)\d{2}\b/gu, '')) &&
      reversalSignalRe.test(seg) &&
      clauseTopicStemsOf(seg).length === 0));
const isNegToken = (tok: string): boolean => negationWordRe.test(tok);

/** Tracks final positive vs negated stem polarity across chronologically ordered owner turns. */
export function polarityStemsOf(
  texts: ReadonlyArray<string>,
  expandCompounds = true,
): {
  readonly positive: ReadonlySet<string>;
  readonly negated: ReadonlySet<string>;
} {
  const positive = new Set<string>();
  const negated = new Set<string>();
  const optsBase = {
    isStop: (tok: string) => chatStopwords.has(tok),
    isNegToken,
    isTopic: isPolarityTopicToken,
    stemToken: stemChatCompound,
  };
  let lastPositiveStems: string[] = [];
  let lastPositivePlural = false;
  let lastPluralPositiveStems: string[] = [];
  for (const text of texts) {
    for (const seg of StudioPolarityFrame.splitClauses(
      PrepGroundingHeads.normalizePrepCompounds(
        PrepGroundingDirLex.normalizeClauseEnDashes(text).toLowerCase(),
      ),
    )) {
      if (isAnaphoricReversal(seg)) {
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
          usePlural || StudioPolarityFrame.isPluralTargetClause(seg) ? [] : lastPluralPositiveStems;
        continue;
      }
      const norm = StudioMetricLex.normalizeChatRelativePeriods(seg);
      let checker: ((start: number, end: number) => boolean) | undefined;
      const { clausePos } = PrepGroundingPolarity.recordPolarityTokens(
        norm,
        positive,
        negated,
        expandCompounds,
        {
          ...optsBase,
          isNegated: (s, e) => (checker ??= createSegmentNegChecker(norm))(s, e),
        },
      );
      const frameOnly = StudioPolarityFrame.isFrameClause(seg, frameChecksOf(seg));
      if (clausePos.length > 0 && !frameOnly) {
        lastPositiveStems = clausePos;
        lastPositivePlural = StudioPolarityFrame.isPluralTargetClause(seg);
        lastPluralPositiveStems = lastPositivePlural ? clausePos : lastPluralPositiveStems;
      } else if (clauseTopicStemsOf(seg).length > 0 && !frameOnly) {
        lastPositiveStems = [];
        lastPositivePlural = false;
        lastPluralPositiveStems = StudioPolarityFrame.isPluralTargetClause(seg)
          ? []
          : lastPluralPositiveStems;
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
  activeHeadStems: Set<string>;
};

function hasNegatedUnqualifiedHead(seg: string, activeHeads: ReadonlySet<string>): boolean {
  if (activeHeads.size === 0 || !hasUnnegatedCue(seg)) {
    return false;
  }
  const norm = StudioMetricLex.normalizeChatRelativePeriods(seg.toLowerCase());
  const isNegated = createSegmentNegChecker(norm);
  for (const match of norm.matchAll(/[\p{L}\p{N}]{2,}/gu)) {
    const token = match[0];
    const end = match.index + token.length;
    if (
      PrepGroundingHeads.genericEntityHeadRe.test(token) &&
      activeHeads.has(stemChatWord(token)) &&
      isNegated(match.index, end) &&
      !PrepGroundingHeads.isPrepQualifiedGenericHead(
        norm,
        match.index,
        end,
        isPolarityTopicToken,
        isNegToken,
      )
    ) {
      return true;
    }
  }
  return false;
}

const clearMatchState = (state: MatchTrackState, clearPlural: boolean): void => {
  state.active = false;
  state.activeHeadStems.clear();
  state.lastClausePositive = false;
  state.lastClausePlural = false;
  if (clearPlural) {
    state.lastPluralActive = false;
  }
};

const applyMatchHits = (seg: string, pattern: RegExp, state: MatchTrackState): boolean => {
  const rawHits = [...seg.matchAll(new RegExp(pattern.source, 'giu'))];
  if (rawHits.length === 0) {
    return false;
  }
  const isNegated = createSegmentNegChecker(seg);
  const hits: { readonly match: RegExpExecArray; readonly end: number; readonly neg: boolean }[] =
    [];
  for (const match of rawHits) {
    const end = match.index + match[0].length;
    const neg = isNegated(match.index, end);
    if (neg && PrepGroundingPolarity.isPrepUnnegatedActionPartObj(seg, match.index)) {
      continue;
    }
    hits.push({ match, end, neg });
  }
  if (hits.length === 0) {
    return false;
  }
  for (const { match, end, neg } of hits) {
    state.active = !neg;
    state.activeHeadStems = state.active
      ? new Set(collectMatchHeadStems(seg, match[0], end))
      : new Set();
  }
  state.lastClausePositive = state.active;
  state.lastClausePlural = state.active && StudioPolarityFrame.isPluralTargetClause(seg);
  if (state.lastClausePlural || (!state.active && StudioPolarityFrame.isPluralTargetClause(seg))) {
    state.lastPluralActive = state.lastClausePlural;
  }
  return true;
};

function stepMatchSegment(seg: string, pattern: RegExp, state: MatchTrackState): void {
  if (applyMatchHits(seg, pattern, state)) {
    return;
  }
  const hasPluralTarget = state.lastPluralActive && PrepGroundingParen.isPrepPluralAnaphor(seg);
  if ((state.lastClausePositive || hasPluralTarget) && isAnaphoricReversal(seg)) {
    if (!state.lastClausePlural && hasPluralTarget) {
      state.active = false;
      state.activeHeadStems.clear();
      state.lastPluralActive = false;
      return;
    }
    clearMatchState(state, state.lastClausePlural);
    return;
  }
  if (state.active && hasNegatedUnqualifiedHead(seg, state.activeHeadStems)) {
    clearMatchState(state, true);
    return;
  }
  if (
    clauseTopicStemsOf(seg).length > 0 &&
    !StudioPolarityFrame.isFrameClause(seg, frameChecksOf(seg))
  ) {
    state.lastClausePositive = false;
    state.lastClausePlural = false;
    if (StudioPolarityFrame.isPluralTargetClause(seg)) {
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
    activeHeadStems: new Set(),
  };
  for (const text of texts) {
    for (const seg of StudioPolarityFrame.splitClauses(text)) {
      stepMatchSegment(seg, pattern, state);
    }
    if (alsoPositive?.(text)) {
      state.active = true;
      state.lastClausePositive = true;
      state.lastClausePlural = StudioPolarityFrame.isPluralTargetClause(text);
      if (state.lastClausePlural) {
        state.lastPluralActive = true;
      }
    }
  }
  return state.active;
}
