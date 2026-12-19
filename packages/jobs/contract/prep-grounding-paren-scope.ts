/**
 * Parenthetical employer-scope extraction, role-aside detection, and contiguous
 * metric-free paren collapsing for interview prep metric grounding.
 */

const genericAgentStemRe =
  /^(?:analyst|architect|colleagu|colleague|cowork|crew|department|dept|dev|develop|devop|director|division|engin|group|guild|lead|manag|memb|ops|org|organization|partn|peer|peopl|people|pod|scientist|squad|sre|staff|team|unit)$/iu;

/** Whether `stems` is non-empty and consists solely of generic agent/team nouns. */
export const isAllGenericAgentStems = (stems: ReadonlySet<string>): boolean =>
  stems.size > 0 && [...stems].every((s) => genericAgentStemRe.test(s));

const parenRoleHeadExpr =
  '(?:[Tt]eams?|[Ss]quads?|[Gg]roups?|[Oo]rgs?|[Oo]rganizations?|[Uu]nits?|[Dd]ivisions?|[Dd]epts?|[Dd]epartments?|[Cc]rews?|[Pp]ods?|[Gg]uild|[Ss]taff|[Ee]ngineers?|[Dd]evelopers?|[Aa]rchitects?|[Ll]eads?|[Mm]anagers?|[Dd]irectors?|[Ff]ounders?|[Pp]artners?|[Cc]olleagues?|[Pp]eers?|[Cc]oworkers?|[Mm]embers?|[Aa]nalysts?|[Ss]cientists?|[Rr]esearchers?|[Dd]esigners?|SREs?|sres?|[Oo]ps|[Dd]ev[Oo]ps)';
const parenRoleModCapExpr =
  'Release|Build|Automation|Engineering|Platform|Infra(?:structure)?|DevOps|SRE|QA|R&D|API|Backend|Frontend|Full[Ss]tack|Full[-\\u2010\\u2011]?[Ss]tack|Mobile|Core|Product|Design|Growth|Support|Reliability|Security|Privacy|Data|Analytics|Search|Storage|Network(?:ing)?|Compute|Systems?|Runtime|Tools?|Tooling|Test(?:ing)?|Quality|Research|Operations|Ops|Development|Dev|On[-\\u2010\\u2011]?[Cc]all|Team|Group|ML|AI|IT';
const parenStopCapExpr =
  'The|My|Our|An?|This|That|These|Those|Their|His|Her|On|In|For|From|Inside|Under|Across|Of|To|By|Via|Through|Formerly|Previously|Currently|Now|Originally|Specifically|Namely|With|At|Within|As|Leading|Managing|Joining|And|Or|Nor|But|Yet|So|We|You|They|He|She|It|Who|Which|Where|When|While|Also|Still|Not|Never';
const parenCorpSuffixExpr =
  'Group|Systems|Labs|Corp\\.?|Inc\\.?|LLC|Ltd\\.?|Holdings|Ventures|Partners|Technologies|Solutions|Services|Digital|Networks|Media|Global|International|Industries|Enterprises|Software|Financial|Capital|Bank|Health|Bio|Robotics|Dynamics|Interactive|AI|ML';
const parenBlockedCapExpr = `${parenStopCapExpr}|Teams?|Squads?|Groups?|Orgs?|Organizations?|Units?|Divisions?|Depts?|Departments?|Crews?|Pods?|Guild|Staff|Engineers?|Developers?|Architects?|Leads?|Managers?|Directors?|Founders?|Partners?|Colleagues?|Peers?|Coworkers?|Members?|Analysts?|Scientists?|Researchers?|Designers?|SREs?|Ops|DevOps|${parenRoleModCapExpr}`;
const parenCapTokExpr = String.raw`(?:(?!(?:${parenBlockedCapExpr})\b)[A-Z][\p{L}\p{N}'’.\u2010\u2011-]{1,30})`;
const parenCapContTokExpr = String.raw`(?:(?!(?:${parenStopCapExpr})\b)[A-Z][\p{L}\p{N}'’.\u2010\u2011-]{1,30})`;
const parenEmpContTokExpr = String.raw`(?:(?!(?:${parenBlockedCapExpr})\b)[A-Z][\p{L}\p{N}'’.\u2010\u2011-]{1,30}|(?:${parenCorpSuffixExpr})\b)`;
const parenRoleModTok = String.raw`(?:[a-z0-9'’\u2010\u2011-]+|&|${parenRoleModCapExpr})`;
const parenLeadPrepExpr =
  '(?:[Oo]n|[Ii]n|[Ff]or|[Ff]rom|[Ww]ith|[Aa]t|[Ww]ithin|[Ii]nside|[Uu]nder|[Aa]cross|[Aa]s|[Ll]eading|[Mm]anaging|[Jj]oining|[Ff]ormerly|[Pp]reviously|[Cc]urrently|[Nn]ow|[Oo]riginally|[Ss]pecifically|[Nn]amely)';
