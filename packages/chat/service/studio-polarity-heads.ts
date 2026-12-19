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
const npEndLookahead = String.raw`(?=$|[.,!?;)\]\n]|\s+(?:in|on|at|for|from|with|without|by|of|to|about|over|under|into|during|before|after|across|through|that|which|who|where|when|while|and|or|but|as|per|via|etc)\b)`;
const policyModPrefix =
  '(?:(?:technical|behavioral|system|coding|take-?home|homework|pair|whiteboard|panel|onsite|on-?site|virtual|remote|video|phone|final|full-?day|multi-?round|unpaid|paid|mandatory|weekly|daily|monthly|annual|quarterly|formal|informal|strict|rigid|heavy|excessive|constant|frequent|endless|manual|slow|long|late|early|design|architecture|architectural|product|engineering|software|backend|frontend|fullstack|full-?stack|distributed|algorithm|algorithms|data|ml|ai|security|cloud|infra|infrastructure|code|debugging|case|portfolio|culture|hiring|manager|executive|peer|team|group|staff|principal|senior|review|monitoring|audit|testing|compliance|onboarding|planning|sprint|release|deploy|deployment|build|platform|ops|devops|incident|outage|bug|error|test|quality|performance|latency|privacy|access|approval|governance|budget|headcount|salary|pay|equity|benefit|leave|vacation|pto|rto|commute|travel|meeting|interview|queue|wait|response|startup|boot|compile|ci|cd|merge|pr|pull-?request|code-?review|on-?call|service|api|database|db|network|memory|cpu|disk|storage|cache)\\s+){0,2}';
