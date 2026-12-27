/**
 * Generic entity head noun qualification and universal-exception clause continuation
 * helpers for interview prep polarity validation.
 */

const prepCmpNumTail =
  '(?:(?:(?:about|around|approx\\.?|approximately|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)\\s+|[~≈∼≃≅]\\s*){0,6})(?:(?:negative|minus)\\s+(?:[$€£¥]\\s*)?|[-+−$€£¥]\\s*(?:[$€£¥+−-]\\s*)?)?\\d';
const prepExceedTail = String.raw`(?:ever\s+)?(?:to\s+)?exceed(?:s|ed|ing)?\s+${prepCmpNumTail}`;
export const prepCmpNegGuard = String.raw`(?!\s+(?:(?:more|less|fewer|greater|higher|lower)\s+than\s+${prepCmpNumTail}|${prepExceedTail}))`;
export const prepExceedNegGuard = String.raw`(?!\s+${prepExceedTail})`;

export const genericEntityHeadRe =
  /^(?:compan(?:y|ies)|startups?|firms?|orgs?|organizations?|enterprises?|employers?|business(?:es)?|teams?|roles?|jobs?|positions?|workplaces?|cultures?|environments?|agenc(?:y|ies)|consultanc(?:y|ies)|projects?|systems?|products?|services?|clients?|customers?|markets?|industr(?:y|ies)|interviews?|meetings?|calls?|visits?|sessions?|rounds?|loops?|contracts?|shifts?|schedules?)$/iu;

const prepCompoundNormRe =
  /\b(?:(on|off)[\s\u2010\u2011-]+(site|call|line|prem(?:ise)?|campus|shore|grid|duty|stage)|(in|out(?:\s+of)?)[\s\u2010\u2011-]+(office|house|person|network|scope|bounds?|band)|(up|out)[\s\u2010\u2011-]+(front))\b/giu;

/** Normalizes directional/locative preposition compounds so spaced and hyphenated forms match. */
export const normalizePrepCompounds = (text: string): string =>
  text.replaceAll(prepCompoundNormRe, (m) =>
    m.toLowerCase().replaceAll(/[\s\u2010\u2011]+/gu, '-'),
  );

export const prepCompoundStemRe =
  /^(?:(?:on|off)-(?:sit|site|call|lin|line|prem|premis|premise|campu|campus|shor|shore|grid|duti|duty|stag|stage)|(?:in|out(?:-of)?)-(?:offic|office|hous|house|person|network|scop|scope|bound|bounds|band)|(?:up|out)-front)$/iu;

const nonSpecificModRe =
  /^(?:all|any|every|each|some|no|none|zero|such|single|entire|whole|other|another|few|several|various|certain|remaining|additional|further|more|extra|actual|real|possible|potential|available|existing|new|current|future|upcoming|next|open|active|individual|separate|specific|particular|given|those|these|that|this|the|my|our|their|your|its)$/iu;
const univModExpr =
  '(?:given|single|other|possible|conceivable|imaginable|foreseeable|such|real|actual|plausible|thinkable|reasonable|potential|further|additional|known)';
const exceptLeadWithRe =
  /^\s*with(?:\s+[a-z'’\u2010\u2011-]+,?){0,3}\s+(?:no|zero|0|not\s+(?:a(?:\s+single)?|one|even\s+(?:a(?:\s+single)?|one)|any))\s+(?:[a-z'’\u2010\u2011-]+\s+){0,2}(?:exceptions?|exemptions?|exclusions?|caveats?|reservations?|carve[-\u2010\u2011]?outs?|ifs?(?:\s+(?:ands?\s+)?or\s+buts?)?)\b/iu;
const exceptLeadWithoutRe =
  /^\s*without(?:\s+[a-z'’\u2010\u2011-]+,?){0,4}\s+(?:exceptions?|exemptions?|exclusions?|caveats?|reservations?|carve[-\u2010\u2011]?outs?|hesitation|fail|doubt|question)\b/iu;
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
  "(?:(?!(?:to|and|or|but|for|with|without|from|in|on|at|by|of|into|my|our|the|a|an|this|that|these|those|your|his|her|their|some|any|no|every|each)\\b)[a-z'’\\u2010\\u2011-]+\\s+){0,2}";
const policyObjNounRe = new RegExp(
  String.raw`^(?:(?:and|or)\s+)?${policyModPrefix}(?:hours?|polic(?:y|ies)|rules?|regulations?|restrictions?|constraints?|limitations?|limits?|requirements?|mandates?|expectations?|conditions?|arrangements?|agreements?|contracts?|clauses?|terms?|guidelines?|standards?|practices?|conventions?|norms?|process(?:es)?|procedures?|protocols?|checklists?|templates?|critiques?|approvals?|sign[-\u2010\u2011]?offs?|gates?|freezes?|committees?|boards?|councils?|panels?|tiers?|levels?|bands?|caps?|quotas?|targets?|audits?|reviews?|inspections?|checks?|reports?|rotations?|shifts?|schedules?|days?|nights?|weekends?|holidays?|vacations?|leaves?|breaks?|periods?|blocks?|slots?|windows?|queues?|escalations?|on[-\u2010\u2011]?calls?|pagers?|duties|obligations?|responsibilities|specs?|specifications?|docs?|documents?|documentation|manuals?|handbooks?|playbooks?|runbooks?|logs?|books?|guides?|letters?|deadlines?|timelines?|milestones?|deliverables?|budgets?|allowances?|stipends?|subsidies|rates?|fees?|fines?|penalties|deductions?|cuts?|layoffs?|benefits?|perks?|compensation|pay|salary|salaries|wages?|equity|bonuses?|pto|rto|office|commutes?|travel|attendance|presence|visibility|monitoring|surveillance|tracking|metrics?|kpis?|bureaucracy|politics|meetings?|stand[-\u2010\u2011]?ups?|calls?|emails?|work|culture|environments?|loads?|places?|flexibility|autonomy|accommodations?|support|care|rights?|permissions?|access|ownership|controls?|oversight|governance|compliance|security|privacy|secrets?|bans?|blocks?|locks?|overtime|coding|interviews?|interviewing|screens?|screening|exercises?|challenges?|assessments?|exams?|rounds?|loops?|sessions?|assignments?|whiteboarding|evaluations?|rubrics?|scores?|scoring|ratings?|rankings?|calibration|pips?|syncs?|check[-\u2010\u2011]?ins?|sprints?|pair(?:ing)?|debugging|troubleshooting|workshops?|retros?|retrospectives?|ceremonies|off[-\u2010\u2011]?sites?|bootcamps?|hackathons?|clinics?|seminars?|webinars?|tutorials?|demos?|demonstrations?|presentations?|pitch(?:es)?|walkthroughs?|showcases?|town[-\u2010\u2011]?halls?|all[-\u2010\u2011]?hands|brown[-\u2010\u2011]?bags?|lunch[-\u2010\u2011]?and[-\u2010\u2011]?learns?|trainings?|courses?|orientations?|onboardings?|failures?|outages?|incidents?|breakages?|regressions?|bottlenecks?|delays?|slowdowns?|downtime|flakes?|flakiness|errors?|bugs?|defects?|issues?|warnings?|crash(?:es)?|panics?|hangs?|stalls?|timeouts?|backlogs?|debt|bloat|churn|overhead|friction|toil|latenc(?:y|ies)|wait[-\u2010\u2011]?times?|times?)${npEndLookahead}`,
  'iu',
);
const coordPolicyObjNounRe = new RegExp(
  String.raw`^(?:and|or)\s+${policyModPrefix}(?:automation|dashboards?|notes?|pipelines?|workflows?|tooling|tools?|scripts?|systems?|infra(?:structure)?|configs?|configurations?|artifacts?|packages?|bundles?|releases?|deployments?|rollouts?|builds?|tests?|suites?|checks?|jobs?|tasks?|stages?|steps?|envs?|environments?)${npEndLookahead}`,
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
const liveLeadModRe =
  /^(?:just|right|well|very|quite|pretty|fairly|rather|so|too|only|chiefly|especially|particularly|roughly|approximately|almost|nearly|mostly|mainly|largely|partly|halfway|partway|way|far|strictly|solely|exclusively|entirely|completely|totally|even|still|now|already|back)\s+/iu;
const liveMannerAtomRe =
  /^(?:(?:on|off)[\s\u2010-\u2013-]+(?:site|campus|grid)|(?:in|out(?:[\s\u2010-\u2013-]+of)?)[\s\u2010-\u2013-]+(?:town|state|country)|alone|apart|together|solo|(?:full|part)[\s\u2010-\u2013-]?time|freelance|independently|remotely|privately|permanently|temporarily|seasonally|locally|globally|happily|quietly|simply|freely|comfortably|frugally|modestly|peacefully|lightly|cheaply|year[\s\u2010-\u2013-]+round|abroad|overseas|indoors|outdoors|offshore|onshore|stateside|downtown|uptown|here|there|somewhere|anywhere|elsewhere|nowhere|[a-z]{2,}[-\u2010-\u2013]+free|(?:rent|debt|tax|care|stress|trouble|worry|hassle|commute|car|sugar|gluten|alcohol|smoke|drug|meat|dairy|guilt|pain|risk|error|bug|drama|clutter|expense|fee|cost|mortgage)\s+free)(?=$|[.,!?;)\]\n\s])/iu;
const livePureLocAdvRe =
  /^(?:abroad|here|there|somewhere|anywhere|elsewhere|nowhere|indoors|outdoors|alone|apart|together)(?![-\u2010-\u2013])\b/iu;
const liveDetObjRe = /^(?:my|our|myself|ourselves|your|his|her|their|a|an|the)\b/iu;
const liveAdvAtomRe =
  /^(?!(?:early|family|daily|weekly|monthly|yearly|hourly|quarterly|annually|nightly|biweekly|bimonthly|friendly|costly|timely|orderly|likely|unlikely|lively|deadly|lovely|lonely|ugly|silly|only|supply|assembly|apply|reply|rely|july|ally|rally|bully|jelly|belly|folly|tally|holy|poly|monopoly|strictly|solely|exclusively|entirely|completely|totally|mostly|mainly|largely|partly|fairly|nearly|already)\b)[a-z]{3,}ly(?=$|[.,!?;)\]\n\s])/iu;
