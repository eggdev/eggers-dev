/**
 * Parenthetical employer-scope extraction, role-aside detection, and contiguous
 * metric-free paren collapsing for Studio chat metric grounding.
 */

const genericChatAgentStemRe =
  /^(?:analyst|architect|colleagu|colleague|cowork|crew|department|dept|dev|develop|devop|director|division|engin|group|guild|lead|manag|memb|ops|org|organization|partn|peer|peopl|people|pod|scientist|squad|sre|staff|team|unit)$/iu;

/** Whether `stems` is non-empty and consists solely of generic agent/team nouns. */
export const isAllGenericChatAgentStems = (stems: ReadonlySet<string>): boolean =>
  stems.size > 0 && [...stems].every((s) => genericChatAgentStemRe.test(s));

type ChatParenPart = {
  readonly clause: string;
  readonly stems: ReadonlySet<string>;
  readonly inParen: boolean;
  readonly parenHasMetric: boolean;
};

type ChatParenState = {
  readonly scopePending: boolean;
  readonly prevHadOccs: boolean;
  readonly frontedGroupId: number;
};

const chatParenRoleHead =
  '(?:[Tt]eams?|[Ss]quads?|[Gg]roups?|[Oo]rgs?|[Oo]rganizations?|[Uu]nits?|[Dd]ivisions?|[Dd]epts?|[Dd]epartments?|[Cc]rews?|[Pp]ods?|[Gg]uild|[Ss]taff|[Ee]ngineers?|[Dd]evelopers?|[Aa]rchitects?|[Ll]eads?|[Mm]anagers?|[Dd]irectors?|[Ff]ounders?|[Pp]artners?|[Cc]olleagues?|[Pp]eers?|[Cc]oworkers?|[Mm]embers?|[Aa]nalysts?|[Ss]cientists?|[Rr]esearchers?|[Dd]esigners?|SREs?|sres?|[Oo]ps|[Dd]ev[Oo]ps)';
const chatParenRoleModCap =
  'Release|Build|Automation|Engineering|Platform|Infra(?:structure)?|DevOps|SRE|QA|R&D|API|Backend|Frontend|Full[Ss]tack|Full[-\\u2010\\u2011]?[Ss]tack|Mobile|Core|Product|Design|Growth|Support|Reliability|Security|Privacy|Data|Analytics|Search|Storage|Network(?:ing)?|Compute|Systems?|Runtime|Tools?|Tooling|Test(?:ing)?|Quality|Research|Operations|Ops|Development|Dev|On[-\\u2010\\u2011]?[Cc]all|Team|Group|ML|AI|IT';
const chatParenStopCap =
  'The|My|Our|An?|This|That|These|Those|Their|His|Her|On|In|For|From|Inside|Under|Across|Of|To|By|Via|Through|Formerly|Previously|Currently|Now|Originally|Specifically|Namely|With|At|Within|As|Leading|Managing|Joining|And|Or|Nor|But|Yet|So|We|You|They|He|She|It|Who|Which|Where|When|While|Also|Still|Not|Never';
const chatParenCorpSuffix =
  'Group|Systems|Labs|Corp\\.?|Inc\\.?|LLC|Ltd\\.?|Holdings|Ventures|Partners|Technologies|Solutions|Services|Digital|Networks|Media|Global|International|Industries|Enterprises|Software|Financial|Capital|Bank|Health|Bio|Robotics|Dynamics|Interactive|AI|ML';
const chatParenBlockedCap = `${chatParenStopCap}|Teams?|Squads?|Groups?|Orgs?|Organizations?|Units?|Divisions?|Depts?|Departments?|Crews?|Pods?|Guild|Staff|Engineers?|Developers?|Architects?|Leads?|Managers?|Directors?|Founders?|Partners?|Colleagues?|Peers?|Coworkers?|Members?|Analysts?|Scientists?|Researchers?|Designers?|SREs?|Ops|DevOps|${chatParenRoleModCap}`;
const chatParenCapTok = String.raw`(?:(?!(?:${chatParenBlockedCap})\b)[A-Z][\p{L}\p{N}'’.\u2010\u2011-]{1,30})`;
const chatParenCapContTok = String.raw`(?:(?!(?:${chatParenStopCap})\b)[A-Z][\p{L}\p{N}'’.\u2010\u2011-]{1,30})`;
const chatParenEmpContTok = String.raw`(?:(?!(?:${chatParenBlockedCap})\b)[A-Z][\p{L}\p{N}'’.\u2010\u2011-]{1,30}|(?:${chatParenCorpSuffix})\b)`;
const chatParenRoleModTok = String.raw`(?:[a-z0-9'’\u2010\u2011-]+|&|${chatParenRoleModCap})`;
const chatParenLeadPrep =
  '(?:[Oo]n|[Ii]n|[Ff]or|[Ff]rom|[Ww]ith|[Aa]t|[Ww]ithin|[Ii]nside|[Uu]nder|[Aa]cross|[Aa]s|[Ll]eading|[Mm]anaging|[Jj]oining|[Ff]ormerly|[Pp]reviously|[Cc]urrently|[Nn]ow|[Oo]riginally|[Ss]pecifically|[Nn]amely)';