const policyObjNounRe = new RegExp(
  String.raw`^${policyModPrefix}(?:hours?|polic(?:y|ies)|rules?|regulations?|restrictions?|constraints?|limitations?|limits?|requirements?|mandates?|expectations?|conditions?|arrangements?|agreements?|contracts?|clauses?|terms?|guidelines?|standards?|practices?|conventions?|norms?|processes?|procedures?|protocols?|checklists?|templates?|critiques?|approvals?|sign-?offs?|gates?|freezes?|committees?|boards?|councils?|panels?|tiers?|levels?|bands?|caps?|quotas?|targets?|audits?|reviews?|inspections?|checks?|reports?|rotations?|shifts?|schedules?|days?|nights?|weekends?|holidays?|vacations?|leaves?|breaks?|periods?|blocks?|slots?|windows?|queues?|escalations?|on-?calls?|pagers?|duties|obligations?|responsibilities|specs?|specifications?|docs?|documents?|documentation|manuals?|handbooks?|playbooks?|runbooks?|books?|guides?|letters?|deadlines?|timelines?|milestones?|deliverables?|budgets?|allowances?|stipends?|subsidies|rates?|fees?|fines?|penalties|deductions?|cuts?|layoffs?|benefits?|perks?|compensation|pay|salary|salaries|wages?|equity|bonuses?|pto|rto|office|commutes?|travel|attendance|presence|visibility|monitoring|surveillance|tracking|metrics?|kpis?|bureaucracy|politics|meetings?|stand-?ups?|calls?|emails?|work|culture|environments?|loads?|places?|flexibility|autonomy|accommodations?|support|care|rights?|permissions?|access|ownership|controls?|oversight|governance|compliance|security|privacy|secrets?|bans?|blocks?|locks?|overtime|coding|interviews?|interviewing|screens?|screening|exercises?|challenges?|assessments?|exams?|rounds?|loops?|sessions?|assignments?|whiteboarding|evaluations?|rubrics?|scores?|scoring|ratings?|rankings?|calibration|pips?|syncs?|check-?ins?|sprints?|pair(?:ing)?|debugging|troubleshooting|workshops?|retros?|retrospectives?|ceremonies|off-?sites?|bootcamps?|hackathons?|clinics?|seminars?|webinars?|tutorials?|demos?|demonstrations?|presentations?|pitches?|walkthroughs?|showcases?|town-?halls?|all-?hands|brown-?bags?|lunch-?and-?learns?|trainings?|courses?|orientations?|onboardings?|failures?|outages?|incidents?|breakages?|regressions?|bottlenecks?|delays?|slowdowns?|downtime|flakes?|flakiness|errors?|bugs?|defects?|issues?|warnings?|crashes?|panics?|hangs?|stalls?|timeouts?|backlogs?|debt|bloat|churn|overhead|friction|toil|latenc(?:y|ies)|wait-?times?|times?)${npEndLookahead}`,
  'iu',
);
const vpCompoundNounRe = new RegExp(
  String.raw`^(?:run\s+(?:books?|sheets?|times?|rates?|downs?|ways?|arounds?|offs?|throughs?|logs?|schedules?|cycles?|windows?)|write\s+ups?|take\s+(?:homes?|aways?)|ship\s+(?:dates?|windows?|schedules?|cycles?|gates?|freezes?)|look\s+ups?|go\s+lives?)${npEndLookahead}`,
  'iu',
);
const vpUnambiguousVerbRe =
  /^(?:prefer(?:s)?|want(?:s)?|like[s]?|love[s]?|enjoy(?:s)?|hate[s]?|dislike[s]?|avoid(?:s)?|skip(?:s)?|seek(?:s)?|stay(?:s)?|keep(?:s)?|kept|built|ship(?:s)?|write|wrote|choose|chose|pick(?:s)?|join(?:s)?|appl(?:y|ies)|need(?:s)?|prioriti[sz]e[s]?|pursue[s]?|look(?:s)?|stick(?:s)?|intend(?:s)?|expect(?:s)?|hope[s]?|tr(?:y|ies)|tend(?:s)?|opt(?:s)?|led|manage[s]?|create[s]?|develop(?:s)?|maintain(?:s)?|operate[s]?|consult(?:s)?|freelance[s]?|teach(?:es)?|taught|mentor(?:s)?|advise[s]?|invest(?:s)?|relocate[s]?|remain(?:s)?|continue[s]?|quit(?:s)?|left|steer(?:s)?|reject(?:s)?|refuse[s]?|decline[s]?|take(?:s)?|took|make(?:s)?|made|give(?:s)?|gave|get(?:s)?|got|go(?:es)?|went|come(?:s)?|came|find(?:s)?|found|spend(?:s)?|spent|finish(?:es)?|favou?r(?:s)?|run(?:s)?|ran|contribute[s]?|own(?:s)?|grow(?:s)?|grew|expand(?:s)?|explore[s]?|bootstrap(?:s)?|monetize[s]?|publish(?:es)?|learn(?:s)?|serve[s]?|deliver(?:s)?|collaborate[s]?|solve[s]?|tackle[s]?|debug(?:s)?|optimi[sz]e[s]?|automate[s]?|refactor(?:s)?|implement(?:s)?|integrate[s]?|migrate[s]?|moderni[sz]e[s]?|configure[s]?|provision(?:s)?|orchestrate[s]?|analy[sz]e[s]?|evaluate[s]?|verif(?:y|ies)|validate[s]?|investigate[s]?|diagnose[s]?|troubleshoot(?:s)?|inspect(?:s)?|fix(?:es)?|repair(?:s)?|improve[s]?|enhance[s]?|upgrade[s]?|streamline[s]?|accelerate[s]?|simplif(?:y|ies)|consolidate[s]?|standardi[sz]e[s]?|stabili[sz]e[s]?|harden(?:s)?|protect(?:s)?|defend(?:s)?|retire[s]?|speak|spoke|earn(?:s)?|sell|sold|buy|bought|draw|drew|cook(?:s)?|brew(?:s)?|produce[s]?|perform(?:s)?|compose[s]?|invent(?:s)?|bake[s]?|paint(?:s)?|sail(?:s)?|homestead(?:s)?|tinker(?:s)?|moonlight(?:s)?|coast(?:s)?|decompress(?:es)?)$/iu;
const vpNounVerbRe =
  /^(?:work|design|architect|plan|build|code|start|launch|found|scale|research|study|support|partner|travel|focus|target|lead|volunteer|contract|tutor|coach|blog|podcast|stream|trade|practice|offer|host|play|farm|rest|charge|bill|film|record|edit|hack|leave|commute|care|value|move|step|walk|stop|aim|help|rent|craft|deploy|direct|patent|test|monitor|review|audit|benchmark|profile|document|measure|instrument)$/iu;
const liveLeadDegExpr =
  '(?:(?:just|right|well|very|quite|pretty|fairly|rather|so|too|almost|nearly|mostly|mainly|largely|partly|halfway|partway|way|far|strictly|solely|exclusively|entirely|completely|totally|even|still|now|already|back)\\s+){0,2}';
