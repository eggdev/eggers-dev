/**
 * Metric relation extraction, verbal bound normalization, bullet stripping,
 * and unary sign parsing shared by interview prep grounding helpers.
 */

const approxWordExpr =
  '(?:approx(?:imately)?|about|around|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)';
const numHeadExpr =
  '(?:(?:negative|minus)\\s+(?:[$€£¥]\\s*)?|[-+−~≈$€£¥]\\s*(?:[$€£¥+−-]\\s*)?)?\\d';
const isBoundNum = String.raw`(?=\s*(?::\s*|\(\s*)?(?:(?:${approxWordExpr}\s+|[~≈∼≃≅]\s*){0,6})${numHeadExpr})`;
const approxOptExpr = String.raw`(?:\s*(?:[~≈∼≃≅]|\b${approxWordExpr}\b)){0,6}`;
const negExceedExpr =
  "(?:(?:(?:does|did|do|has|have|had|is|are|was|were|must|should|shall|will|would|can|could|may|might)\\s+)?(?:not(?:\\s+ever)?(?:\\s+to)?|never(?:\\s+to)?)|(?:cannot|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)(?:\\s+ever)?)\\s+exceed(?:s|ed|ing)?";
const cmpLeadExpr = String.raw`(?:<=|>=|!==|===|!=|==|<>|[<>≤≥≦≧≠≢~≈∼≃≅≡≲≳±∓]|\b(?:(?:more|less|fewer|greater|higher|lower)\s+than|at\s+(?:least|most)|(?:up|down)\s+to|${negExceedExpr}|exceed(?:s|ed|ing)?|beyond|short\s+of|${approxWordExpr}(?:\s+equal\s+to)?|within|under|below|over|above))`;

const listBulletRe = /^[ \t]*[-+*][ \t]+/gmu;
const approxDotRe = new RegExp(
  String.raw`\bapprox\.(?=\s*(?:equal\s+to\s+)?(?::\s*|\(\s*)?${numHeadExpr})`,
  'giu',
);
const plusMinusWordRe = new RegExp(
  String.raw`\bplus(?:\s+or\s+|\s*[-/–—]\s*)minus${isBoundNum}`,
  'giu',
);
const atOrBoundRe = new RegExp(
  String.raw`\bat\s+or\s+(?:(below|under)|(above|over))${isBoundNum}`,
  'giu',
);
const cmpOrEqRe = new RegExp(
  String.raw`\b(?:(?:(less|fewer|lower)\s+than\s+or\s+equal\s+to|equal\s+to\s+or\s+(less|fewer|lower)\s+than)|(?:(?:greater|more|higher)\s+than\s+or\s+equal\s+to|equal\s+to\s+or\s+(?:greater|more|higher)\s+than))${isBoundNum}`,
  'giu',
);
const cmpColonRe = new RegExp(String.raw`(${cmpLeadExpr})\s*:\s*${isBoundNum}`, 'giu');
const cmpParenRe = new RegExp(
  String.raw`(${cmpLeadExpr})\s*\(\s*((?:(?:${approxWordExpr}\s+|[~≈∼≃≅]\s*){0,6}${numHeadExpr})[^()]{0,30})\s*\)`,
  'giu',
);

const metricRelRe = new RegExp(
  String.raw`(?:\b((?:up\s+to|(?:(?:no|not|never|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\s+)?(?:more|less|fewer|greater|higher|lower)\s+than|at\s+or\s+(?:below|under|above|over)|at\s+least|at\s+most|${negExceedExpr}|exceed(?:s|ed|ing)?|beyond|short\s+of|under|below|over|above|within)${approxOptExpr})|\b(${approxWordExpr}\s+equal\s+to|equal\s+to|down\s+to|${approxWordExpr}|by|to|from|at)\b|(?<![!=<>])((?:<=|>=)${approxOptExpr})|(?<![<-])(<${approxOptExpr})|(?<![>-])(>${approxOptExpr})|([≤≥≦≧]${approxOptExpr})|(?<![!=<>])(!==|===|!=|==|<>)|(?<![<>+*/%^&|~!?@#\\=-])(=)|([≠≢~≈∼≃≅≡≲≳±∓]))\s*$`,
  'iu',
);