const chatParenDet = '(?:[Tt]he|[Mm]y|[Oo]ur|[Aa]n?|[Tt]his|[Tt]hat|[Tt]heir|[Hh]is|[Hh]er)';
const chatParenLocTail = String.raw`(?:\s+(?:[Ii]n|[Aa]t|[Aa]cross|[Ff]or)\s+(?:[Tt]he\s+)?(${chatParenCapTok}(?:\s+${chatParenCapContTok}){0,2}))?`;
const chatParenEmpRoleRe = new RegExp(
  String.raw`^\s*(?:${chatParenLeadPrep}\s+)?(?:${chatParenDet}\s+)?(${chatParenCapTok}(?:\s+(?:${chatParenEmpContTok}|&)){0,4})(?:\s+${chatParenRoleModTok}){0,5}\s+${chatParenRoleHead}${chatParenLocTail}\s*$`,
  'u',
);
const chatParenRoleAtEmpRe = new RegExp(
  String.raw`^\s*(?:${chatParenLeadPrep}\s+)?(?:${chatParenDet}\s+)?(?:${chatParenRoleModTok}\s+){0,5}${chatParenRoleHead}\s+(?:[Aa]t|[Ff]or|[Ff]rom|[Ii]n|[Oo]f|[Ww]ith|[Ww]ithin|[Ii]nside|[Uu]nder|[Aa]cross)\s+(?:[Tt]he\s+)?(${chatParenCapTok}(?:\s+(?:${chatParenCapContTok}|&)){0,4})${chatParenLocTail}\s*$`,
  'u',
);
const chatParenCapDetEmpRe = new RegExp(
  String.raw`^\s*(?:(?:[Oo]n|[Ii]n|[Ff]or|[Ff]rom|[Ww]ith|[Aa]t|[Ww]ithin|[Ii]nside|[Uu]nder|[Aa]cross)\s+)?[Tt]he\s+(${chatParenCapTok}(?:\s+(?:${chatParenCapContTok}|&)){0,4})${chatParenLocTail}\s*$`,
  'u',
);

/** Extracts the capitalized employer span (and optional location PP) from a chat parenthetical. */
export const chatParenEmployerScopeOf = (clause: string): string | undefined => {
  const m =
    chatParenEmpRoleRe.exec(clause) ??
    chatParenRoleAtEmpRe.exec(clause) ??
    chatParenCapDetEmpRe.exec(clause);
  if (!m) {
    return undefined;
  }
  return [m[1], m[2]].filter(Boolean).join(' ').trim();
};

const chatParenRoleAsideRe = new RegExp(
  String.raw`^\s*(?:(?:${chatParenLeadPrep}\s+)?${chatParenDet}\s+(?:${chatParenRoleModTok}\s+){0,5}|(?:${chatParenRoleModTok}\s+){1,5})${chatParenRoleHead}\s*$`,
  'u',
);
const chatParenLeadDetRe = /^\s*(?:my|our|the|a|an|this|that|these|those|his|her|their)\s+/iu;

/** Whether a chat parenthetical clause is a non-scope role/agent aside rather than an employer/region scope. */
export const isChatParenAsideClause = (
  part: ChatParenPart,
  state: ChatParenState,
  isPrep: boolean,
  hasVerb: boolean,
  isBreakSep: boolean,
): boolean => {
  if (!part.inParen || part.parenHasMetric) {
    return false;
  }
  const brk =
    (state.prevHadOccs || state.frontedGroupId >= 0 || state.scopePending) &&
    (isBreakSep || hasVerb);
  if (chatParenEmployerScopeOf(part.clause) && !state.prevHadOccs && !brk) {
    return false;
  }
  return (
    brk ||
    chatParenRoleAsideRe.test(part.clause) ||
    (state.scopePending && isAllGenericChatAgentStems(part.stems)) ||
    (!isPrep &&
      (state.prevHadOccs ||
        part.stems.size === 0 ||
        part.stems.size > 3 ||
        isAllGenericChatAgentStems(part.stems) ||
        chatParenLeadDetRe.test(part.clause)))
  );
};

const chatParenCoordSepRe = /^(?:and|or|&)$/iu;

export type CollapsedChatParenClause<TOcc> = {
  readonly clause: string;
  readonly sep: string;
  readonly inParen: boolean;
  readonly parenHasMetric: boolean;
  readonly occs: ReadonlyArray<TOcc>;
};

/** Collapses contiguous coordinated metric-free chat parenthetical segments forming one employer or role aside. */
export function collapseChatMetricFreeParens<TOcc>(
  rawParts: ReadonlyArray<string>,
  clauses: ReadonlyArray<string>,
  seps: ReadonlyArray<string>,
  occsList: ReadonlyArray<ReadonlyArray<TOcc>>,
  inParen: ReadonlyArray<boolean>,
  parenHasMetric: ReadonlyArray<boolean>,
): Array<CollapsedChatParenClause<TOcc>> {
  const out: Array<CollapsedChatParenClause<TOcc>> = [];
  for (let p = 0; p < clauses.length; p += 1) {
    const isParen = inParen[p] ?? false;
    const hasMetric = parenHasMetric[p] ?? false;
    if (isParen && !hasMetric) {
      let q = p;
      while (
        q + 1 < clauses.length &&
        (inParen[q + 1] ?? false) &&
        !(parenHasMetric[q + 1] ?? false) &&
        chatParenCoordSepRe.test(seps[q + 1] ?? '')
      ) {
        q += 1;
      }
      if (q > p) {
        const joined = rawParts.slice(p * 2, q * 2 + 1).join('');
        if (chatParenEmployerScopeOf(joined) !== undefined || chatParenRoleAsideRe.test(joined)) {
          out.push({
            clause: joined,
            sep: seps[p] ?? '',
            inParen: true,
            parenHasMetric: false,
            occs: [],
          });
          p = q;
          continue;
        }
      }
    }
    out.push({
      clause: clauses[p] ?? '',
      sep: seps[p] ?? '',
      inParen: isParen,
      parenHasMetric: hasMetric,
      occs: occsList[p] ?? [],
    });
  }
  return out;
}