const distApproxPrefix =
  '(?:(?:about|around|approx\\.?|approximately|roughly|nearly|almost|over|under|at\\s+least|at\\s+most|more\\s+than|less\\s+than)\\s+)?';
const distSmallExpr =
  '(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\\u2010-\\u2013\\s]+(?:one|two|three|four|five|six|seven|eight|nine))?|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|one|two|three|four|five|six|seven|eight|nine)';
const distNumExpr = `${distApproxPrefix}(?:\\d+(?:[.,]\\d+)?|(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a(?:\\s+few)?|few|several|many)\\s+)?(?:hundreds?|thousands?|dozens?)(?:\\s+of|(?:\\s+and)?\\s+${distSmallExpr})?|${distSmallExpr}|a\\s+(?:few|couple(?:\\s+of)?|dozen|hundred)|few|several|many|half\\s+an?|an?)`;
const livePeriodUnit =
  '(?:years?|months?|weeks?|biweeks?|work[-\\u2010-\\u2013]?weeks?|days?|work[-\\u2010-\\u2013]?days?|hours?|nights?|week[-\\u2010-\\u2013]?nights?|times?|seasons?|summers?|winters?|springs?|falls?|autumns?|week[-\\u2010-\\u2013]?ends?|week[-\\u2010-\\u2013]?days?|quarters?|semesters?|trimesters?|(?:pay|payroll|billing)[-\\u2010-\\u2013\\s]*(?:periods?|cycles?)|decades?|fortnights?|life)';
const liveOrdExpr =
  '(?:other|single|(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[-\\u2010-\\u2013\\s]+)?(?:second|third|fourth|fifth|sixth|seventh|eighth|ninth)|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|\\d+(?:st|nd|rd|th))';
const liveDayOrdExpr =
  '(?:first|(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[-\\u2010-\\u2013\\s]+)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth|\\d+(?:st|nd|rd|th))';
const liveDurUnitExpr =
  '(?:days?|work[-\\u2010-\\u2013]?days?|week[-\\u2010-\\u2013]?days?|week[-\\u2010-\\u2013]?ends?|week[-\\u2010-\\u2013]?nights?|work[-\\u2010-\\u2013]?weeks?|weeks?|biweeks?|months?|years?|hours?|nights?|seasons?|summers?|winters?|springs?|falls?|autumns?|weekends?|weekdays?|quarters?|decades?|fortnights?|semesters?|trimesters?|(?:pay|payroll|billing)[-\\u2010-\\u2013\\s]*(?:periods?|cycles?))';
const liveTimeModExpr =
  '(?:calendar|fiscal|financial|trading|daily|weekly|bi[-\\u2010-\\u2013]?weekly|bi[-\\u2010-\\u2013]?monthly|semi[-\\u2010-\\u2013]?monthly|semi[-\\u2010-\\u2013]?weekly|bi[-\\u2010-\\u2013]?yearly|semi[-\\u2010-\\u2013]?yearly|monthly|quarterly|annual|yearly|semi[-\\u2010-\\u2013]?annual|bi[-\\u2010-\\u2013]?annual|academic|school|tax|work(?:ing)?|business|current|coming|next|following|upcoming|new|entire|whole|full|given|single|typical|average|normal|regular|standard|consecutive|remaining|more|extra|additional|further|other|first|second|third|fourth|last|final|past|recent|prior|previous|early|mid|late)';
const liveCalendarExpr =
  '(?:(?:january|jan\\.?|february|feb\\.?|march|mar\\.?|april|apr\\.?|may|june|jun\\.?|july|jul\\.?|august|aug\\.?|september|sept?\\.?|october|oct\\.?|november|nov\\.?|december|dec\\.?)(?:\\s+(?:19|20)\\d{2})?|(?:19|20)\\d{2}|q[1-4](?:\\s+(?:19|20)?\\d{2})?|h[12](?:\\s+(?:19|20)?\\d{2})?|fy\\s*\\d{2,4})';