const liveIntransFollowRe = new RegExp(
  String.raw`^${liveLeadDegExpr}(?:(?:in|on|at|up|down|out)(?!-)\b|off(?:-grid\b|(?!-)\b)|near(?:er|by)?\b|by\b|with(?:out)?\b|from\b|outside\b|inside\b|within\b|under\b|over\b|above\b|below\b|beyond\b|through(?:out)?\b|across\b|around\b|along\b|beside\b|between\b|behind\b|past\b|toward(?:s)?\b|into\b|onto\b|for\b|as\b|like\b|where\b|well\b|better\b|longer\b|more\b|less\b|simply\b|frugally\b|comfortably\b|quietly\b|freely\b|cheaply\b|lightly\b|modestly\b|peacefully\b|happily\b|abroad\b|overseas\b|globally\b|locally\b|here\b|there\b|somewhere\b|anywhere\b|elsewhere\b|nowhere\b|downtown\b|uptown\b|stateside\b|north\b|south\b|east\b|west\b|indoors\b|outdoors\b|offshore\b|onshore\b|year-round\b|alone\b|apart\b|solo\b|together\b|life\b|close(?:r)?(?=$|[.,!?;)\]\n]|\s+(?:to|by|in|at|near|together|and|or)\b)|next(?=\s+(?:to|door)\b)|(?:far(?:ther)?|further)(?=$|[.,!?;)\]\n]|\s+(?:from|away|off|out|north|south|east|west|and|or)\b)|away(?=$|[.,!?;)\]\n]|\s+(?:from|in|at|and|or)\b)|free(?=$|[.,!?;)\]\n]|\s+(?:of|from|in|at|and|or)\b)|[a-z]{2,}-free(?=$|[.,!?;)\]\n]|\s+(?:in|on|at|with|without|near|by|off|outside|inside|abroad|and|or)\b)|(?:(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|a\s+(?:few|couple(?:\s+of)?)|several|half\s+an?|an?)\s+)?(?:minutes?|mins?|hours?|hrs?|miles?|km|kilometers?|blocks?|steps?|doors?|floors?|stops?)\s+(?:from|away|off|outside|down|up|past|near|east|west|north|south)\b|(?:paycheck\s+to\s+paycheck|hand\s+to\s+mouth|(?:day|week|month|year|season|coast|place|city)\s+to\s+(?:day|week|month|year|season|coast|place|city))\b|home(?=$|[.,!?;)\]\n]|\s+(?:in|with|near|alone|and|or)\b))`,
  'iu',
);
const vpActivePastRe =
  /^(?:worked|contributed|focused|planned|designed|lived|stayed|moved|started|launched|retired|consulted|freelanced|volunteered|invested|traveled|commuted|relocated|continued|decided|opted|aimed|intended|hoped|tried|preferred|wanted|liked|loved|enjoyed|hated|disliked|avoided|skipped|pursued|explored|bootstrapped|monetized|published|learned|helped|served|delivered|collaborated|solved|tackled|homesteaded|tinkered|moonlighted|coasted|decompressed|managed|created|developed|maintained|operated|owned|expanded|scaled|architected|coded|shipped|mentored|advised|supported|partnered|researched|studied|contracted|automated|optimi[sz]ed|deployed|debugged|prioriti[sz]ed|valued|needed|cared|picked|joined|applied|hosted|played|traded|practiced|offered|tutored|coached|blogged|podcasted|streamed|earned|charged|billed|rented|crafted|cooked|brewed|filmed|recorded|edited|produced|directed|performed|composed|invented|patented|baked|painted|farmed|sailed|hacked)$/iu;
const vpActivePastCompRe =
  /^(?:(?:my|our|myself|ourselves|your|his|her|their|a|an|the)\b|(?:remotely|independently|solo|directly|privately|freelance|abroad|overseas|early)\b|on\s+(?:my|our|open|side|solo|independent|personal)\b|to\s+open\s+source\b|from\s+(?:home|anywhere|abroad|overseas|my|our)\b|for\s+(?:myself|ourselves|clients?|founders?|startups?|nonprofits?)\b|with\s+(?:clients?|founders?|peers?|startups?)\b)/iu;
const nonVpLeadRe =
  /^(?:a|an|the|this|that|these|those|my|our|your|his|her|its|their|some|any|all|every|each|no|none|zero|few|several|many|much|more|most|less|least|other|another|such|quite|half|what|rather|both|double|triple|with|without|for|from|in|on|at|by|of|to|about|after|before|under|over|above|below|between|among|through|during|despite|beyond|near|toward|towards|into|onto|upon|against|across|along|around|behind|beside|besides|inside|outside|within|per|via|plus|minus|like|unlike|than|as|strict|rigid|mandatory|compulsory|required|forced|unpaid|paid|long|short|heavy|light|poor|bad|good|high|low|hard|soft|full|part|open|close|closed|free|slow|quick|fast|big|small|large|tiny|huge|new|old|weak|strong|flat|deep|wide|broad|narrow|tight|loose|harsh|tough|rough|raw|bare|pure|true|real|fake|false|late|early|daily|weekly|monthly|yearly|annual|weekend|night|evening|morning|office|remote|hybrid|onsite|home|work|shift|dress|bonus|salary|equity|pay|wage|pto|rto|hr|access|return|path|paths|barrier|barriers|subject|prone|key|blind|eager|bound|exempt|non|minimal|maximal|extra|excess|overtime|travel|commute|bureaucracy|politics|culture|hours|rules|policies|mandates|shifts|rotations|requirements|restrictions|expectations|accommodations|flexibility|autonomy|micromanagement|surveillance|monitoring|tracking|layoffs|freezes|cuts|penalties|fees|fines|quotas|targets|deadlines|meetings|standups|emails|calls|pager|oncall|burnout|stress|drama|chaos|red|tape|toxic|legacy|bloated|stale|broken|clunky|messy|noisy|busy|heavyweight|topdown)$/iu;
