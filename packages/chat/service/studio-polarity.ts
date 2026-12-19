import { normalizeChatRelativePeriods } from '@repo/chat/service/studio-metric-lex';
import {
  cleftDoubleNegRe,
  cleftImpersonalNegRe,
  copulaRe,
  countRunsAtMost,
  createCleftChecker,
  hasPosVerbInTailBefore,
  relOrPronRe,
  spanHits,
} from '@repo/chat/service/studio-polarity-cleft';
import type { TailPos } from '@repo/chat/service/studio-polarity-cleft';
import {
  finiteClauseVerbRe,
  isFrameClause,
  isPluralTargetClause,
  splitClauses,
  stripOwnerExperiencer,
} from '@repo/chat/service/studio-polarity-frame';
import type { FrameClauseChecks } from '@repo/chat/service/studio-polarity-frame';
import {
  chatCmpNegGuard,
  chatExceedNegGuard,
  genericEntityHeadRe,
  isQualifiedGenericHead,
  normalizeChatPrepCompounds,
} from '@repo/chat/service/studio-polarity-heads';
import {
  collectMatchHeadStems,
  recordChatPolarityMatches,
} from '@repo/chat/service/studio-polarity-tokens';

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

const chatAnaphorExpr = '(?:them|those|these|that|it)(?!\\s+to\\b)';
const chatOptGap2 = "(?:[a-z'’-]+\\s+){0,2}";
const chatGap8 = (stop: string) =>
  `(?:(?!(?:${stop}|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|shall|should|must|but|however|yet|while|though|although)(?=\\s))[\\p{L}\\p{N}/&+#'’\\u2010\\u2011-]+\\s+){0,8}?`;
const chatDirectRejectExpr =
  'avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|dislike(?:s|d|ing)?|hate(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|exclud(?:e|es|ed|ing)|deprioriti[sz](?:e|es|ed|ing)|ditch(?:es|ed|ing)?|abandon(?:s|ed|ing)?|forgo(?:es|ing)?|forwent|forgone|spurn(?:s|ed|ing)?|nix(?:es|ed|ing)?|veto(?:es|ed|ing)?';
const chatPhrasalPreExpr = `(?:pass(?:es|ed|ing)?\\s+${chatOptGap2}on|opt(?:s|ed|ing)?\\s+${chatOptGap2}out\\s+of|steer(?:s|ed|ing)?\\s+${chatOptGap2}clear\\s+of|(?:stay|walk|step|back)(?:s|ed|ing)?\\s+${chatOptGap2}away\\s+from|mov(?:e|es|ed|ing)\\s+(?:${chatOptGap2}away\\s+from|on\\s+from|past)|(?:giv(?:e|es|en|ing)|gave)\\s+up\\s+on|sw(?:ear(?:s|ing)?|ore|orn)\\s+off|burn(?:ed|t)\\s+out\\s+(?:on|from|by)|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\\s+out)`;
const chatPhrasalPostExpr = `(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing))\\s+${chatAnaphorExpr}\\s+(?:[a-z'’-]+\\s+)?out|pass(?:es|ed|ing)?\\s+${chatAnaphorExpr}\\s+(?:[a-z'’-]+\\s+)?(?:up|over)|turn(?:s|ed|ing)?\\s+${chatAnaphorExpr}\\s+(?:[a-z'’-]+\\s+)?down|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\\s+${chatAnaphorExpr}\\s+(?:[a-z'’-]+\\s+)?off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\\s+${chatAnaphorExpr}\\s+(?:[a-z'’-]+\\s+)?aside|(?:leav(?:e|es|ing)|left)\\s+${chatAnaphorExpr}\\s+(?:[a-z'’-]+\\s+)?out`;
const chatPhrasalAnyExpr = `(?:pass(?:es|ed|ing)?\\s+${chatGap8('on|up|over')}(?:on|up|over)|turn(?:s|ed|ing)?\\s+${chatGap8('down')}down|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\\s+${chatGap8('out')}out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\\s+${chatGap8('off')}off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\\s+${chatGap8('aside')}aside|(?:leav(?:e|es|ing)|left)\\s+${chatGap8('out')}out|steer(?:s|ed|ing)?\\s+${chatGap8('clear')}clear\\s+of|opt(?:s|ed|ing)?\\s+${chatGap8('out')}out\\s+of|(?:stay|walk|step|back)(?:s|ed|ing)?\\s+${chatGap8('away')}away\\s+from|mov(?:e|es|ed|ing)\\s+(?:${chatGap8('away')}away\\s+from|on\\s+from|past)|(?:giv(?:e|es|en|ing)|gave)\\s+up\\s+on|sw(?:ear(?:s|ing)?|ore|orn)\\s+off)`;