const liveTailPrepConjExpr =
  'in|on|at|for|from|with|without|as|while|until|till|til|since|near|by|off|outside|inside|during|throughout|through|thru|over|across|after|before|between|around|beyond|past|except(?:ing)?|excluding|barring|save|minus|including|besides|despite|versus|vs\\.?|via|toward(?:s)?|into|onto|upon|above|below|under|beneath|underneath|behind|beside|among(?:st)?|against|along(?:side)?|within|notwithstanding|unlike|like|than|regardless|other\\s+than|apart\\s+from|aside\\s+from|instead\\s+of|rather\\s+than|as\\s+well\\s+as|along\\s+with|not\\s+(?:counting|including)|where(?:ver)?|when(?:ever)?|however|and|or|but|so|yet|if|unless|because|though|although|even\\s+(?:if|when|though)';
const liveDurPartLeadAdv =
  '(?:(?:evenly|equally|roughly|mostly|partly|alternately|immediately|shortly|right|just|about|around|approximately|nearly|almost|strictly|cleanly|fairly|directly|out|up|down|[a-z]{3,}ly)\\s+){0,2}';
const liveDurPartMonth =
  '(?:january|jan\\.?|february|feb\\.?|march|mar\\.?|april|apr\\.?|may|june|jun\\.?|july|jul\\.?|august|aug\\.?|september|sept?\\.?|october|oct\\.?|november|nov\\.?|december|dec\\.?)';
const liveDurPartSeason = '(?:spring|summer|fall|autumn|winter)';
const liveDurPartWeekday =
  '(?:monday|mon\\.?|tuesday|tues?\\.?|wednesday|wed\\.?|thursday|thurs?\\.?|friday|fri\\.?|saturday|sat\\.?|sunday|sun\\.?)';
const liveDurCountMod = `(?:\\d+|${distSmallExpr}|couple(?:\\s+of)?|few|several)`;
const liveDurOrdMod =
  '(?:business|work(?:ing)?|trading|market|calendar|fiscal|financial|daily|weekly|bi[-\\u2010-\\u2013]?weekly|bi[-\\u2010-\\u2013]?monthly|semi[-\\u2010-\\u2013]?monthly|semi[-\\u2010-\\u2013]?weekly|bi[-\\u2010-\\u2013]?yearly|semi[-\\u2010-\\u2013]?yearly|monthly|quarterly|annual|yearly|semi[-\\u2010-\\u2013]?annual|bi[-\\u2010-\\u2013]?annual|academic|school|tax|billing|payroll|pay|office|bank(?:ing)?|week|full|whole|entire|complete|partial|half|consecutive|remaining|new|open|regular|normal|standard|typical|early|mid|late|active|scheduled|paid|unpaid|official|actual|initial|opening|closing|more|extra|additional|further|other|solid|straight|unbroken|uninterrupted|running|continuous|back[-\\u2010-\\u2013]to[-\\u2010-\\u2013]back|short|long|brief|extended)';
const liveDurTimeMod = `(?:${liveDurOrdMod}|following|next|coming|upcoming|current|prior|previous|past|recent)`;
const liveDurPartSpan = `(?:(?:about|around|roughly|nearly|almost|over|under|at\\s+least|at\\s+most)\\s+)?(?:\\d+|${distSmallExpr}|a\\s+(?:few|couple(?:\\s+of)?)|few|several|half\\s+an?|an?)(?:\\s+${liveDurOrdMod}){0,2}\\s+${liveDurUnitExpr}`;
const liveDurTimeNoun = `(?:days?|work[-\\u2010-\\u2013]?days?|week[-\\u2010-\\u2013]?days?|week[-\\u2010-\\u2013]?ends?|week[-\\u2010-\\u2013]?nights?|work[-\\u2010-\\u2013]?weeks?|weeks?|biweeks?|fortnights?|months?|quarters?|years?|decades?|semesters?|trimesters?|seasons?|(?:pay|payroll|billing)[-\\u2010-\\u2013\\s]*(?:periods?|cycles?)|mornings?|afternoons?|evenings?|nights?|half(?=\\s+of\\b)|q[1-4]|h[12]|fy\\s*\\d{2,4}|(?:19|20)\\d{2}|${liveDurPartSeason}|${liveDurPartMonth}|${liveDurPartWeekday})`;
const liveDurParticipleExpr = `(?:starting|beginning|ending|commencing|lasting|spanning|stretching|extending|continuing|effective|split|divided|spread|broken|spaced)\\s+${liveDurPartLeadAdv}(?:${liveDurPartSpan}|in|on|at|from|by|to|through|thru|until|till|after|before|between|among(?:st)?|throughout|across|over|into|around|this|next|last|every|each|today|tomorrow|tonight|now|immediately|shortly|soon|asap|the\\s+(?:(?:very\\s+)?(?:${liveDayOrdExpr}|last|final)(?:(?:\\s+(?:${liveDurCountMod}|${liveDurOrdMod})){0,3}\\s+${liveDurTimeNoun}|\\s+of\\s+(?:(?:this|next|last|the|each|every)\\s+)?(?:${liveDurTimeMod}\\s+){0,2}${liveDurTimeNoun}|(?=$|[.,!?;:\\)\\]\\n]|\\s+(?:in|on|at|for|from|to|through|until|till|after|before|and|or|but)\\b))|(?:end|start|beginning|middle|close)(?:\\s+of\\s+(?:(?:this|next|last|the|each|every)\\s+)?(?:${liveDurTimeMod}\\s+){0,2}${liveDurTimeNoun}|(?=$|[.,!?;:\\)\\]\\n]))|(?:${liveDurTimeMod}\\s+){0,3}${liveDurTimeNoun})|(?:early|mid|late)(?:[-\\u2010-\\u2013\\s]+(?:${liveDurPartSeason}|${liveDurPartMonth}|q[1-4]|h[12]|fy\\s*\\d{2,4}|(?:19|20)\\d{2}))?|${liveDurPartWeekday}|${liveDurPartSeason}|${liveDurPartMonth}|q[1-4]|h[12]|fy\\s*\\d{2,4}|\\d{4}[-\\u2010-\\u2013/.]\\d{1,2}(?:[-\\u2010-\\u2013/.]\\d{1,2})?|\\d{1,2}[-\\u2010-\\u2013/.]\\d{1,2}(?:[-\\u2010-\\u2013/.]\\d{2,4})?|(?:19|20)\\d{2}|\\d{1,2}(?:st|nd|rd|th)?(?=\\s+(?:${liveDurPartMonth}|of\\s+(?:${liveDurPartMonth}|(?:this|next|last|the)\\s+month))\\b|$|[.,!?;:\\)\\]\\n]))`;
const liveTimeRefEnd = `(?=$|[.,!?;:\\)\\]\\n]|\\s+(?:${liveTailPrepConjExpr}|${liveDurParticipleExpr}|to|per|straight|minimum|min|maximum|max|non[-\\u2010-\\u2013]?stop|total|altogether|combined|apiece|plus)(?![-\\u2010-\\u2013'’])\\b)(?![-\\u2010-\\u2013'’])`;
const liveTimeRefExpr = `(?:(?:the|a|an|every|each|any|my|our|this|that|next|last)\\s+)?(?:(?:${liveTimeModExpr})\\s+){0,2}(?:(?:${distNumExpr}\\s+)?${livePeriodUnit}|${liveCalendarExpr})${liveTimeRefEnd}`;
const liveOfPeriodExpr = `of\\s+${liveTimeRefExpr}`;
const liveDurFollowExpr = `(?:${liveTailPrepConjExpr}|${liveDurParticipleExpr}|per|a|an|every|each|out\\s+of|daily|weekly|monthly|yearly|annually|quarterly|bi[-\\u2010-\\u2013]?weekly|bi[-\\u2010-\\u2013]?monthly|semi[-\\u2010-\\u2013]?monthly|semi[-\\u2010-\\u2013]?weekly|hourly|nightly|seasonally|straight|non[-\\u2010-\\u2013]?stop|minimum|min|maximum|max|consecutive(?:ly)?|continuously|running|total|altogether|combined|apiece|plus|flat|solid|back[-\\u2010-\\u2013\\s]+to[-\\u2010-\\u2013\\s]+back|unbroken|uninterrupted|or\\s+(?:more|less|so|longer|shorter|better))`;
const liveMannerStopRe = new RegExp(
  String.raw`^(?:$|[.,!?;)\]\n]|(?:${liveTailPrepConjExpr}|${liveDurParticipleExpr}|now|today|forever|indefinitely|year[\s\u2010-\u2013-]+round)(?![-\u2010-\u2013])\b|(?:all|most|half|part|much|some|every(?:\s+(?:${liveOrdExpr}|${distNumExpr}))?|each)(?:\s+of)?(?:\s+(?:the|a|an|each|every|my|our|this|that|next|last))?\s+(?:(?:${liveTimeModExpr})\s+){0,2}${livePeriodUnit}(?![-\u2010-\u2013'’])\b(?!\s+of\s+(?!${liveTimeRefExpr}))|${distNumExpr}\s+(?:(?:${liveTimeModExpr})\s+){0,2}${liveDurUnitExpr}(?=$|[.,!?;)\]\n]|\s+${liveOfPeriodExpr}|\s+${liveDurFollowExpr}(?![-\u2010-\u2013])\b)|(?:once|twice|(?:${distNumExpr}\s+)?(?:(?:${liveTimeModExpr})\s+){0,2}${liveDurUnitExpr}|(?:${distNumExpr}\s+)?times?)(?:\s+${liveOfPeriodExpr}|\s+(?:a|per|every|each|out\s+of(?:\s+(?:the|every|each))?|daily|weekly|monthly|yearly|annually|quarterly|biweekly|bimonthly|hourly|nightly|seasonally|straight|in\s+a\s+row|at\s+a\s+time)(?![-\u2010-\u2013])\b))`,
  'iu',
);
const liveMannerEnd =
  '(?=$|[.,!?;)\\]\\n]|\\s+(?:in|on|at|for|from|with|without|as|while|until|since|near|by|off|outside|inside|abroad|overseas|here|there|downtown|now|today|forever|indefinitely|where(?:ver)?(?![-\\u2010-\\u2013])|whenever(?![-\\u2010-\\u2013])|however(?![-\\u2010-\\u2013])|and|or)\\b)';