const nonVpSuffixRe =
  /(?:ed|ing|tions?|sions?|ments?|it(?:y|ies)|ness|ances?|ences?|ory|ary|(?:at|it|ct|ss|ns|rs|nt|pt|st|lt)ive|ous|ful|less|able|ible|ic|al|ly|ant|ent|ile|ism|ist|ship|hood|dom|age|ure|ery)$/iu;
const pluralEndRe = /(?:[^su]s|ses|xes|zes|ches|shes)$/iu;
const vpInfVerbRe =
  /^to\s+(?:be|stay|remain|keep|work|build|run|live|go|do|make|take|get|have|find|start|launch|grow|scale|create|develop|design|write|code|ship|focus|pursue|explore|learn|study|teach|mentor|advise|consult|freelance|invest|travel|retire|volunteer|bootstrap|contribute|collaborate|partner|own|lead|manage|operate|support|serve|help|solve|move|relocate|continue|enjoy|earn|trade|practice|offer|host|play|bake|paint|farm|sail|homestead|tinker|moonlight|coast|rest|decompress)\b/iu;
const vpCompFollowRe =
  /^(?:(?:my|our|myself|ourselves|your|his|her|their|a|an|the)\b|(?:early|solo|freelance|full-?time|part-?time)(?=$|[.,!?;)\]\n]|\s+(?:in|on|at|for|from|with|without|as|near|by|off|outside|inside|and|or)\b)|(?:independently|remotely|directly|privately|abroad|overseas|locally|globally|exclusively|purely|strictly|forever|indefinitely|back|away|out|around|through|along|ahead|forward|onward|together|instead|now|today|here|there|from)\b|(?!(?:early|family|daily|weekly|monthly|yearly|hourly|quarterly|annually|nightly|biweekly|bimonthly|friendly|costly|timely|orderly|likely|unlikely|lively|deadly|lovely|lonely|ugly|silly|only|supply|assembly|apply|reply|rely|july|ally|rally|bully|jelly|belly|folly|tally|holy|poly|monopoly)\b)[a-z]{3,}ly\b|(?:on|in|into|with|for|at|about|over|across|through)\s+(?:my|our|the|a|an|open|side|solo|independent|personal|client|private|nonprofit|local|remote|freelance|advisory|consulting|engineering|software|hardware|creative|research|teaching|community|volunteer|startup|agency|agencies|founders?|clients?|peers?|friends?|family|fun|myself|ourselves)\b)/iu;

const isNonVpWord = (w1: string): boolean =>
  /[\d'-]/u.test(w1) || nonVpLeadRe.test(w1) || nonVpSuffixRe.test(w1) || pluralEndRe.test(w1);

function isCoordinatedVp(afterCoord: string): boolean {
  const s = afterCoord.replace(vpLeadAdvRe, '');
  if (vpCompoundNounRe.test(s)) {
    return false;
  }
  const m = /^([a-z'’-]+)(?:(?:\s+(.*))|[.,!?;)\]\n]*)$/iu.exec(s);
  const w1 = m?.[1];
  if (!w1) {
    return false;
  }
  const rest = (m[2] ?? '').trim();
  if (vpUnambiguousVerbRe.test(w1)) {
    return true;
  }
  if (/^live$/iu.test(w1)) {
    return (
      rest !== '' &&
      (vpInfVerbRe.test(rest) || vpCompFollowRe.test(rest) || liveIntransFollowRe.test(rest))
    );
  }
  if (vpNounVerbRe.test(w1)) {
    return (
      rest !== '' &&
      (vpInfVerbRe.test(rest) || vpCompFollowRe.test(rest) || !policyObjNounRe.test(rest))
    );
  }
  if (vpActivePastRe.test(w1)) {
    return vpInfVerbRe.test(rest) || vpActivePastCompRe.test(rest);
  }
  return !isNonVpWord(w1) && (vpInfVerbRe.test(rest) || vpCompFollowRe.test(rest));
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
