import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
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
  /[.!?;,\n–—]+|\b(?:but|however|yet)\b|(?=\b(?:while|whilst|whereas|though|although|even\s+(?:though|if|when|while)|because|since|unless)\b)|\band\s+(?=(?:i|we|my|our|also|still|instead|only|not|no|never|have|has|had|am|is|are|was|were|will|would|can|could|should|did|does)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|ruled|filtered|screened|weeded|counted|phased|closed|passed|turned|crossed|written|wrote|struck|scratched|cast|set|put|left|steered|opted|stopped|quit|ceased|ditched|abandoned|excluded|dismissed|eschewed|shunned|boycotted|opposed|don['’]t|do\s+not|never)\b(?![-\u2010\u2011]))|\bor\s+(?=(?:i|we|my|our|not|no|never|have|has|had|am|is|are|was|were|will|would|can|could|should|did|does)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|ruled|filtered|screened|weeded|counted|phased|closed|passed|turned|crossed|written|wrote|struck|scratched|cast|set|put|left|steered|opted|stopped|quit|ceased|ditched|abandoned|excluded|dismissed|eschewed|shunned|boycotted|opposed|don['’]t|do\s+not|never)\b(?![-\u2010\u2011]))/giu;
const prepPronounStopRe =
  /^(?:i|we|you|they|he|she|me|us|my|our|your|their|it|its|them|this|that|these|those|and|or|but|the|an|to|of|in|on|at|for|by|with|from|as)$/iu;
const phrasalGap = (stop: string) =>
  `(?:(?!(?:${stop}|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|shall|should|must|but|however|yet|while|though|although)(?=\\s))[\\p{L}\\p{N}/&+#'’\\u2010\\u2011-]+\\s+){0,8}?`;
const cmpNumTail =
  '(?:(?:(?:about|around|approx\\.?|approximately|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)\\s+|[~≈∼≃≅]\\s*){0,3})(?:(?:negative|minus)\\s+(?:[$€£¥]\\s*)?|[-+−$€£¥]\\s*(?:[$€£¥+−-]\\s*)?)?\\d';
const exceedTail = String.raw`(?:ever\s+)?(?:to\s+)?exceed(?:s|ed|ing)?\s+${cmpNumTail}`;
const cmpNegGuard = String.raw`(?!\s+(?:(?:more|less|fewer|greater|higher|lower)\s+than\s+${cmpNumTail}|${exceedTail}))`;
const exceedNegGuard = String.raw`(?!\s+${exceedTail})`;
const negationCueRe = new RegExp(
  String.raw`\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|not${cmpNegGuard}|never${cmpNegGuard}|neither|nor|without|zero|yet\s+to|avoid(?:s|ed|ing)?|dislike(?:s|d|ing)?|hate(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|skip(?:s|ped|ping)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|exclud(?:e|es|ed|ing)|deprioriti[sz](?:e|es|ed|ing)|ditch(?:es|ed|ing)?|abandon(?:s|ed|ing)?|(?:stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\s+up)\s+(?:targeting|seeking|considering|joining|applying\s+to|picking|choosing|pursuing|wanting|preferring|liking|exploring|entertaining)|uninterested|disinterested|against|averse|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk|step|back|mov)(?:s|ed|es|ing)?\s+${phrasalGap('away')}away\s+from|mov(?:e|es|ed|ing)\s+(?:on\s+from|past)|(?:giv(?:e|es|en|ing)|gave)\s+up\s+on|sw(?:ear(?:s|ing)?|ore|orn)\s+off|pass(?:es|ed|ing)?\s+${phrasalGap('on|up|over')}(?:on|up|over)|turn(?:s|ed|ing)?\s+${phrasalGap('down')}down|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\s+${phrasalGap('out')}out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\s+${phrasalGap('off')}off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\s+${phrasalGap('aside')}aside|(?:leav(?:e|es|ing)|left)\s+${phrasalGap('out')}out|steer(?:s|ed|ing)?\s+${phrasalGap('clear')}clear\s+of|opt(?:s|ed|ing)?\s+${phrasalGap('out')}out\s+of|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${exceedNegGuard}|(?:isn|aren|wasn|weren)['’]t${cmpNegGuard})\b`,
  'iu',
);
const genericEntityHeadRe =
  /^(?:compan(?:y|ies)|startups?|firms?|orgs?|organizations?|enterprises?|employers?|businesses?|teams?|roles?|jobs?|positions?|workplaces?|cultures?|environments?|agenc(?:y|ies)|consultanc(?:y|ies)|projects?|systems?|products?|services?|clients?|customers?|markets?|industr(?:y|ies))$/iu;
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