const liveIntransFollowRe = new RegExp(
  String.raw`^(?:(?:in|on|at|up|down|out)(?![-\u2010-\u2013])\b|(?:on|off)[-\u2010-\u2013](?:site|campus|grid)${liveMannerEnd}|off(?:[-\u2010-\u2013]grid\b|(?![-\u2010-\u2013])\b)|(?:near(?:er|by)?|by|with(?:out)?|from|outside|inside|within|under|over|above|below|beyond|through(?:out)?|across|around|along|beside|between|behind|past|toward(?:s)?|into|onto|for|as|like|where(?:ver)?|whenever|however)(?![-\u2010-\u2013])\b|(?:well|better|longer|more|less|simply|frugally|comfortably|quietly|freely|cheaply|lightly|modestly|peacefully|happily)${liveMannerEnd}|(?:abroad|overseas|globally|locally|here|there|somewhere|anywhere|elsewhere|nowhere|downtown|uptown|stateside|indoors|outdoors|offshore|onshore)${liveMannerEnd}|(?:north|south|east|west)(?=$|[.,!?;)\]\n]|\s+(?:of|in|at|from|near|and|or)\b)|year[\s\u2010-\u2013-]+round\b|(?:alone|apart|together|solo|(?:full|part)[-\u2010-\u2013\s]?time|freelance)${liveMannerEnd}|life\b|close(?:r)?(?=$|[.,!?;)\]\n]|\s+(?:to|by|in|at|near|together|and|or)\b)|next(?=\s+(?:to|door)\b)|(?:far(?:ther)?|further)(?=$|[.,!?;)\]\n]|\s+(?:from|away|off|out|north|south|east|west|and|or)\b)|away(?=$|[.,!?;)\]\n]|\s+(?:from|in|at|and|or)\b)|free(?=$|[.,!?;)\]\n]|\s+(?:of|from|in|at|and|or)\b)|[a-z]{2,}[-\u2010-\u2013\s]+free${liveMannerEnd}|(?:${distNumExpr}\s+)?(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|days?|miles?|km|kilometers?|kilometres?|meters?|metres?|yards?|feet|blocks?|steps?|doors?|floors?|stops?|streets?|houses?|towns?|cities|states?|countries|timezones?|time\s+zones?)\s+(?:from|away(?:\s+from)?|off|outside|down|up|past|near|east|west|north|south)\b|(?:paycheck\s+to\s+paycheck|hand\s+to\s+mouth|(?:day|week|month|year|season|coast|place|city)\s+to\s+(?:day|week|month|year|season|coast|place|city))\b|home(?=$|[.,!?;)\]\n]|\s+(?:in|with|near|alone|and|or)\b))`,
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
  /^(?:(?:my|our|myself|ourselves|your|his|her|their|a|an|the)\b|(?:early|solo|freelance|(?:full|part)[\s\u2010\u2011-]?time)(?=$|[.,!?;)\]\n]|\s+(?:in|on|at|for|from|with|without|as|near|by|off|outside|inside|and|or)\b)|(?:independently|remotely|directly|privately|abroad|overseas|locally|globally|exclusively|purely|strictly|forever|indefinitely|back|away|out|around|through|along|ahead|forward|onward|together|instead|now|today|here|there|from)(?![-\u2010\u2011])\b|(?!(?:early|family|daily|weekly|monthly|yearly|hourly|quarterly|annually|nightly|biweekly|bimonthly|friendly|costly|timely|orderly|likely|unlikely|lively|deadly|lovely|lonely|ugly|silly|only|supply|assembly|apply|reply|rely|july|ally|rally|bully|jelly|belly|folly|tally|holy|poly|monopoly)\b)[a-z]{3,}ly(?![-\u2010\u2011])\b|(?:on|in|into|with|for|at|about|over|across|through)\s+(?:my|our|the|a|an|open|side|solo|independent|personal|client|private|nonprofit|local|remote|freelance|advisory|consulting|engineering|software|hardware|creative|research|teaching|community|volunteer|startup|agency|agencies|founders?|clients?|peers?|friends?|family|fun|myself|ourselves)\b)/iu;

