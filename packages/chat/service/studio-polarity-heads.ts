/**
 * Pure generic entity head noun qualification and match-head extraction helpers
 * for Studio chat polarity and stage/priority hypernym reversal checks.
 */

const chatCmpNumTail =
  '(?:(?:(?:about|around|approx\\.?|approximately|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)\\s+|[~≈∼≃≅]\\s*){0,3})(?:(?:negative|minus)\\s+(?:[$€£¥]\\s*)?|[-+−$€£¥]\\s*(?:[$€£¥+−-]\\s*)?)?\\d';
const chatExceedTail = String.raw`(?:ever\s+)?(?:to\s+)?exceed(?:s|ed|ing)?\s+${chatCmpNumTail}`;
export const chatCmpNegGuard = String.raw`(?!\s+(?:(?:more|less|fewer|greater|higher|lower)\s+than\s+${chatCmpNumTail}|${chatExceedTail}))`;
export const chatExceedNegGuard = String.raw`(?!\s+${chatExceedTail})`;

export const genericEntityHeadRe =
  /^(?:compan(?:y|ies)|startups?|firms?|orgs?|organizations?|enterprises?|employers?|businesses?|teams?|roles?|jobs?|positions?|workplaces?|cultures?|environments?|agenc(?:y|ies)|consultanc(?:y|ies)|projects?|systems?|products?|services?|clients?|customers?|markets?|industr(?:y|ies))$/iu;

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

const matchUnivAtom = (slice: string): RegExpExecArray | null =>
  exceptPassiveRe.exec(slice) ?? univAdvUnitRe.exec(slice) ?? univTargetRe.exec(slice);

const matchCoordAtom = (
  slice: string,
): { readonly len: number; readonly quant: boolean } | null => {
  const c = exceptCoordRe.exec(slice);
  const m = c ? matchUnivAtom(slice.slice(c[0].length)) : null;
  return c && m ? { len: c[0].length + m[0].length, quant: univPrepQuantRe.test(m[0]) } : null;
};

function isUniversalExceptTail(rest: string, initialQuant = false): boolean {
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
    const m = matchUnivAtom(slice);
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
    const cm = pos > 0 ? matchCoordAtom(slice) : null;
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

const hasRestrictivePostMod = (after: string): boolean => {
  const ew = exceptLeadWithRe.exec(after);
  if (ew) {
    return !isUniversalExceptTail(after.slice(ew[0].length));
  }
  const ewo = exceptLeadWithoutRe.exec(after);
  if (ewo) {
    return !isUniversalExceptTail(after.slice(ewo[0].length));
  }
  const ul = underLeadRe.exec(after);
  if (ul) {
    return !isUniversalExceptTail(after.slice(ul[0].length), true);
  }
  return plainRestrictivePostModRe.test(after);
};
const prevWordRe = /([\p{L}\p{N}]+)\s*$/u;

/** Whether a generic head noun at `[start, end]` is narrowed by a specific pre- or post-modifier. */
export const isQualifiedGenericHead = (
  seg: string,
  start: number,
  end: number,
  isTopic: (tok: string) => boolean,
  isNegWord: (tok: string) => boolean,
): boolean => {
  const prev = prevWordRe.exec(seg.slice(Math.max(0, start - 40), start))?.[1]?.toLowerCase() ?? '';
  const hasPre =
    prev !== '' &&
    isTopic(prev) &&
    !genericEntityHeadRe.test(prev) &&
    !isNegWord(prev) &&
    !nonSpecificModRe.test(prev);
  return hasPre || hasRestrictivePostMod(seg.slice(end));
};

/** Collects stemmed generic head nouns inside `text` or immediately following `end` in `seg`. */
export const collectMatchHeadStems = (
  seg: string,
  text: string,
  end: number,
  stem: (word: string) => string,
): Array<string> =>
  [
    ...(text.match(/[\p{L}\p{N}]{2,}/gu) ?? []),
    /^\s+([\p{L}\p{N}]+)/u.exec(seg.slice(end))?.[1] ?? '',
  ]
    .filter((w) => genericEntityHeadRe.test(w))
    .map(stem);
