/**
 * Pure generic entity head noun qualification and match-head extraction helpers
 * for Studio chat polarity and stage/priority hypernym reversal checks.
 */

export const genericEntityHeadRe =
  /^(?:compan(?:y|ies)|startups?|firms?|orgs?|organizations?|enterprises?|employers?|businesses?|teams?|roles?|jobs?|positions?|workplaces?|cultures?|environments?|agenc(?:y|ies)|consultanc(?:y|ies)|projects?|systems?|products?|services?|clients?|customers?|markets?|industr(?:y|ies))$/iu;

const nonSpecificModRe =
  /^(?:all|any|every|each|some|no|none|zero|such|single|entire|whole|other|another|few|several|various|certain|remaining|additional|further|more|extra|actual|real|possible|potential|available|existing|new|current|future|upcoming|next|open|active|individual|separate|specific|particular|given|those|these|that|this|the|my|our|their|your|its)$/iu;
const clauseStopEnd = String.raw`(?=$|[.,!?;)\]\n]|\s+(?:and|or|but|so|yet|because|since|though|although|while|whereas|as|when|if|unless|anymore|now|today|either)\b)`;
const universalAdvPhrase = String.raw`(?:at\s+all|whatsoever|ever|anywhere|anytime|period|full\s+stop|no\s+matter\s+what|(?:at|under|in|of|on|for|by)\s+(?:any|all)\s+(?:[a-z'’-]+\s+){0,2}(?:time|times|point|moment|circumstances?|conditions?|cases?|situations?|scenarios?|ways?|manner|kind|sort|type|reason|reasons|basis|grounds?|means|level|cost|price|stage|rate))`;
const universalExceptEnd = String.raw`(?:${clauseStopEnd}|(?=(?:\s+${universalAdvPhrase}){1,2}${clauseStopEnd}))`;
const restrictiveExceptTarget = String.raw`(?!\s+(?:(?:allowed|granted|made|offered|given|permitted|available)\s+)?(?:for\s+(?!(?:anyone|anybody|everyone|everybody|me|us|any\s+(?:reason|case|situation|circumstance|one|company|employer|role|team))${universalExceptEnd})|to\s+(?!(?:this|that|the|my|our)\s+(?:rule|stance|principle|preference|boundary|decision|guideline|approach)${universalExceptEnd})|(?:on|in|from|around|regarding|about|concerning)\b))`;
const restrictivePostModRe = new RegExp(
  String.raw`^\s*(?:that|which|who|where|with(?!(?:\s+[a-z'’-]+,?){0,3}\s+(?:no|zero|0|not\s+(?:a(?:\s+single)?|one|even\s+(?:a(?:\s+single)?|one)|any))\s+(?:[a-z'’-]+\s+){0,2}(?:exceptions?|exemptions?|exclusions?|caveats?|reservations?|carve-?outs?|ifs?(?:\s+(?:ands?\s+)?or\s+buts?)?)\b${restrictiveExceptTarget}|\s+(?!(?:early|family|daily|weekly|monthly|yearly|supply|assembly)\s*$)[a-z'’-]{3,}ly\s*$)|without(?!(?:\s+[a-z'’-]+,?){0,4}\s+(?:exceptions?|exemptions?|exclusions?|caveats?|reservations?|carve-?outs?|hesitation|fail|doubt|question)\b${restrictiveExceptTarget}|\s+(?!(?:early|family|daily|weekly|monthly|yearly|supply|assembly)\s*$)[a-z'’-]{3,}ly\s*$)|offering|requiring|using|having|above|over|under(?!\s+(?:any|all|no|zero)\s+(?:[a-z'’-]+\s+){0,1}(?:circumstances?|conditions?)\b)|below)\b`,
  'iu',
);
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
  return hasPre || restrictivePostModRe.test(seg.slice(end, end + 140));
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