const canonicalRels: Readonly<Record<string, string>> = Object.fromEntries(
  'down_to:to below:under less_than:under lower_than:under fewer_than:under short_of:under <:under above:over more_than:over greater_than:over higher_than:over exceed:over exceeds:over exceeded:over exceeding:over beyond:over >:over up_to:at-most at_most:at-most at_or_below:at-most at_or_under:at-most not_exceeding:at-most no_more_than:at-most not_more_than:at-most no_greater_than:at-most not_greater_than:at-most no_higher_than:at-most not_higher_than:at-most <=:at-most ≤:at-most ≦:at-most ≲:approx-at-most at_least:at-least at_or_above:at-least at_or_over:at-least no_less_than:at-least not_less_than:at-least no_fewer_than:at-least not_fewer_than:at-least no_lower_than:at-least not_lower_than:at-least >=:at-least ≥:at-least ≧:at-least ≳:approx-at-least !=:not-equal !==:not-equal <>:not-equal ≠:not-equal ≢:not-equal ==:equal ===:equal =:equal ≡:equal equal_to:equal ~:approx ≈:approx ∼:approx ≃:approx ≅:approx approx:approx approximately:approx about:approx roughly:approx around:approx nearly:approx almost:approx circa:approx estimated:approx an_estimated:approx estimated_at:approx an_estimated_at:approx estimated_to_be:approx an_estimated_to_be:approx ±:plus-minus ∓:plus-minus'
    .split(' ')
    .map((pair) => pair.replaceAll('_', ' ').split(':')),
);
const normNegExceedRe =
  /^(?:(?:(?:does|did|do|has|have|had|is|are|was|were|must|should|shall|will|would|can|could|may|might) )?(?:not(?: ever)?(?: to)?|never(?: to)?)|(?:cannot|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)(?: ever)?) exceed(?:s|ed|ing)?\b/u;
const approxEqualRe =
  /^(?:approx(?:imately)?|about|around|roughly|nearly|almost|circa|(?:an )?estimated(?: (?:at|to be))?) equal to$/u;
const estimatedRe = /^(?:an )?estimated(?: (?:at|to be))?$/u;
const approxSuffixRe =
  /\s*(?:[~≈∼≃≅]|\b(?:approx(?:imately)?|about|roughly|around|nearly|almost|circa|(?:an )?estimated(?: (?:at|to be))?))$/u;

const canonicalRel = (raw: string): string => {
  const norm = raw
    .toLowerCase()
    .replaceAll(/\s+/gu, ' ')
    .replace(/^(?:isn|aren|wasn|weren)['’]t /u, 'not ')
    .replace(/^never (?=(?:more|less|fewer|greater|higher|lower) than\b)/u, 'not ')
    .replace(normNegExceedRe, 'not exceeding')
    .trim();
  const direct = canonicalRels[norm];
  if (direct !== undefined) {
    return direct;
  }
  if (approxEqualRe.test(norm) || estimatedRe.test(norm)) {
    return 'approx';
  }
  let base = norm;
  while (approxSuffixRe.test(base)) {
    const next = base.replace(approxSuffixRe, '').trim();
    if (next === '' || next === base) {
      break;
    }
    base = next;
  }
  if (base !== norm) {
    const baseRel = canonicalRels[base] ?? base;
    if (
      baseRel === 'at-most' ||
      baseRel === 'at-least' ||
      baseRel === 'under' ||
      baseRel === 'over'
    ) {
      return `approx-${baseRel}`;
    }
    return baseRel;
  }
  return norm;
};

/** Extracts and canonicalizes the comparator relation immediately preceding a number. */
export const extractMetricRel = (head: string): string =>
  canonicalRel(metricRelRe.exec(head)?.slice(1).find(Boolean) ?? '');

/** Strips leading list bullets and normalizes verbal comparison phrases before parsing. */
export const stripListBullets = (text: string): string =>
  text
    .replaceAll(listBulletRe, '')
    .replaceAll(approxDotRe, 'approx ')
    .replaceAll(plusMinusWordRe, '± ')
    .replaceAll(atOrBoundRe, (_, lo) => (lo ? '≤ ' : '≥ '))
    .replaceAll(cmpOrEqRe, (_, lo1, lo2) => (lo1 || lo2 ? '≤ ' : '≥ '))
    .replaceAll(cmpColonRe, '$1 ')
    .replaceAll(cmpParenRe, '$1 $2');

const unarySignRe =
  /(?<![\p{L}\p{N})%−-])(?:([-−+])\s*(?:[$€£¥]\s*)?|[$€£¥]\s*([-−+])\s*|(negative|minus)\s+(?:[$€£¥]\s*)?)$/iu;
const rangeLeftRe =
  /\d(?:[.,]\d+)?(?:%|(?:[℃℉]|°?[\p{L}]{1,6})|\s(?:k|m|mm|b|bn|ms|s|sec|secs|seconds?|min|mins|minutes?|h|hr|hrs|hours?|d|days?|wk|wks|weeks?|mo|mos|months?|yr|yrs|years?|x|bp|bps|kb|mb|gb|tb|pb|rps|qps|tps|us|ns|hz|khz|mhz|ghz))?$/iu;

/** Extracts unary sign immediately preceding index `at` while leaving binary ranges unsigned. */
export function signOf(text: string, at: number, floor = 0): readonly ['' | '-' | '+', string] {
  const before = text.slice(floor, at);
  const hit = unarySignRe.exec(before);
  if (!hit) {
    return ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()];
  }
  const raw = hit[1] ?? hit[2] ?? hit[3] ?? '';
  const head = before.slice(0, hit.index).trimEnd();
  const isRange =
    (raw === '-' || raw === '+') &&
    /\s/u.test(hit[0].slice(hit[0].indexOf(raw) + 1)) &&
    rangeLeftRe.test(head);
  return isRange
    ? ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()]
    : [raw === '+' ? '+' : '-', head];
}