const chatCessativeVerbExpr =
  '(?:stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\\s+up)\\s+(?:targeting|seeking|considering|joining|applying\\s+to|picking|choosing|pursuing|wanting|preferring|liking|exploring|entertaining)';

const negationCueRe = new RegExp(
  String.raw`\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|not${chatCmpNegGuard}|never${chatCmpNegGuard}|neither|nor|without|zero|none|yet\s+to|${chatDirectRejectExpr}|${chatCessativeVerbExpr}|uninterested|disinterested|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|hardly|barely|scarcely|rarely|seldom|except(?:ing)?|done\s+with|finished\s+with|through\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|${chatPhrasalAnyExpr}|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${chatExceedNegGuard}|(?:isn|aren|wasn|weren)['’]t${chatCmpNegGuard})\b|\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|zero|little|none)\b[^,]{1,48}\b(?:in|for|to|on|at|of|toward|towards|about|regarding|with)\b`,
  'iu',
);
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');
const negationCueGlobalRe = new RegExp(negationCueRe.source, 'giu');
const trailingCopulaNegRe = new RegExp(
  String.raw`\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|shall|should|must|does|do|did)\s+(?:(?!(?:and|or|but|that|which|who|when|where|because|since|if|unless|while)\b)[a-z0-9/'’-]+\s+){0,5}(?:not${chatCmpNegGuard}|never${chatCmpNegGuard}|rarely|hardly|no\s+longer(?!\s+than\b)|yet\s+to)|(?:isn|aren|wasn|weren)['’]t${chatCmpNegGuard}|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${chatExceedNegGuard})\b`,
  'iu',
);
const subordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;
const positivePrefVerbRe =
  /\b(?:prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|prioriti[sz](?:e|es|ed|ing)|focus(?:es|ed|ing)?|valu(?:e|es|ed|ing)|target(?:s|ed|ing)?)\b/iu;
const trailingCopulaNegGlobalRe = new RegExp(trailingCopulaNegRe.source, 'giu');
const positivePrefVerbGlobalRe = new RegExp(positivePrefVerbRe.source, 'giu');
const andOrGlobalRe = /\b(?:and|or)\b/giu;
const andOrRe = /\b(?:and|or)\b/iu;

const negatedNegVerbRe = new RegExp(
  String.raw`\b(?:(?:haven['’]t|hasn['’]t|hadn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|couldn['’]t|shouldn['’]t|(?:have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|should)\s+not|(?:i|we|you|they|he|she)['’](?:m|re|s|ve|d)\s+(?:not|never)|not|never|hardly|rarely|seldom)\s+${chatOptGap2}(?:${chatDirectRejectExpr}|${chatCessativeVerbExpr}|${chatPhrasalAnyExpr}|${chatPhrasalPostExpr}))\b|\bnot\s+(?:just|only|merely|simply|solely)\b`,
  'iu',
);
const negatedNegVerbGlobalRe = new RegExp(negatedNegVerbRe.source, 'giu');
const maskCancelledNeg = (seg: string): string =>
  negatedNegVerbRe.test(seg)
    ? seg.replaceAll(negatedNegVerbGlobalRe, (m) => ' '.repeat(m.length))
    : seg;

function createSegmentNegChecker(seg: string): (start: number, end: number) => boolean {
  const scan = maskCancelledNeg(seg);
  const firstNeg = negationCueRe.exec(scan);
  const firstNegWordEnd = firstNeg
    ? firstNeg.index + (firstNeg[0].match(/^\S+/u)?.[0].length ?? 0)
    : Number.POSITIVE_INFINITY;
  const trailStarts = [...scan.matchAll(trailingCopulaNegGlobalRe)].map((m) => m.index);
  const checkLead = (s: number) => s >= firstNegWordEnd;
  const canCleft =
    copulaRe.test(scan) &&
    relOrPronRe.test(scan) &&
    (firstNeg !== null || cleftImpersonalNegRe.test(scan));
  if (trailStarts.length === 0 && !canCleft) {
    return checkLead;
  }
  const runs = spanHits(scan, /\S+/gu);
  const tail: TailPos = {
    conjEnds: [...scan.matchAll(andOrGlobalRe)].map((m) => m.index + m[0].length),
    posSpans: spanHits(scan, positivePrefVerbGlobalRe),
    cIdx: 0,
    pIdx: 0,
    lastConjEnd: 0,
    latestPosStart: -1,
  };
  const checkCleft = canCleft
    ? createCleftChecker(scan, tail, runs, negationCueRe, negationCueGlobalRe)
    : undefined;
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
    const between = scan.slice(end, tStart);
    return (
      !subordinatorRe.test(between) &&
      !(hasPosVerbInTailBefore(tail, start) && andOrRe.test(between))
    );
  };
}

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
  const stems: Array<string> = [];
  for (const match of seg.toLowerCase().matchAll(/[\p{L}\p{N}]{2,}/gu)) {
    const token = match[0];
    if (!isPolarityTopicToken(token)) {
      continue;
    }
    stems.push(stemChatWord(token));
  }
  return stems;
}

