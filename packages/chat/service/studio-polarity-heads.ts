/**
 * Pure generic entity head noun qualification and match-head extraction helpers
 * for Studio chat polarity and stage/priority hypernym reversal checks.
 */

const chatCmpNumTail =
  '(?:(?:(?:about|around|approx\\.?|approximately|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)\\s+|[~≈∼≃≅]\\s*){0,6})(?:(?:negative|minus)\\s+(?:[$€£¥]\\s*)?|[-+−$€£¥]\\s*(?:[$€£¥+−-]\\s*)?)?\\d';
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
const clauseStopRe =
  /^(?:\s*$|\s*[.,!?;)\]\n]|\s+(?:but|so|yet|because|since|though|although|while|whereas|as|when|if|unless|anymore|now|today|either)\b|\s+(?:and|or)\s+(?:i|we|you|they|he|she|it|there|my|our|their|that|this|these|those|not|never|also|still|instead|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|shall|should|must|(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|isn|aren|wasn|weren|haven|hasn|hadn)['’]t)\b)/iu;
const coordVpLeadRe = /^\s+(?:and|or)\s+/iu;
const vpLeadAdvRe =
  /^(?:always|never|only|just|still|also|now|instead|actively|mainly|mostly|primarily|strictly|exclusively|explicitly|generally|typically|usually|often|regularly|consistently|steadily|immediately|directly|simply|frankly|honestly|personally|strongly|firmly|fully|completely|entirely|totally|independently|remotely|privately|happily|gladly|quietly|freely|permanently|indefinitely)\s+/iu;
const policyObjNounRe =
  /^(?:hours?|polic(?:y|ies)|rules?|restrictions?|requirements?|schedules?|shifts?|mandates?|expectations?|conditions?|arrangements?|culture|environments?|loads?|places?|reviews?|rotations?|codes?|caps?|bands?|limits?|quotas?|targets?|audits?|checks?|reports?|calls?|duties|obligations?|terms?|clauses?|agreements?|penalties|fines?|fees?|deductions?|freezes?|cuts?|layoffs?|overtime|commutes?|travel|attendance|presence|visibility|monitoring|surveillance|tracking|metrics?|kpis?|bureaucracy|politics|meetings?|standups?|deadlines?|letters?|work|office|rto|pto|benefits?|perks?|compensation|pay|salary|equity|bonuses?|vacations?|holidays?|leaves?|breaks?|flexibility|autonomy|accommodations?|support|care)\b/iu;
const vpKnownVerbRe =
  /^(?:prefer(?:red|s)?|want(?:ed|s)?|like[ds]?|love[ds]?|enjoy(?:ed|s)?|hate[ds]?|dislike[ds]?|avoid(?:ed|s)?|skip(?:ped|s)?|target(?:ed|s)?|seek(?:s)?|focus(?:ed|es)?|work(?:ed|s)?|live[ds]?|stay(?:ed|s)?|keep(?:s)?|kept|build(?:s)?|built|ship(?:ped|s)?|write|wrote|move[ds]?|choose|chose|pick(?:ed|s)?|join(?:ed|s)?|appl(?:y|ied|ies)|care[ds]?|need(?:ed|s)?|value[ds]?|prioriti[sz]e[ds]?|pursue[ds]?|look(?:ed|s)?|stick(?:s)?|aim(?:ed|s)?|intend(?:ed|s)?|expect(?:ed|s)?|hope[ds]?|tr(?:y|ied|ies)|tend(?:ed|s)?|opt(?:ed|s)?|lead(?:s)?|led|manage[ds]?|create[ds]?|develop(?:ed|s)?|maintain(?:ed|s)?|operate[ds]?|consult(?:ed|s)?|freelance[ds]?|teach(?:es)?|taught|mentor(?:ed|s)?|advise[ds]?|invest(?:ed|s)?|travel(?:ed|s)?|commute[ds]?|relocate[ds]?|remain(?:ed|s)?|continue[ds]?|stop(?:ped|s)?|quit(?:s)?|leave|left|walk(?:ed|s)?|step(?:ped|s)?|steer(?:ed|s)?|reject(?:ed|s)?|refuse[ds]?|decline[ds]?|take(?:s)?|took|make(?:s)?|made|give(?:s)?|gave|get(?:s)?|got|go(?:es)?|went|come(?:s)?|came|find(?:s)?|found|spend(?:s)?|spent|finish(?:ed|es)?|favou?r(?:ed|s)?|run|ran|design(?:ed)?|architect(?:ed)?|contribute[ds]?|plan(?:ned)?|code[d]?|start(?:ed)?|launch(?:ed)?|found(?:ed)?|own(?:ed)?|grow(?:s)?|grew|scale[d]?|expand(?:ed)?|explore[ds]?|bootstrap(?:ped)?|monetize[ds]?|publish(?:ed|es)?|research(?:ed)?|study|studied|learn(?:ed)?|support(?:ed)?|help(?:ed)?|serve[ds]?|deliver(?:ed|s)?|partner(?:ed)?|collaborate[ds]?|solve[ds]?|tackle[ds]?|debug(?:ged)?|optimi[sz]e[ds]?|automate[ds]?|deploy(?:ed)?|retire[ds]?|volunteer(?:ed)?|contract(?:ed)?|tutor(?:ed)?|coach(?:ed)?|speak|spoke|blog(?:ged)?|podcast(?:ed)?|stream(?:ed)?|trade[d]?|practice[d]?|offer(?:ed)?|host(?:ed)?|play(?:ed)?|bake[d]?|paint(?:ed)?|farm(?:ed)?|sail(?:ed)?|homestead(?:ed)?|tinker(?:ed)?|moonlight(?:ed)?|coast(?:ed)?|rest(?:ed)?|decompress(?:ed)?|earn(?:ed)?|charge[d]?|bill(?:ed)?|sell|sold|buy|bought|rent(?:ed)?|craft(?:ed)?|draw|drew|cook(?:ed)?|brew(?:ed)?|film(?:ed)?|record(?:ed)?|edit(?:ed)?|produce[d]?|direct(?:ed)?|perform(?:ed)?|compose[d]?|invent(?:ed)?|patent(?:ed)?|hack(?:ed)?)$/iu;
const nonVpLeadRe =
  /^(?:a|an|the|this|that|these|those|my|our|your|his|her|its|their|some|any|all|every|each|no|none|zero|few|several|many|much|more|most|less|least|other|another|such|quite|half|what|rather|both|double|triple|with|without|for|from|in|on|at|by|of|to|about|after|before|under|over|above|below|between|among|through|during|despite|beyond|near|toward|towards|into|onto|upon|against|across|along|around|behind|beside|besides|inside|outside|within|per|via|plus|minus|like|unlike|than|as|strict|rigid|mandatory|compulsory|required|forced|unpaid|paid|long|short|heavy|light|poor|bad|good|high|low|hard|soft|full|part|open|close|closed|free|slow|quick|fast|big|small|large|tiny|huge|new|old|weak|strong|flat|deep|wide|broad|narrow|tight|loose|harsh|tough|rough|raw|bare|pure|true|real|fake|false|late|early|daily|weekly|monthly|yearly|annual|weekend|night|evening|morning|office|remote|hybrid|onsite|home|work|shift|dress|bonus|salary|equity|pay|wage|pto|rto|hr|access|return|path|paths|barrier|barriers|subject|prone|key|blind|eager|bound|exempt|non|minimal|maximal|extra|excess|overtime|travel|commute|bureaucracy|politics|culture|hours|rules|policies|mandates|shifts|rotations|requirements|restrictions|expectations|accommodations|flexibility|autonomy|micromanagement|surveillance|monitoring|tracking|layoffs|freezes|cuts|penalties|fees|fines|quotas|targets|deadlines|meetings|standups|emails|calls|pager|oncall|burnout|stress|drama|chaos|red|tape|toxic|legacy|bloated|stale|broken|clunky|messy|noisy|busy|heavyweight|topdown)$/iu;
const nonVpSuffixRe =
  /(?:ed|ing|tions?|sions?|ments?|it(?:y|ies)|ness|ances?|ences?|ory|ary|(?:at|it|ct|ss|ns|rs|nt|pt|st|lt)ive|ous|ful|less|able|ible|ic|al|ly|ant|ent|ile|ism|ist|ship|hood|dom|age|ure|ery)$/iu;
const pluralEndRe = /(?:[^su]s|ses|xes|zes|ches|shes)$/iu;
const vpInfVerbRe =
  /^to\s+(?:be|stay|remain|keep|work|build|run|live|go|do|make|take|get|have|find|start|launch|grow|scale|create|develop|design|write|code|ship|focus|pursue|explore|learn|study|teach|mentor|advise|consult|freelance|invest|travel|retire|volunteer|bootstrap|contribute|collaborate|partner|own|lead|manage|operate|support|serve|help|solve|move|relocate|continue|enjoy|earn|trade|practice|offer|host|play|bake|paint|farm|sail|homestead|tinker|moonlight|coast|rest|decompress)\b/iu;
const vpCompFollowRe =
  /^(?:(?:my|our|myself|ourselves|your|his|her|their|a|an|the)\b|(?:independently|remotely|solo|directly|privately|freelance|full-?time|part-?time|abroad|overseas|early|locally|globally|exclusively|purely|strictly|forever|indefinitely|back|away|out|around|through|along|ahead|forward|onward|together|instead|now|today|here|there|from)\b|[a-z]{3,}ly\b|(?:on|in|into|with|for|at|about|over|across|through)\s+(?:my|our|the|a|an|open|side|solo|independent|personal|client|private|nonprofit|local|remote|freelance|advisory|consulting|engineering|software|hardware|creative|research|teaching|community|volunteer|startup|agency|agencies|founders?|clients?|peers?|friends?|family|fun|myself|ourselves)\b)/iu;

function isCoordinatedVp(afterCoord: string): boolean {
  const s = afterCoord.replace(vpLeadAdvRe, '');
  const m = /^([a-z'’-]+)(?:(?:\s+(.*))|[.,!?;)\]\n]*)$/iu.exec(s);
  const w1 = m?.[1];
  if (!w1) {
    return false;
  }
  const rest = (m[2] ?? '').trim();
  if (vpKnownVerbRe.test(w1)) {
    return !policyObjNounRe.test(rest);
  }
  if (
    /[\d'-]/u.test(w1) ||
    nonVpLeadRe.test(w1) ||
    nonVpSuffixRe.test(w1) ||
    pluralEndRe.test(w1)
  ) {
    return false;
  }
  return vpInfVerbRe.test(rest) || vpCompFollowRe.test(rest);
}

const isCoordVpSlice = (slice: string): boolean => {
  const lead = coordVpLeadRe.exec(slice);
  return lead !== null && isCoordinatedVp(slice.slice(lead[0].length));
};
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
    return clauseStopRe.test(slice) || isCoordVpSlice(slice);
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