const baseSentenceSplitRe =
  /(?<!\d)\.(?!\d)|(?<=\p{L}\d{1,12})\.(?!\d)|\n|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])/gu;

/** Splits `text` on sentence boundaries while ignoring `.`, `?`, and `!` inside balanced `(...)` or `[...]`. */
export function splitSentencesKeepingParens(text: string): Array<string> {
  const inParen = new Uint8Array(text.length);
  const stack: Array<number> = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n') {
      stack.length = 0;
    } else if (ch === '(' || ch === '[') {
      stack.push(i);
    } else if ((ch === ')' || ch === ']') && stack.length > 0) {
      const open = stack.pop();
      if (open !== undefined && stack.length === 0) {
        inParen.fill(1, open, i + 1);
      }
    }
  }
  const out: Array<string> = [];
  let start = 0;
  for (const m of text.matchAll(baseSentenceSplitRe)) {
    if (m[0] === '\n' || inParen[m.index] === 0) {
      out.push(text.slice(start, m.index));
      start = m.index + m[0].length;
    }
  }
  out.push(text.slice(start));
  return out;
}

/** Precomputes which clauses lie inside balanced `(...)`/`[...]` and whether that span holds a metric. */
export function computeClauseInParen(
  seps: ReadonlyArray<string>,
  clauseHasMetric: ReadonlyArray<boolean>,
): { readonly inParen: ReadonlyArray<boolean>; readonly parenHasMetric: ReadonlyArray<boolean> } {
  const inParen = Array.from<boolean>({ length: seps.length }).fill(false);
  const parenHasMetric = Array.from<boolean>({ length: seps.length }).fill(false);
  const stack: Array<{ readonly idx: number; hasMetric: boolean }> = [];
  const closeFrame = (end: number): void => {
    const frame = stack.pop();
    if (!frame) {
      return;
    }
    const parent = stack.at(-1);
    if (parent) {
      parent.hasMetric ||= frame.hasMetric;
      return;
    }
    inParen.fill(true, frame.idx, end);
    if (frame.hasMetric) {
      parenHasMetric.fill(true, frame.idx, end);
    }
  };
  for (let i = 0; i < seps.length; i += 1) {
    for (const ch of seps[i] ?? '') {
      if (ch === '(' || ch === '[') {
        stack.push({ idx: i, hasMetric: false });
      } else if (ch === ')' || ch === ']') {
        closeFrame(i);
      }
    }
    const top = stack.at(-1);
    if (top && clauseHasMetric[i]) {
      top.hasMetric = true;
    }
  }
  return { inParen, parenHasMetric };
}

export type StemOcc = {
  readonly subjectStems: ReadonlySet<string>;
  readonly tailStems: ReadonlySet<string>;
  readonly extraTail?: ReadonlySet<string>;
};

export type StemScan = {
  readonly failed: boolean;
  readonly shared: boolean;
  readonly unbacked: boolean;
};

export const occHasStem = (occ: StemOcc, s: string): boolean =>
  occ.subjectStems.has(s) || occ.tailStems.has(s) || Boolean(occ.extraTail?.has(s));

export const occHasAnyStem = (occ: StemOcc): boolean =>
  occ.subjectStems.size > 0 || occ.tailStems.size > 0 || (occ.extraTail?.size ?? 0) > 0;