export const trailingCopulaNegRe = new RegExp(
  String.raw`\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|shall|should|must|does|do|did)\s+(?:(?!(?:and|or|but|that|which|who|when|where|because|since|if|unless|while)\b)[a-z0-9/'’-]+\s+){0,5}(?:not${cmpNegGuard}|never${cmpNegGuard}|rarely|hardly|no\s+longer(?!\s+than\b)|yet\s+to)|(?:isn|aren|wasn|weren)['’]t${cmpNegGuard}|(?:(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn)['’]t|cannot)${exceedNegGuard})\b`,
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

const nonSpecificModRe =
  /^(?:all|any|every|each|some|no|none|zero|such|single|entire|whole|other|another|few|several|various|certain|remaining|additional|further|more|extra|actual|real|possible|potential|available|existing|new|current|future|upcoming|next|open|active|individual|separate|specific|particular|given|those|these|that|this|the|my|our|their|your|its)$/iu;
const univModExpr =
  '(?:given|single|other|possible|conceivable|imaginable|foreseeable|such|real|actual|plausible|thinkable|reasonable|potential|further|additional|known)';
const exceptLeadWithRe =
  /^\s*with(?:\s+[a-z'’-]+,?){0,3}\s+(?:no|zero|0|not\s+(?:a(?:\s+single)?|one|even\s+(?:a(?:\s+single)?|one)|any))\s+(?:[a-z'’-]+\s+){0,2}(?:exceptions?|exemptions?|exclusions?|caveats?|reservations?|carve-?outs?|ifs?(?:\s+(?:ands?\s+)?or\s+buts?)?)\b/iu;
const exceptLeadWithoutRe =
  /^\s*without(?:\s+[a-z'’-]+,?){0,4}\s+(?:exceptions?|exemptions?|exclusions?|caveats?|reservations?|carve-?outs?|hesitation|fail|doubt|question)\b/iu;
const exceptPartExpr =
  '(?:allowed|granted|made|offered|given|permitted|available|tolerated|considered|accepted|entertained|honou?red|extended|approved|recogni[sz]ed|acknowledged|applicable|applied|possible)';
const quantAnyAll = '(?:any(?:\\s+(?:and|or)\\s+all)?|all(?:\\s+(?:and|or)\\s+any)?)';
const vpClauseVerb =
  '(?:(?:always|never|only|just|still|also|now|actively|mainly|mostly|primarily|strictly|exclusively|explicitly|generally|typically|usually|often|regularly|consistently|steadily|immediately|directly|simply|frankly|honestly|personally|strongly|firmly|fully|completely|entirely|totally)\\s+)?(?:prefer(?:red)?|want(?:ed)?|like[d]?|love[d]?|enjoy(?:ed)?|hate[d]?|dislike[d]?|avoid(?:ed)?|skip(?:ped)?|target(?:ed)?|seek|focus(?:ed)?|work(?:ed)?(?!\\s+(?:hours?|polic(?:y|ies)|rules?|restrictions?|requirements?|schedules?|shifts?|mandates?|expectations?|conditions?|arrangements?|culture|environments?|loads?|places?)\\b)|live[d]?|stay(?:ed)?|keep|kept|build|built|ship(?:ped)?|write|wrote|move[d]?|choose|chose|pick(?:ed)?|join(?:ed)?|appl(?:y|ied)|care[d]?|need(?:ed)?|value[d]?|prioriti[sz]e[d]?|pursue[d]?|look(?:ed)?|stick|aim(?:ed)?|intend(?:ed)?|expect|hope[d]?|tr(?:y|ied)|tend(?:ed)?|opt(?:ed)?|lead|manage[d]?|create[d]?|develop(?:ed)?|maintain(?:ed)?|operate[d]?|consult(?:ed)?|freelance[d]?|teach|taught|mentor(?:ed)?|advise[d]?|invest(?:ed)?|travel(?:ed)?|commute[d]?|relocate[d]?|remain(?:ed)?|continue[d]?|stop(?:ped)?|quit|leave|left|walk(?:ed)?|step(?:ped)?|steer(?:ed)?|reject(?:ed)?|refuse[d]?|decline[d]?|take|took|make|made|give|gave|get|got|go|went|come|came|find|found|spend|spent|finish(?:ed)?|favou?r(?:ed)?)';
const clauseStopRe = new RegExp(
  String.raw`^(?:\s*$|\s*[.,!?;)\]\n]|\s+(?:but|so|yet|because|since|though|although|while|whereas|as|when|if|unless|anymore|now|today|either)\b|\s+(?:and|or)\s+(?:i|we|you|they|he|she|it|there|my|our|their|that|this|these|those|not|never|also|still|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|shall|should|must|(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|isn|aren|wasn|weren|haven|hasn|hadn)['’]t|${vpClauseVerb})\b)`,
  'iu',
);
const exceptOptAdv = '(?:(?:ever|whatsoever|at\\s+all)\\s+)?';
const exceptInf = `(?:(?:to\\s+${exceptOptAdv}be|being)\\s+${exceptOptAdv})?`;
const exceptPassiveRe = new RegExp(
  String.raw`^(?:\s+|,\s*)${exceptOptAdv}${exceptInf}${exceptPartExpr}\b`,
  'iu',
);
const exceptCoordRe = /^(?:\s+|,\s*)(?:and|or)\b/iu;
const exceptNounCoordRe =
  /^(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)(?:(?:no|zero|any)\s+)?(?:exceptions?|exemptions?|exclusions?|caveats?|reservations?|carve-?outs?)\b/iu;
const univPrepQuantRe = new RegExp(
  String.raw`^(?:\s+|[,—–:-]\s*)(?:at|under|in|of|on|for|by|to)\s+(?:${quantAnyAll}|anyone|anybody|everyone|everybody)\b`,
  'iu',
);
const coordUnivNounRe = new RegExp(
  String.raw`^(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)(?:${quantAnyAll}\s+)?(?:${univModExpr}\s+){0,2}(?:reasons?|cases?|situations?|circumstances?|one|anyone|anybody|everyone|everybody|compan(?:y|ies)|employers?|roles?|teams?|persons?|people|individuals?|times?|(?:point|moment)s?(?:\s+in\s+time)?|conditions?|scenarios?|ways?|manner|kinds?|sorts?|types?|basis|bases|grounds?|means|levels?|costs?|prices?|stages?|rates?|hours?|places?|events?|respects?|extents?|degrees?)\b`,
  'iu',
);
const univTargetRe = new RegExp(
  String.raw`^(?:\s+|,\s*)(?:(?:for|to)\s+(?:anyone|anybody|everyone|everybody|me|us|${quantAnyAll}\s+(?:${univModExpr}\s+){0,2}(?:reasons?|cases?|situations?|circumstances?|one|compan(?:y|ies)|employers?|roles?|teams?|persons?|people|individuals?))|to\s+(?:this|that|the|my|our)\s+(?:rule|stance|principle|preference|boundary|decision|guideline|approach))\b`,
  'iu',
);
const univAdvUnitRe = new RegExp(
  String.raw`^(?:\s+|[,—–:-]\s*)(?:(?:at|under|in|of|on|for|by|to)\s+${quantAnyAll}\s+(?:${univModExpr}\s+){0,2}(?:times?|(?:point|moment)(?:\s+in\s+time)?|circumstances?|conditions?|cases?|situations?|scenarios?|(?:ways?|manner)(?:,?\s+shape,?\s+or\s+form)?|kind|sort|type|reasons?|basis|grounds?|means|levels?|costs?|prices?|stages?|rates?|hours?|places?|events?|respects?|extents?|degrees?)|at\s+all|whatsoever|ever|anywhere|anytime|period|full\s+stop|no\s+matter\s+what)\b`,
  'iu',
);
const underLeadRe = new RegExp(
  String.raw`^\s*under\s+(?:${quantAnyAll}|no|zero)\s+(?:${univModExpr}\s+){0,2}(?:circumstances?|conditions?)\b`,
  'iu',
);
const plainRestrictivePostModRe =
  /^\s*(?:that|which|who|where|with(?!\s+(?!(?:early|family|daily|weekly|monthly|yearly|supply|assembly)\s*$)[a-z'’-]{3,}ly\s*$)|without(?!\s+(?!(?:early|family|daily|weekly|monthly|yearly|supply|assembly)\s*$)[a-z'’-]{3,}ly\s*$)|offering|requiring|using|having|above|over|under|below)\b/iu;

const matchPrepUnivAtom = (slice: string): RegExpExecArray | null =>
  exceptPassiveRe.exec(slice) ?? univAdvUnitRe.exec(slice) ?? univTargetRe.exec(slice);

const matchPrepCoordAtom = (
  slice: string,
): { readonly len: number; readonly quant: boolean } | null => {
  const c = exceptCoordRe.exec(slice);
  const m = c ? matchPrepUnivAtom(slice.slice(c[0].length)) : null;
  return c && m ? { len: c[0].length + m[0].length, quant: univPrepQuantRe.test(m[0]) } : null;
};

function isPrepUniversalExceptTail(rest: string, initialQuant = false): boolean {
  let pos = 0;
  let sawQuant = initialQuant;
  let atHead = !initialQuant;
  while (pos <= rest.length) {
    const slice = rest.slice(pos);
    const en = atHead ? exceptNounCoordRe.exec(slice) : null;
    if (en) {
      pos += en[0].length;
      continue;
    }
    const m = matchPrepUnivAtom(slice);
    if (m) {
      pos += m[0].length;
      atHead = false;
      sawQuant = univPrepQuantRe.test(m[0]);
      continue;
    }
    const cn = sawQuant ? coordUnivNounRe.exec(slice) : null;
    if (cn) {
      pos += cn[0].length;
      atHead = false;
      continue;
    }
    const cm = pos > 0 ? matchPrepCoordAtom(slice) : null;
    if (cm) {
      pos += cm.len;
      atHead = false;
      sawQuant = cm.quant;
      continue;
    }
    return clauseStopRe.test(slice);
  }
  return false;
}

const hasPrepRestrictivePostMod = (after: string): boolean => {
  const ew = exceptLeadWithRe.exec(after);
  if (ew) {
    return !isPrepUniversalExceptTail(after.slice(ew[0].length));
  }
  const ewo = exceptLeadWithoutRe.exec(after);
  if (ewo) {
    return !isPrepUniversalExceptTail(after.slice(ewo[0].length));
  }
  const ul = underLeadRe.exec(after);
  if (ul) {
    return !isPrepUniversalExceptTail(after.slice(ul[0].length), true);
  }
  return plainRestrictivePostModRe.test(after);
};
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
  return hasPre || hasPrepRestrictivePostMod(seg.slice(end));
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

/** Whether `candidate` binds a direction to the wrong target metric or flips negation polarity. */
export function hasPolarityOrDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): boolean {
  if (hasDirectionConflict(candidate, sources, tokenize)) {
    return true;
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