const isNonVpWord = (w1: string): boolean =>
  /[\d'\u2010\u2011-]/u.test(w1) ||
  nonVpLeadRe.test(w1) ||
  nonVpSuffixRe.test(w1) ||
  pluralEndRe.test(w1);

const liveBareLeadRe =
  /^(?:strictly|solely|exclusively|entirely|completely|totally|mostly|mainly|largely|partly|halfway|partway|very|quite|pretty|fairly|rather|so|too|only|chiefly|especially|particularly|roughly|approximately|almost|nearly|just|right|way|far|even|still|now|already|back)[.,!?;)\]\n]*$/iu;

function isLiveVerbRest(rest: string): boolean {
  let cur = rest;
  let sawManner = false;
  for (let i = 0; i < 4 && cur !== ''; i += 1) {
    if (livePureLocAdvRe.test(cur)) {
      return true;
    }
    const atom = liveMannerAtomRe.exec(cur) ?? liveAdvAtomRe.exec(cur);
    if (atom) {
      sawManner = true;
      cur = cur.slice(atom[0].length).trimStart();
      continue;
    }
    const lead = liveLeadModRe.exec(cur);
    if (!lead) {
      break;
    }
    cur = cur.slice(lead[0].length);
  }
  if (sawManner && liveMannerStopRe.test(cur)) {
    return true;
  }
  return (
    cur !== '' &&
    !liveBareLeadRe.test(cur) &&
    (vpInfVerbRe.test(cur) || liveDetObjRe.test(cur) || liveIntransFollowRe.test(cur))
  );
}