export const mergeScan = (a: StemScan, b: StemScan): StemScan => ({
  failed: a.failed || b.failed,
  shared: a.shared || b.shared,
  unbacked: a.unbacked || b.unbacked,
});

export type ExtraPairStats = {
  readonly sharedWithSrcExtra: boolean;
  readonly unbacked: boolean;
  readonly knownNotInSrcExtra: ReadonlyArray<string>;
  readonly srcExtraNotInCandExtra: ReadonlyArray<string>;
};

export type ExtraPairCache = {
  readonly map: Map<ReadonlySet<string>, Map<ReadonlySet<string>, ExtraPairStats>>;
  count: number;
};

export const createExtraPairCache = (): ExtraPairCache => ({ map: new Map(), count: 0 });

const emptyExtraSet: ReadonlySet<string> = new Set();
const maxExtraPairCacheSize = 4096;

/** Computes pairwise `extraTail` containment stats, bounding cache usage to large unique pairs. */
export function getExtraPairStats(
  cache: ExtraPairCache,
  candExtra: ReadonlySet<string> | undefined,
  srcExtra: ReadonlySet<string> | undefined,
  knownStems: ReadonlySet<string>,
): ExtraPairStats {
  const c = candExtra && candExtra.size > 0 ? candExtra : emptyExtraSet;
  const s = srcExtra && srcExtra.size > 0 ? srcExtra : emptyExtraSet;
  const useCache = c.size + s.size > 16;
  let inner = useCache ? cache.map.get(c) : undefined;
  const hit = inner?.get(s);
  if (hit) {
    return hit;
  }
  let sharedWithSrcExtra = false;
  let unbacked = false;
  const knownNotInSrcExtra: Array<string> = [];
  for (const item of c) {
    if (s.has(item)) {
      sharedWithSrcExtra = true;
    } else if (knownStems.has(item)) {
      knownNotInSrcExtra.push(item);
    } else {
      unbacked = true;
    }
  }
  const srcExtraNotInCandExtra: Array<string> = [];
  for (const item of s) {
    if (!c.has(item)) {
      srcExtraNotInCandExtra.push(item);
    }
  }
  const stats = { sharedWithSrcExtra, unbacked, knownNotInSrcExtra, srcExtraNotInCandExtra };
  if (useCache && cache.count < maxExtraPairCacheSize) {
    if (!inner) {
      inner = new Map();
      cache.map.set(c, inner);
    }
    inner.set(s, stats);
    cache.count += 1;
  }
  return stats;
}

const genericAgentStemRe =
  /^(?:analyst|architect|colleagu|colleague|cowork|crew|department|dept|dev|develop|devop|director|division|engin|group|guild|lead|manag|memb|ops|org|organization|partn|peer|peopl|people|pod|scientist|squad|sre|staff|team|unit)$/iu;

/** Whether `stems` is non-empty and consists solely of generic agent/team nouns. */
export const isAllGenericAgentStems = (stems: ReadonlySet<string>): boolean =>
  stems.size > 0 && [...stems].every((s) => genericAgentStemRe.test(s));

const parenRoleHeadExpr =
  '(?:[Tt]eams?|[Ss]quads?|[Gg]roups?|[Oo]rgs?|[Oo]rganizations?|[Uu]nits?|[Dd]ivisions?|[Dd]epts?|[Dd]epartments?|[Cc]rews?|[Pp]ods?|[Gg]uild|[Ss]taff|[Ee]ngineers?|[Dd]evelopers?|[Aa]rchitects?|[Ll]eads?|[Mm]anagers?|[Dd]irectors?|[Ff]ounders?|[Pp]artners?|[Cc]olleagues?|[Pp]eers?|[Cc]oworkers?|[Mm]embers?|[Aa]nalysts?|[Ss]cientists?|[Rr]esearchers?|[Dd]esigners?|SREs?|sres?|[Oo]ps|[Dd]ev[Oo]ps)';
const parenBlockedCapExpr =
  'The|My|Our|An?|This|That|These|Those|Their|His|Her|On|In|For|With|At|Within|As|Leading|Managing|Joining|And|Or|Nor|But|Yet|So|We|You|They|He|She|It|Who|Which|Where|When|While|Also|Still|Not|Never|Teams?|Squads?|Groups?|Orgs?|Organizations?|Units?|Divisions?|Depts?|Departments?|Crews?|Pods?|Guild|Staff|Engineers?|Developers?|Architects?|Leads?|Managers?|Directors?|Founders?|Partners?|Colleagues?|Peers?|Coworkers?|Members?|Analysts?|Scientists?|Researchers?|Designers?|SREs?|Ops|DevOps';