const nonReversalNegRe = /\bnot\s+(?:just|only|merely|simply|solely)\b/iu;
const pluralAnaphorRe = /\b(?:them|those|these)\b/iu;
const chatNegAuxLeadExpr =
  "(?:don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|couldn['’]t|shouldn['’]t|haven['’]t|hasn['’]t|hadn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|(?:(?:do|does|did|am|is|are|was|were|have|has|had|will|would|can|could|should|may|might)\\s+|(?:i|we|you|they|he|she)['’](?:m|re|s|ve|d)\\s+)?(?:not|rather\\s+not|never|no\\s+longer|hardly|barely|rarely|seldom))";
const chatNegPrefBridgeExpr =
  "(?:[a-z'’-]+\\s+)?(?:(?:be|been|being|(?:want|plan|intend|try|hope|care|like|love|prefer|choose|seek|need|look|expect|go)(?:s|ed|ing)?\\s+to)\\s+)?";
const chatNegPrefVerbExpr =
  '(?:want(?:s|ed|ing)?|prefer(?:s|red|ring)?|like(?:s|d|ing)?|love(?:s|d|ing)?|enjoy(?:s|ed|ing)?|target(?:s|ed|ing)?|seek(?:s|ing)?|sought|consider(?:s|ed|ing)?|join(?:s|ed|ing)?|appl(?:y|ies|ied|ying)(?:\\s+to)?|pick(?:s|ed|ing)?|choos(?:e|es|ing)|chose|chosen|pursu(?:e|es|ed|ing)|prioriti[sz](?:e|es|ed|ing)|entertain(?:s|ed|ing)?|explor(?:e|es|ed|ing)|look(?:s|ed|ing)?\\s+(?:at|for|into)|stand)';
const chatStativeNegExpr =
  "(?:against|averse\\s+to|opposed\\s+to|done\\s+with|finished\\s+with|through\\s+with|tired\\s+of|sick\\s+of|fed\\s+up\\s+with|(?:uninterested|disinterested)\\s+in|(?:not|no\\s+longer|never)\\s+(?:[a-z'’-]+\\s+)?(?:interested\\s+in|keen\\s+on|open\\s+to|into|looking\\s+(?:at|for|into)))";

const anaphoricNegObjectRe = new RegExp(
  String.raw`\b(?:(?:${chatDirectRejectExpr}|${chatPhrasalPreExpr}|${chatNegAuxLeadExpr}\s+${chatNegPrefBridgeExpr}${chatNegPrefVerbExpr}|${chatCessativeVerbExpr}|${chatStativeNegExpr})\s+${chatAnaphorExpr}|${chatPhrasalPostExpr})\b`,
  'iu',
);

const reversalSignalRe = new RegExp(
  String.raw`\b(?:${chatDirectRejectExpr}|uninterested|disinterested|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|done\s+with|finished\s+with|through\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|${chatPhrasalAnyExpr}|anymore|no\s+longer|anything\s+to\s+do\s+with|prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|interest(?:s|ed|ing)?|care(?:s|d)?|consider(?:s|ed|ing)?|join(?:s|ed|ing)?|appl(?:y|ies|ied|ying)|pick(?:s|ed|ing)?|choos(?:e|es|ing)|chose|target(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|pursue(?:s|d|ing)?|fit(?:s|ted|ting)?|match(?:es|ed|ing)?|suit(?:s|ed|ing)?|appeal(?:s|ed|ing)?|for\s+(?:me|us)|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|couldn['’]t|shouldn['’]t|haven['’]t|hasn['’]t|hadn['’]t|do|did|does)\b`,
  'iu',
);

const intransitiveNotInterestedRe =
  /\b(?:(?:not|no\s+longer|never)\s+(?:[a-z'’-]+\s+)?(?:interested|keen)|uninterested|disinterested|(?:no|zero)\s+(?:[a-z'’-]+\s+)?interest)\b(?!\s+in\s+(?!(?:it|them|that|those|these)\b))/iu;