function isCoordinatedVp(afterCoord: string): boolean {
  const s = afterCoord.replace(vpLeadAdvRe, '');
  if (vpCompoundNounRe.test(s)) {
    return false;
  }
  const m = /^([a-z'’\u2010\u2011-]+)(?:(?:\s+(.*))|[.,!?;)\]\n]*)$/iu.exec(s);
  const w1 = m?.[1];
  if (!w1) {
    return false;
  }
  const rest = (m[2] ?? '').trim();
  if (vpUnambiguousVerbRe.test(w1)) {
    return true;
  }
  if (/^live$/iu.test(w1)) {
    return isLiveVerbRest(rest);
  }
  if (vpNounVerbRe.test(w1)) {
    return (
      rest !== '' &&
      (vpInfVerbRe.test(rest) ||
        vpCompFollowRe.test(rest) ||
        (!policyObjNounRe.test(rest) && !coordPolicyObjNounRe.test(rest)))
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
    return clauseStopRe.test(slice) || isCoordVpSlice(slice);
  }
  return false;
}

const restoreRelPeriodRe =
  /\b(this|last|next|earlier|recent|first|second|third|fourth|final)(?:fiscal|calendar)?(?:quarter|year|month|week|half|sprint|cycle|term|period|season|semester|decade|fy|q[1-4]|h[12])\s+(?=(?:(?:fiscal|calendar)\s+)?(?:quarters?|years?|months?|weeks?|hal(?:f|ves)|sprints?|cycles?|terms?|periods?|seasons?|semesters?|decades?|fy|q[1-4]|h[12])\b)/giu;

const hasPrepRestrictivePostMod = (after: string): boolean => {
  const clean = after.replaceAll(restoreRelPeriodRe, '$1 ');
  const lead = exceptLeadWithRe.exec(clean) ?? exceptLeadWithoutRe.exec(clean);
  if (lead) {
    return !isPrepUniversalExceptTail(clean.slice(lead[0].length));
  }
  const ul = underLeadRe.exec(clean);
  return ul
    ? !isPrepUniversalExceptTail(clean.slice(ul[0].length), true)
    : plainRestrictivePostModRe.test(clean);
};
const prevWordRe = /([\p{L}\p{N}]+(?:[-\u2010\u2011][\p{L}\p{N}]+){0,6})\s*$/u;

/** Whether a generic head noun at `[start, end]` is narrowed by a specific pre- or post-modifier. */
export const isPrepQualifiedGenericHead = (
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
  return hasPre || hasPrepRestrictivePostMod(seg.slice(end));
};

const causalSoWordRe = /(?<!\b(?:so|not|never|no)\s+)\bso\b(?!\s+so\b)/giu;
const causalSoLeftBlockRe =
  /(?:['’](?:t|m|re|s|ve|ll|d)|\b(?:so|not|never|no|none|nothing|neither|nor|hardly|barely|scarcely|rarely|seldom|cannot|or|and|to|as|if|than|ever|only|just|even|still|quite|all|almost|nearly|really|truly|actually|less|more|too|very|in|on|at|for|from|with|without|by|of|into|onto|over|under|through|across|about|after|before|during|between|among|against|toward(?:s)?|around|near|beyond|past|per|via|like|unlike|despite))$/iu;
const causalSoCopulaEndRe =
  /\b(?:be|am|is|are|was|were|been|being|become(?:s|ing)?|became|feel(?:s|ing)?|felt|seem(?:s|ed|ing)?|appear(?:s|ed|ing)?|look(?:s|ed|ing)?|sound(?:s|ed|ing)?|taste(?:s|d|ing)?|smell(?:s|ed|t|ing)?|get(?:s|ting)?|got(?:ten)?|turn(?:s|ed|ing)?|stay(?:s|ed|ing)?|remain(?:s|ed|ing)?|prov(?:e|es|ed|en|ing)|keep(?:s|ing)?|kept|mak(?:e|es|ing)|made|render(?:s|ed|ing)?|leav(?:e|es|ing)|left|find(?:s|ing)?|found|consider(?:s|ed|ing)?|deem(?:s|ed|ing)?|act(?:s|ed|ing)?|behav(?:e|es|ed|ing))$/iu;
const causalSoDegComplRe = /^(?:[a-z0-9'’\u2010\u2011-]+\s+){1,4}(?:as\s+to|that)\b/iu;
const causalSoPronLeadRe = /^(?:i|we|they|he|she|it|there)\b/iu;
const causalSoIntransEndRe =
  /(?:\b(?:ris(?:e|es|en)|rose|fall(?:s|en)?|fell|surg(?:e|es|ed)|soar(?:s|ed)?|plummet(?:s|ed)?|fluctuat(?:e|es|ed)|deviat(?:e|es|ed)|drift(?:s|ed)?|creep(?:s)?|crept|peak(?:s|ed)?|converg(?:e|es|ed)|diverg(?:e|es|ed)|occur(?:s|red)?|happen(?:s|ed)?|persist(?:s|ed)?|regress(?:es|ed)?|rebound(?:s|ed)?|plateau(?:s|ed)?|ms|µs|us|ns|sec|secs|seconds?|min|mins|minutes?|hr|hrs|hours?|kb|mb|gb|tb|bps|kbps|mbps|gbps|rps|qps|tps|hz|sla|slo|today|yesterday|again|anymore|yet)|\d%?)$/iu;
const causalSoLabileEndRe =
  /\b(?:spik(?:e|es|ed)|crash(?:es|ed)?|fail(?:s|ed)?|stall(?:s|ed)?|hang(?:s)?|hung|degrad(?:e|es|ed)|worsen(?:s|ed)?|recover(?:s|ed)?|stabili[sz](?:e|es|ed)|var(?:y|ies|ied)|sink(?:s)?|sank|sunk|jump(?:s|ed)?|climb(?:s|ed)?|dip(?:s|ped)?|slip(?:s|ped)?|plung(?:e|es|ed)|tumbl(?:e|es|ed)|erod(?:e|es|ed)|flatten(?:s|ed)?|expir(?:e|es|ed)|succeed(?:s|ed)?|freez(?:e|es)|froze|frozen|drop(?:s|ped)?|shrink(?:s)?|shrank|shrunk|expand(?:s|ed)?|slow(?:s|ed)?|stop(?:s|ped)?|break(?:s)?|broke|broken)$/iu;
const causalSoAgentSubjRe =
  /(?:^|[,.;:!?\n]\s*)(?:i|we|you|they|he|she|someone|somebody|anyone|anybody|everyone|everybody|nobody|no\s+one|(?:(?:the|my|our|their|your|his|her|a|an|this|that|these|those|many|few|several|some|most|all|no|any|both|other|another)\s+)?(?:[a-z'’\u2010-\u2013-]+\s+){0,4}(?:teams?|teammates?|squads?|groups?|crews?|departments?|depts?|divisions?|units?|engineers?|devs?|developers?|programmers?|coders?|testers?|qas?|sres?|devops|managers?|leads?|leaders?|tech\s+leads?|directors?|vps?|executives?|ctos?|ceos?|founders?|co[-\u2010-\u2013]?founders?|recruiters?|compan(?:y|ies)|orgs?|organizations?|firms?|employers?|agencies?|vendors?|partners?|staff|personnel|people|folks|humans?|persons?|individuals?|colleagues?|coworkers?|co[-\u2010-\u2013]?workers?|peers?|users?|customers?|clients?|operators?|admins?|administrators?|analysts?|architects?|specialists?|consultants?|contractors?|freelancers?|interns?|designers?|researchers?|scientists?|writers?|editors?|authors?|owners?|maintainers?|contributors?|reviewers?|members?|employees?|candidates?|applicants?|interviewers?|workers?|students?|teachers?|mentors?|coaches?|advisors?|pms?))\b(?=(?:(?<!\b(?:client|user|customer|developer|engineer|admin|operator|programmer|coder|tester|designer|analyst))\s+(?:working|living|operating|employed|hired|based|located|stationed|assigned|embedded|placed|focused|trained|contracted|staffed|dedicated|speciali[sz](?:ing|ed)|rooted|situated|headquartered|serving|sitting|standing|running|coding|testing|building|deploying|managing|leading|supporting|maintaining|handling|monitoring|debugging|reviewing|reporting|writing|fixing|shipping|creating|designing|developing|implementing|migrating|refactoring|optimi[sz]ing|scaling|tuning|analy[sz]ing|investigating|triaging|auditing|benchmarking|profiling|tracing|logging|querying|configuring|provisioning|automating|integrating|collaborating|partnering|consulting|freelancing|traveling|travelling|commuting|residing|staying)\b|\s+(?:(?:and|or)\s+(?:i|we|you|they|he|she|the|my|our|their|your|[a-z'’\u2010-\u2013-]+)|(?:at|in|on|from|of|with|without|for|by|near|around|across|outside|inside|within|under|over|between|among|throughout|during|behind|beyond|per|via|who|whom|whose|that|here|there|abroad|overseas|remotely|locally|globally|nearby|responsible|involved|available|present|active|alone|together|themselves|ourselves|myself|yourself)|(?:online|offline|on[-\u2010-\u2013]?call|on[-\u2010-\u2013]?site|off[-\u2010-\u2013]?site|in[-\u2010-\u2013]?house|in[-\u2010-\u2013]?office|full[-\u2010-\u2013]?time|part[-\u2010-\u2013]?time)(?=\s+(?:in|at|on|from|for|with|without|by|never|not|did|didn['’]t|do|don['’]t|does|doesn['’]t|have|haven['’]t|has|hasn['’]t|had|hadn['’]t|will|won['’]t|would|wouldn['’]t|can|can['’]t|cannot|could|couldn['’]t|should|shouldn['’]t|may|might|must)\b)|(?:working|living|operating|employed|hired|based|located|stationed|assigned|embedded|placed|focused|trained|contracted|staffed|dedicated|speciali[sz](?:ing|ed)|rooted|situated|headquartered|serving|sitting|standing|running|coding|testing|building|deploying|managing|leading|supporting|maintaining|handling|monitoring|debugging|reviewing|reporting|writing|fixing|shipping|creating|designing|developing|implementing|migrating|refactoring|optimi[sz]ing|scaling|tuning|analy[sz]ing|investigating|triaging|auditing|benchmarking|profiling|tracing|logging|querying|configuring|provisioning|automating|integrating|collaborating|partnering|consulting|freelancing|traveling|travelling|commuting|residing|staying)(?!\s+(?:systems?|frameworks?|platforms?|engines?|librar(?:y|ies)|suites?|harness(?:es)?|runners?|tools?|services?|servers?|apps?|applications?|apis?|sdks?|clis?|modules?|components?|layers?|stacks?|pipelines?|drivers?|daemons?|workers?|runtimes?|kernels?|browsers?|interfaces?|portals?|consoles?|dashboards?|gateways?|prox(?:y|ies)|routers?|adapters?|plugins?|packages?|binar(?:y|ies)|containers?|machines?|devices?|hardware|firmware|environments?|workspaces?|sandbox(?:es)?|emulators?|simulators?|databases?|caches?|queues?|brokers?|clusters?|nodes?|instances?|process(?:es)?|networks?|protocols?|programs?|scripts?|utilit(?:y|ies)|controllers?|handlers?|validators?|parsers?|compilers?|renderers?|schedulers?|scanners?|monitors?|loggers?|tracers?|profilers?|balancers?|firewalls?|limiters?|clients?)\s+(?:(?:never|not|hardly|barely|scarcely|rarely|seldom|[a-z]{3,}ly)\s+)*(?:did|didn['’]t|do|don['’]t|does|doesn['’]t|have|haven['’]t|has|hasn['’]t|had|hadn['’]t|will|won['’]t|would|wouldn['’]t|can|can['’]t|cannot|could|couldn['’]t|should|shouldn['’]t|shall|may|might|must|mustn['’]t|is|isn['’]t|are|aren['’]t|was|wasn['’]t|were|weren['’]t|spik(?:e|es|ed)|crash(?:es|ed)?|fail(?:s|ed)?|stall(?:s|ed)?|hang(?:s)?|hung|degrad(?:e|es|ed)|worsen(?:s|ed)?|recover(?:s|ed)?|stabili[sz](?:e|es|ed)|var(?:y|ies|ied)|sink(?:s)?|sank|sunk|jump(?:s|ed)?|climb(?:s|ed)?|dip(?:s|ped)?|slip(?:s|ped)?|plung(?:e|es|ed)|tumbl(?:e|es|ed)|erod(?:e|es|ed)|flatten(?:s|ed)?|expir(?:e|es|ed)|succeed(?:s|ed)?|freez(?:e|es)|froze|frozen|drop(?:s|ped)?|shrink(?:s)?|shrank|shrunk|expand(?:s|ed)?|slow(?:s|ed)?|stop(?:s|ped)?|break(?:s)?|broke|broken)\b)|(?:(?:never|not|hardly|barely|scarcely|rarely|seldom|almost|really|even|still|also|just|only|ever|again|once|actually|truly|definitely|certainly|[a-z]{3,}ly)\s+)*(?:did|didn['’]t|do|don['’]t|does|doesn['’]t|have|haven['’]t|has|hasn['’]t|had|hadn['’]t|will|won['’]t|would|wouldn['’]t|can|can['’]t|cannot|could|couldn['’]t|should|shouldn['’]t|shall|may|might|must|mustn['’]t|is|isn['’]t|are|aren['’]t|was|wasn['’]t|were|weren['’]t|never|not|spik(?:e|es|ed)|crash(?:es|ed)?|fail(?:s|ed)?|stall(?:s|ed)?|hang(?:s)?|hung|degrad(?:e|es|ed)|worsen(?:s|ed)?|recover(?:s|ed)?|stabili[sz](?:e|es|ed)|var(?:y|ies|ied)|sink(?:s)?|sank|sunk|jump(?:s|ed)?|climb(?:s|ed)?|dip(?:s|ped)?|slip(?:s|ped)?|plung(?:e|es|ed)|tumbl(?:e|es|ed)|erod(?:e|es|ed)|flatten(?:s|ed)?|expir(?:e|es|ed)|succeed(?:s|ed)?|freez(?:e|es)|froze|frozen|drop(?:s|ped)?|shrink(?:s)?|shrank|shrunk|expand(?:s|ed)?|slow(?:s|ed)?|stop(?:s|ped)?|break(?:s)?|broke|broken))\b))/iu;
const causalSoDegreeSuffixRe =
  /^(?:(?!(?:handful|cupful|numerous|various|table|cable|finish|publish|polish|early|daily|weekly|monthly|yearly|quarterly|hourly|only|family|friendly|supply|assembly)$)[a-z]{3,}(?:less|ful|ous|able|ible|ish|ly))$/iu;
const causalSoDegreeWordRe =
  /^(?:much|little|few|far|long|late|early|often|well|hard|behind|ahead|off|out|down|up|over|away|apart|astray|wrong|awry|amiss|very|quite|really|pretty|fairly|rather|too|even|desperate|overloaded|overwhelmed|overworked|understaffed|underfunded|stressed|exhausted|tired|bored|worried|excited|interested|focused|concerned|frustrated|stretched|swamped|burned|burnt|worn|rushed|sure|eager|keen|happy|glad|angry|afraid|scared|ashamed|annoyed|irritated|upset|confused|puzzled|shocked|stunned|surprised|amazed|impressed|pleased|satisfied|dissatisfied|disappointed|discouraged|depressed|obsessed|fixated|addicted|convinced|persuaded|tempted|inclined|naive|complacent|impatient|reluctant|hesitant|averse|prone|apt|loath|busy|sorry|lucky|unlucky|lazy|guilty|worthy|ready|able|unable|sore|sick|ill|fed|done|hungry|shy|wary|weary|leery|unprepared|untrained|overwhelming|exhausting|draining|demanding|taxing|grueling|frustrating|confusing|misleading|alarming|concerning|worrying|annoying|boring|tiring|challenging|daunting|unforgiving|close|near|high|low|fast|slow|short|full|empty|heavy|light|hot|cold|bad|good|loud|quiet|tight|loose|poor|rich|weak|strong|quick|cheap|dear|tough|rough|strict|rigid|clear|rare|dense|thin|thick|steep|flat|sharp|blunt|bright|dark|clean|dirty|messy|noisy|brittle|fragile|volatile|complex|simple|broad|narrow|intense|severe|extreme|urgent|critical|crowded|bloated|congested|saturated|starved|throttled|broken|tangled|cluttered|fragmented|coupled|jammed|stalled|skewed|flawed|strained|drained|squeezed|cramped|complicated|convoluted|disorganized|misaligned|biased|outdated|packed|chaotic|toxic|frantic|hectic|erratic|drastic|awkward|clunky|flaky|buggy|shaky|risky|costly|pricy|pricey|sloppy|choppy|jumpy|dull|stale|lean|sparse|scarce|lax|soft|plain|vague|slim|trim|crisp|terse|brief|curt|dry|warm|cool|mild|wild|calm|tame|bold|rash|grim|bleak|dire|grave|stern|harsh|crude|raw|bare|spare|swift|brisk|prompt|tardy|rapid|wide|deep|shallow|tall|petty|slight|firm|stiff|smooth|smart|dumb|wise|sane|crazy|silly|odd|weird|strange|common|safe|free|shut|hasty|nasty|clumsy|cranky|tricky|sticky|picky|touchy|pushy|greedy|needy|moody|gloomy|shady|sketchy|hefty|lofty|thrifty|faulty|filthy|lengthy|scary|dreary|blurry)$/iu;
const causalSoResBeforeRe =
  /\b(?:grow(?:s|n|ing)?|grew|shrink(?:s|ing)?|shrank|shrunk|expand(?:s|ed|ing)?|contract(?:s|ed|ing)?|swell(?:s|ed|ing)?|swollen|balloon(?:s|ed|ing)?|inflat(?:e|es|ed|ing)|deflat(?:e|es|ed|ing)|bloat(?:s|ed|ing)?|mak(?:e|es|ing)|made|keep(?:s|ing)?|kept|leav(?:e|es|ing)|left|render(?:s|ed|ing)?|find(?:s|ing)?|found|consider(?:s|ed|ing)?|deem(?:s|ed|ing)?|set(?:s|ting)?|push(?:es|ed|ing)?|driv(?:e|es|en|ing)|drove|build(?:s|ing)?|built|writ(?:e|es|ten|ing)|wrote|design(?:s|ed|ing)?|tun(?:e|es|ed|ing)|configur(?:e|es|ed|ing)|scal(?:e|es|ed|ing)|cut(?:s|ting)?|drop(?:s|ped|ping)?|rais(?:e|es|ed|ing)|lower(?:s|ed|ing)?|hold(?:s|ing)?|held|run(?:s|ning)?|ran|let(?:s|ting)?|get(?:s|ting)?|got(?:ten)?|turn(?:s|ed|ing)?|becom(?:e|es|ing)|became|stay(?:s|ed|ing)?|remain(?:s|ed|ing)?|cap(?:s|ped|ping)?|limit(?:s|ed|ing)?|clamp(?:s|ed|ing)?|pin(?:s|ned|ning)?|lock(?:s|ed|ing)?|fix(?:es|ed|ing)?|siz(?:e|es|ed|ing)|pric(?:e|es|ed|ing)|pack(?:s|ed|ing)?|fill(?:s|ed|ing)?|load(?:s|ed|ing)?|tighten(?:s|ed|ing)?|loosen(?:s|ed|ing)?|widen(?:s|ed|ing)?|narrow(?:s|ed|ing)?|deepen(?:s|ed|ing)?|shorten(?:s|ed|ing)?|lengthen(?:s|ed|ing)?|compress(?:es|ed|ing)?|throttl(?:e|es|ed|ing)|squeez(?:e|es|ed|ing)|forc(?:e|es|ed|ing)|adjust(?:s|ed|ing)?|calibrat(?:e|es|ed|ing)|provision(?:s|ed|ing)?|allocat(?:e|es|ed|ing)|budget(?:s|ed|ing)?|trim(?:s|med|ming)?|prun(?:e|es|ed|ing)|pump(?:s|ed|ing)?|crank(?:s|ed|ing)?|dial(?:s|ed|ing)?|bump(?:s|ed|ing)?|boost(?:s|ed|ing)?|lift(?:s|ed|ing)?|pull(?:s|ed|ing)?|drag(?:s|ged|ging)?|heat(?:s|ed|ing)?|cool(?:s|ed|ing)?|slow(?:s|ed|ing)?|speed(?:s|ing)?|sped|reach(?:es|ed|ing)?|hit(?:s|ting)?|be|am|is|are|was|were|been|being|do|did|does|done|doing)\b/iu;
const isSizeAdjBlocked = (before: string, tok: string): boolean =>
  /^(?:small|large|big|tiny|huge|vast)$/iu.test(tok) &&
  causalSoResBeforeRe.test(
    before.slice(/^.*(?:\b(?:not|never|cannot)|['’]t)\b/iu.exec(before)?.[0].length ?? 0),
  );
const causalSoStopWords =
  'to|as|that|which|who|whom|whose|where|when|while|if|unless|because|since|until|before|after|though|although|and|or|but|so|how|whether|what|under|with|within|without|during|across|through|against|despite|for|from|in|on|at|by|of|into|onto|over|about';
const causalSoTokChars = "[a-z0-9'’$€£¥%.,\\u2010\\u2011+-]+";
const causalSoMidTok = `(?!(?:${causalSoStopWords}|i|we|you|they|he|she|it|there|someone|somebody|anyone|anybody|everyone|everybody|nobody|nothing|the|my|our|your|his|her|its|their|this|these|those|a|an)\\b)${causalSoTokChars}`;
const causalSoFiniteVerb =
  '(?:increas(?:es?|ed)|decreas(?:es?|ed)|declin(?:es?|ed)|reduc(?:es?|ed)|lower(?:s|ed)?|rais(?:es?|ed)|grew|grow(?:s|n)?|fell|drop(?:s|ped)?|cut|cuts|rose|risen|rises?|spik(?:es?|ed)|doubl(?:es?|ed)|tripl(?:es?|ed)|improv(?:es?|ed)|degrad(?:es?|ed)|worsen(?:s|ed)?|shrinks?|shrank|shrunk|expand(?:s|ed)?|boost(?:s|ed)?|slash(?:es|ed)?|halv(?:es?|ed)|minimi[sz](?:es?|ed)|maximi[sz](?:es?|ed)|eliminat(?:es?|ed)|scal(?:es?|ed)|accelerat(?:es?|ed)|slow(?:s|ed)?|stabili[sz](?:es?|ed)|recover(?:s|ed)?|surg(?:es?|ed)|jump(?:s|ed)?|climb(?:s|ed)?|dip(?:s|ped)?|slip(?:s|ped)?|stay(?:s|ed)?|remain(?:s|ed)?|held|holds?|bec(?:ame|omes?)|kept|keeps?|work(?:s|ed)?|ran|runs?|succeed(?:s|ed)?|fail(?:s|ed)?|pass(?:es|ed)?|hit(?:s)?|reach(?:es|ed)?|exceed(?:s|ed)?|breach(?:es|ed)?|is|are|was|were|has|have|had|will|would|can|could|may|might|shall|should|must)';
const causalSoQuantSubjRe = new RegExp(
  String.raw`^(?:(?:consistently|reliably|steadily|regularly|routinely|typically|normally|generally|usually|repeatedly|frequently|often|always|only|just|merely|roughly|approximately|approx\.?|about|around|nearly|almost|well|far|slightly|barely|strictly|safely|comfortably|effectively|actually|really|eventually|ultimately|finally|quickly|rapidly|gradually|immediately|soon|then|now|still|also|even)\s+){0,2}(?:(?:(?:more|less|fewer|greater|higher|lower)\s+than|at\s+(?:least|most)|over|under|above|below|up\s+to|an?\s+estimated|estimated)\s+)?(?:\d+(?:[.,]\d+)?%?|one|two|three|four|five|six|seven|eight|nine|ten|dozens?\s+of|hundreds?\s+of|thousands?\s+of)(?:\s+${causalSoMidTok}){0,6}\s+${causalSoFiniteVerb}\b`,
  'iu',
);
const causalSoNpVerbRe = new RegExp(
  String.raw`^(?:(?:all|both|half)\s+the|a\s+few|(?!(?:${causalSoStopWords})\b)${causalSoTokChars})(?:\s+${causalSoMidTok}){0,7}\s+${causalSoFiniteVerb}\b`,
  'iu',
);
const isCausalSoAfter = (before: string, after: string): boolean => {
  if (causalSoPronLeadRe.test(after)) {
    return true;
  }
  if (causalSoDegComplRe.test(after)) {
    return false;
  }
  if (causalSoQuantSubjRe.test(after)) {
    return true;
  }
  const firstTok = /^[a-z'’\u2010\u2011-]+/iu.exec(after)?.[0] ?? '';
  if (firstTok === '' || causalSoCopulaEndRe.test(before)) {
    return false;
  }
  return /^many$/iu.test(firstTok)
    ? (causalSoIntransEndRe.test(before) ||
        (causalSoLabileEndRe.test(before) && !causalSoAgentSubjRe.test(before))) &&
        causalSoNpVerbRe.test(after)
    : !isSizeAdjBlocked(before, firstTok) &&
        !causalSoDegreeWordRe.test(firstTok) &&
        !causalSoDegreeSuffixRe.test(firstTok) &&
        causalSoNpVerbRe.test(after);
};
export function splitPrepCausalSo(seg: string): string[] {
  if (!/\bso\b/iu.test(seg)) {
    return [seg];
  }
  const out: string[] = [];
  let pos = 0;
  for (const m of seg.matchAll(causalSoWordRe)) {
    if (m.index === 0 || m.index + 2 >= seg.length) {
      continue;
    }
    const before = seg.slice(Math.max(0, m.index - 72), m.index).trimEnd();
    if (before === '' || causalSoLeftBlockRe.test(before)) {
      continue;
    }
    const after = seg.slice(m.index + 2, m.index + 160).trimStart();
    if (after !== '' && isCausalSoAfter(before, after)) {
      out.push(seg.slice(pos, m.index));
      pos = m.index + 2;
    }
  }
  return pos === 0 ? [seg] : [...out, seg.slice(pos)];
}