const parenCapTokExpr = String.raw`(?:(?!(?:${parenBlockedCapExpr})\b)[A-Z][\p{L}\p{N}'’.-]{1,30})`;
const parenLeadPrepExpr =
  '(?:[Oo]n|[Ii]n|[Ff]or|[Ww]ith|[Aa]t|[Ww]ithin|[Aa]s|[Ll]eading|[Mm]anaging|[Jj]oining)';
const parenDetExpr = '(?:[Tt]he|[Mm]y|[Oo]ur|[Aa]n?|[Tt]his|[Tt]hat|[Tt]heir|[Hh]is|[Hh]er)';
const parenEmpRoleRe = new RegExp(
  String.raw`^\s*(?:${parenLeadPrepExpr}\s+)?(?:${parenDetExpr}\s+)?(${parenCapTokExpr}(?:\s+(?:${parenCapTokExpr}|&)){0,4})(?:\s+[a-z0-9'’-]{1,24}){0,4}\s+${parenRoleHeadExpr}\s*$`,
  'u',
);
const parenCapDetEmpRe = new RegExp(
  String.raw`^\s*(?:(?:[Oo]n|[Ii]n|[Ff]or|[Ww]ith|[Aa]t|[Ww]ithin)\s+)?[Tt]he\s+(${parenCapTokExpr}(?:\s+(?:${parenCapTokExpr}|&)){0,4})\s*$`,
  'u',
);

/** Extracts the capitalized employer span from a team/role or determiner-led parenthetical scope. */
export const parenEmployerScopeOf = (clause: string): string | undefined =>
  (parenEmpRoleRe.exec(clause) ?? parenCapDetEmpRe.exec(clause))?.[1]?.trim();

const parenRoleAsideRe = new RegExp(
  String.raw`^\s*(?:${parenLeadPrepExpr}\s+)?${parenDetExpr}\s+(?:[a-z0-9'’-]+\s+){0,5}${parenRoleHeadExpr}\s*$`,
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

const ownHas = (occ: StemOcc, s: string): boolean =>
  occ.subjectStems.has(s) || occ.tailStems.has(s);

/** Checks whether all source stems (including `extraTail`) are covered by `cand`. */
export const allOwnIn = (
  src: StemOcc,
  cand: StemOcc,
  missingExtra: ReadonlyArray<string>,
): boolean =>
  missingExtra.length <= cand.subjectStems.size + cand.tailStems.size &&
  [...src.subjectStems].every((s) => occHasStem(cand, s)) &&
  [...src.tailStems].every((s) => occHasStem(cand, s)) &&
  missingExtra.every((s) => ownHas(cand, s));

/** Validates cached `extraTail` mismatches against `src`'s own `subjectStems`/`tailStems`. */
export function scanExtra(src: StemOcc, stats: ExtraPairStats): StemScan {
  if (stats.knownNotInSrcExtra.length > src.subjectStems.size + src.tailStems.size) {
    return { failed: true, shared: false, unbacked: false };
  }
  let shared = stats.sharedWithSrcExtra;
  for (const item of stats.knownNotInSrcExtra) {
    if (!ownHas(src, item)) {
      return { failed: true, shared: false, unbacked: false };
    }
    shared = true;
  }
  return { failed: false, shared, unbacked: stats.unbacked };
}

/** Visits non-empty extraTail buckets matching `(digits, stem)` using the smaller index list. */
export function forExtraBucketMatches<T>(
  index: {
    readonly extraBySetAndDigit: Map<ReadonlySet<string>, Map<string, Array<T>>>;
    readonly extraSetsByStem: Map<string, Array<ReadonlySet<string>>>;
    readonly extraSetsByDigit: Map<string, Array<ReadonlySet<string>>>;
  },
  digits: string,
  stem: string,
  visit: (arr: Array<T>) => void,
): void {
  const byStem = index.extraSetsByStem.get(stem);
  const byDigit = index.extraSetsByDigit.get(digits);
  if (!byStem || !byDigit) {
    return;
  }
  const scanDigit = byDigit.length < byStem.length;
  for (const set of scanDigit ? byDigit : byStem) {
    const arr =
      !scanDigit || set.has(stem) ? index.extraBySetAndDigit.get(set)?.get(digits) : undefined;
    if (arr && arr.length > 0) {
      visit(arr);
    }
  }
}