const frameChecksOf = (seg: string): FrameClauseChecks => {
  const t = seg.trim();
  return {
    hasPositivePref: positivePrefVerbRe.test(stripOwnerExperiencer(t)),
    hasFiniteVerb: finiteClauseVerbRe.test(t),
    hasNegation: negationCueRe.test(t),
    hasCancelledNeg: negatedNegVerbRe.test(t) || cleftDoubleNegRe.test(t),
  };
};
const hasUnnegatedCue = (seg: string) =>
  negationCueRe.test(maskCancelledNeg(seg)) &&
  !cleftDoubleNegRe.test(seg) &&
  !nonReversalNegRe.test(seg);
const isAnaphoricReversal = (seg: string) =>
  hasUnnegatedCue(seg) &&
  (anaphoricNegObjectRe.test(seg) ||
    intransitiveNotInterestedRe.test(seg) ||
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
    stem: stemChatWord,
  };
  let lastPositiveStems: Array<string> = [];
  let lastPositivePlural = false;
  let lastPluralPositiveStems: Array<string> = [];
  for (const text of texts) {
    for (const seg of splitClauses(normalizeChatPrepCompounds(text.toLowerCase()))) {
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
      const norm = normalizeChatRelativePeriods(seg);
      let checker: ((start: number, end: number) => boolean) | undefined;
      const clausePos = recordChatPolarityMatches(norm, positive, negated, expandCompounds, {
        ...optsBase,
        isNegated: (s, e) => (checker ??= createSegmentNegChecker(norm))(s, e),
      });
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
  activeHeadStems: Set<string>;
};

function hasNegatedUnqualifiedHead(seg: string, activeHeads: ReadonlySet<string>): boolean {
  if (activeHeads.size === 0 || !hasUnnegatedCue(seg)) {
    return false;
  }
  const norm = normalizeChatRelativePeriods(seg.toLowerCase());
  const isNegated = createSegmentNegChecker(norm);
  for (const match of norm.matchAll(/[\p{L}\p{N}]{2,}/gu)) {
    const token = match[0];
    const end = match.index + token.length;
    if (
      genericEntityHeadRe.test(token) &&
      activeHeads.has(stemChatWord(token)) &&
      isNegated(match.index, end) &&
      !isQualifiedGenericHead(norm, match.index, end, isPolarityTopicToken, isNegToken)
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
const actionPartObjRe =
  /\b(?:starting|launching|founding|building|running|creating|bootstrapping|growing|scaling|leading|advising|mentoring|backing)\s+(?:(?:my|our|the|a|an|this|that|next|new|very|first|second|third|fourth|fifth|own|solo|independent|small|early[-\s]?stage)\s+){0,3}$/iu;
const directNegBeforePartRe =
  /\b(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d|ing)?|dislike(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\s+up|without|not|never|no|against|averse\s+to|tired\s+of|done\s+with|sick\s+of|fed\s+up\s+with)\s+(?:[a-z'’-]+\s+){0,2}$/iu;
const isUnnegatedActionPartObj = (seg: string, index: number): boolean => {
  const m = actionPartObjRe.exec(seg.slice(0, index));
  return m !== null && !directNegBeforePartRe.test(seg.slice(0, m.index));
};
const applyMatchHits = (seg: string, pattern: RegExp, state: MatchTrackState): boolean => {
  const rawHits = [...seg.matchAll(new RegExp(pattern.source, 'giu'))];
  if (rawHits.length === 0) {
    return false;
  }
  const isNegated = createSegmentNegChecker(seg);
  const hits = rawHits.filter(
    (m) => !(isNegated(m.index, m.index + m[0].length) && isUnnegatedActionPartObj(seg, m.index)),
  );
  if (hits.length === 0) {
    return false;
  }
  for (const match of hits) {
    const end = match.index + match[0].length;
    state.active = !isNegated(match.index, end);
    state.activeHeadStems = state.active
      ? new Set(collectMatchHeadStems(seg, match[0], end, stemChatWord))
      : new Set();
  }
  state.lastClausePositive = state.active;
  state.lastClausePlural = state.active && isPluralTargetClause(seg);
  if (state.lastClausePlural || (!state.active && isPluralTargetClause(seg))) {
    state.lastPluralActive = state.lastClausePlural;
  }
  return true;
};
function stepMatchSegment(seg: string, pattern: RegExp, state: MatchTrackState): void {
  if (applyMatchHits(seg, pattern, state)) {
    return;
  }
  const hasPluralTarget = state.lastPluralActive && pluralAnaphorRe.test(seg);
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
    activeHeadStems: new Set(),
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