const parenDetExpr = '(?:[Tt]he|[Mm]y|[Oo]ur|[Aa]n?|[Tt]his|[Tt]hat|[Tt]heir|[Hh]is|[Hh]er)';
const parenLocTailExpr = String.raw`(?:\s+(?:[Ii]n|[Aa]t|[Aa]cross|[Ff]or)\s+(?:[Tt]he\s+)?(${parenCapTokExpr}(?:\s+${parenCapContTokExpr}){0,2}))?`;
const parenEmpRoleRe = new RegExp(
  String.raw`^\s*(?:${parenLeadPrepExpr}\s+)?(?:${parenDetExpr}\s+)?(${parenCapTokExpr}(?:\s+(?:${parenEmpContTokExpr}|&)){0,4})(?:\s+${parenRoleModTok}){0,5}\s+${parenRoleHeadExpr}${parenLocTailExpr}\s*$`,
  'u',
);
const parenRoleAtEmpRe = new RegExp(
  String.raw`^\s*(?:${parenLeadPrepExpr}\s+)?(?:${parenDetExpr}\s+)?(?:${parenRoleModTok}\s+){0,5}${parenRoleHeadExpr}\s+(?:[Aa]t|[Ff]or|[Ff]rom|[Ii]n|[Oo]f|[Ww]ith|[Ww]ithin|[Ii]nside|[Uu]nder|[Aa]cross)\s+(?:[Tt]he\s+)?(${parenCapTokExpr}(?:\s+(?:${parenCapContTokExpr}|&)){0,4})${parenLocTailExpr}\s*$`,
  'u',
);
const parenCapDetEmpRe = new RegExp(
  String.raw`^\s*(?:(?:[Oo]n|[Ii]n|[Ff]or|[Ff]rom|[Ww]ith|[Aa]t|[Ww]ithin|[Ii]nside|[Uu]nder|[Aa]cross)\s+)?[Tt]he\s+(${parenCapTokExpr}(?:\s+(?:${parenCapContTokExpr}|&)){0,4})${parenLocTailExpr}\s*$`,
  'u',
);

/** Extracts the capitalized employer span (and optional location PP) from a parenthetical scope. */
export const parenEmployerScopeOf = (clause: string): string | undefined => {
  const m =
    parenEmpRoleRe.exec(clause) ?? parenRoleAtEmpRe.exec(clause) ?? parenCapDetEmpRe.exec(clause);
  if (!m) {
    return undefined;
  }
  return [m[1], m[2]].filter(Boolean).join(' ').trim();
};

const parenRoleAsideRe = new RegExp(
  String.raw`^\s*(?:(?:${parenLeadPrepExpr}\s+)?${parenDetExpr}\s+(?:${parenRoleModTok}\s+){0,5}|(?:${parenRoleModTok}\s+){1,5})${parenRoleHeadExpr}\s*$`,
  'u',
);
const parenLeadDetRe = /^\s*(?:my|our|the|a|an|this|that|these|those|his|her|their)\s+/iu;

/** Whether a parenthetical clause is a non-scope role/agent aside rather than an employer/region scope. */
export const isParenAsideClause = (
  clause: string,
  stems: ReadonlySet<string>,
  isPrep: boolean,
  scopePending: boolean,
  prevHadOccs: boolean,
): boolean => {
  if (parenEmployerScopeOf(clause) !== undefined && !prevHadOccs) {
    return false;
  }
  return (
    parenRoleAsideRe.test(clause) ||
    (scopePending && isAllGenericAgentStems(stems)) ||
    (!isPrep &&
      (prevHadOccs ||
        stems.size === 0 ||
        stems.size > 3 ||
        isAllGenericAgentStems(stems) ||
        parenLeadDetRe.test(clause)))
  );
};

const parenCoordSepRe = /^(?:and|or|&)$/iu;

export type CollapsedParenClause<TOcc> = {
  readonly clause: string;
  readonly sep: string;
  readonly inParen: boolean;
  readonly parenHasMetric: boolean;
  readonly occs: ReadonlyArray<TOcc>;
};

/** Collapses contiguous coordinated metric-free parenthetical segments that form one employer or role aside. */
export function collapseMetricFreeParens<TOcc>(
  rawParts: ReadonlyArray<string>,
  clauses: ReadonlyArray<string>,
  seps: ReadonlyArray<string>,
  occsList: ReadonlyArray<ReadonlyArray<TOcc>>,
  inParen: ReadonlyArray<boolean>,
  parenHasMetric: ReadonlyArray<boolean>,
): Array<CollapsedParenClause<TOcc>> {
  const out: Array<CollapsedParenClause<TOcc>> = [];
  for (let p = 0; p < clauses.length; p += 1) {
    const isParen = inParen[p] ?? false;
    const hasMetric = parenHasMetric[p] ?? false;
    if (isParen && !hasMetric) {
      let q = p;
      while (
        q + 1 < clauses.length &&
        (inParen[q + 1] ?? false) &&
        !(parenHasMetric[q + 1] ?? false) &&
        parenCoordSepRe.test(seps[q + 1] ?? '')
      ) {
        q += 1;
      }
      if (q > p) {
        const joined = rawParts.slice(p * 2, q * 2 + 1).join('');
        if (parenEmployerScopeOf(joined) !== undefined || parenRoleAsideRe.test(joined)) {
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
