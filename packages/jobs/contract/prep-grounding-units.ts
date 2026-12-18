import { checkedNames, findTechnologies } from '@repo/bank/contract/technologies';

/**
 * Pure lexical stemming, shared-stem accounting, and number/unit pairing
 * helpers shared by interview prep and role-problem grounding checks.
 */

const wordSet = (words: string) => new Set(words.split(' '));
const functionWords = wordSet(
  'about across actually after all also and are as basically because been before being between both but can could did during each for frankly from had has have honestly how into its okay onto our since some such sure than that the their them then there they through use used using very via was were well what when where which while will with would yes you your',
);
const metricRelRe =
  /\b(down\s+to|up\s+to|more\s+than|less\s+than|at\s+least|at\s+most|by|to|from|under|below|over|above|within|at)\s*$/iu;
const kvMap = (raw: string): Readonly<Record<string, string>> =>
  Object.fromEntries(raw.split(' ').map((pair) => pair.replaceAll('_', ' ').split('=')));
const canonicalRels = kvMap(
  'down_to=to below=under less_than=under above=over more_than=over up_to=at-most at_most=at-most at_least=at-least',
);
const canonicalRel = (raw: string): string => {
  const norm = raw.toLowerCase().replaceAll(/\s+/gu, ' ').trim();
  return canonicalRels[norm] ?? norm;
};
export const inflationTerms: ReadonlyArray<RegExp> = [
  ...'founded ceo cto cfo coo executive division department patented architected managed hired mentored supervised directed spearheaded oversaw pioneered invented orchestrated'
    .split(' ')
    .map((word) => new RegExp(String.raw`\b${word}\b`, 'iu')),
  /\b(?:co-?founded|vp|svp|evp|company-?wide|org(?:anization)?-?wide|phd|doctorate|single-?handedly)\b/iu,
  /\b(?:entire|whole)\s+company\b/iu,
  /\b(?:built|created)\s+from\s+scratch\b/iu,
  /\bled\s+(?:a|an|the|our|my|\d+|teams?|orgs?|engineering|company|compan(?:y|ies)|migration|effort|project)\b/iu,
];
const unitAliases = kvMap(
  '%=% percent=% pct=% percentage=% ms=ms millisecond=ms milliseconds=ms s=sec sec=sec secs=sec second=sec seconds=sec min=min mins=min minute=min minutes=min h=hr hr=hr hrs=hr hour=hr hours=hr d=day day=day days=day wk=week wks=week week=week weeks=week mo=month mos=month month=month months=month yr=year yrs=year year=year years=year k=k thousand=k m=m mm=m million=m b=b bn=b billion=b x=x bp=bps bps=bps',
);
const unitScaleAliases = new Set(['k', 'm', 'b']);
const unitConnectors = wordSet(
  'the a an of more less plus or and approx approximately about around',
);
const clauseBoundaryWords = wordSet(
  'in on at by for from with to via under over across using through after before during without than into onto that which while when where whilst alongside plus versus vs or nor besides except including excluding minus between among against toward towards together coupled combined accompanied wherein whereby also furthermore moreover additionally meanwhile simultaneously concurrently',
);
const unarySignRe =
  /(?:^|[^\p{L}\p{N})%−-])(?:([-−+])\s*[$€£¥]?|[$€£¥]([-−+])\s*|(negative|minus)\s+[$€£¥]?)$/iu;
const rangeLeftRe =
  /\d(?:[.,]\d+)?(?:%|(?:[℃℉]|°?[\p{L}]{1,6})|\s(?:k|m|mm|b|bn|ms|s|sec|secs|seconds?|min|mins|minutes?|h|hr|hrs|hours?|d|days?|wk|wks|weeks?|mo|mos|months?|yr|yrs|years?|x|bp|bps|kb|mb|gb|tb|pb|rps|qps|tps|us|ns|hz|khz|mhz|ghz))?$/iu;
const isRangeSep = (raw: string, head: string, seg: string) =>
  (raw === '-' || raw === '+') &&
  /\s/u.test(seg.slice(seg.indexOf(raw) + 1)) &&
  rangeLeftRe.test(head);
const signOf = (text: string, at: number): readonly ['' | '-' | '+', string] => {
  const before = text.slice(0, at);
  const hit = unarySignRe.exec(before);
  const raw = hit ? (hit[1] ?? hit[2] ?? hit[3] ?? '') : '';
  const head = hit ? before.slice(0, hit.index).trimEnd() : '';
  if (!hit || isRangeSep(raw, head, hit[0])) {
    return ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()];
  }
  return [raw === '+' ? '+' : '-', head];
};
const stripListBullets = (text: string): string => text.replaceAll(/^[ \t]*[-+*][ \t]+/gmu, '');
/** Every numeric token in `text`, stripped of thousands separators and preserving unary minus. */
export const numbersIn = (text: string): ReadonlyArray<string> => {
  const clean = stripListBullets(text);
  return [...clean.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)].map(
    (m) => `${signOf(clean, m.index)[0] === '-' ? '-' : ''}${m[0].replaceAll(',', '')}`,
  );
};
/** Whether `text` names a technology outside confirmed bank technologies and allowed missing list. */
export const namesUnconfirmed = (
  text: string,
  confirmed: ReadonlySet<string>,
  missing: ReadonlyArray<string>,
): boolean =>
  [...findTechnologies([text]), ...checkedNames(missing, [text])].some(
    (m) => !confirmed.has(m.key),
  );
const stemRules: ReadonlyArray<readonly [number, string, string]> =
  '6:ing: 6:ers: 6:er: 5:ed: 5:ies:y 5:es: 4:s:'.split(' ').map((e) => {
    const [m, s, r = ''] = e.split(':');
    return [Number(m), s ?? '', r] as const;
  });
function stem(word: string): string {
  const low = word.toLowerCase();
  const hit = stemRules.find(([min, suf]) => low.length >= min && low.endsWith(suf));
  const base = hit ? `${low.slice(0, -hit[1].length)}${hit[2]}` : low;
  return base.length >= 5 && base.endsWith('e') ? base.slice(0, -1) : base;
}
/** Normalized topic stems of `text`, dropping short function words and keeping digits. */
export function topicStemsOf(text: string): ReadonlyArray<string> {
  const stems: Array<string> = [];
  for (const [token] of text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
    if (/\d/u.test(token)) {
      stems.push(token);
    } else if (token.length >= 3 && !functionWords.has(token)) {
      stems.push(stem(token));
    }
  }
  return [...new Set(stems)];
}
/** Counts shared and total topic stems between `candidate` and `sources`. */
export function sharedStemStats(candidate: string, sources: ReadonlyArray<string>) {
  const candidateStems = topicStemsOf(candidate);
  const sourceSet = new Set(sources.flatMap(topicStemsOf));
  const shared = candidateStems.filter((token) => sourceSet.has(token)).length;
  return { shared, total: candidateStems.length, sourceCount: sourceSet.size };
}
type NumberOccurrence = {
  readonly digits: string;
  readonly plus: boolean;
  readonly rel: string;
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
  readonly subjectStems: ReadonlySet<string>;
};
const bareCoordSepRe = /^(?:[&+/]|and|or|nor)$/iu;
const metricActionVerbRe =
  /\b(?:cut(?:s|ting)?|reduc(?:e|ed|es|ing)|lower(?:ed|s|ing)?|drop(?:ped|s|ping)?|decreas(?:e|ed|es|ing)|shrink(?:s|ing)?|shrank|shrunk|minim(?:ize|ized|es|ing)|eliminat(?:e|ed|es|ing)|slash(?:ed|es|ing)?|halv(?:e|ed|es|ing)|fell|fall(?:s|en|ing)?|increas(?:e|ed|es|ing)|rais(?:e|ed|es|ing)|grow(?:s|n|ing)?|grew|boost(?:ed|s|ing)?|expand(?:ed|s|ing)?|maxim(?:ize|ized|es|ing)|doubl(?:e|ed|es|ing)|tripl(?:e|ed|es|ing)|achiev(?:e|ed|es|ing)|sav(?:e|ed|es|ing)|improv(?:e|ed|es|ing)|optim(?:ize|ized|es|ing)|scal(?:e|ed|es|ing)|handl(?:e|ed|es|ing)|process(?:ed|es|ing)?|ran|run(?:s|ning)?|serv(?:e|ed|es|ing)|reach(?:ed|es|ing)?|deliv(?:er|ered|ering)|maintain(?:ed|s|ing)?|manag(?:e|ed|es|ing)|led|drove|driv(?:e|en|es|ing)|creat(?:e|ed|es|ing)|add(?:ed|s|ing)?|remov(?:e|ed|es|ing)|fix(?:ed|es|ing)?|mov(?:e|ed|es|ing)|built|build(?:s|ing)?|ship(?:ped|s|ping)?|kept|keep(?:s|ing)?|caus(?:e|ed|es|ing)|prevent(?:ed|s|ing)?|avoid(?:ed|s|ing)?)\b/iu;
const prefixBeforeFirstNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';
const numberClauseSplitRe =
  /((?:(?<!\d)[.,:]|[.,:](?!\d)|[!?;–—()[\]\n]|--)+|\s+[&|]\s+|\s+\+\s+(?![\d$€£¥])|\s+\/\s+|(?:^|(?<=\s))-(?!\s*[\d$€£¥])\s*|\s*-(?!\s*[\d$€£¥])(?=\s|$|[.,;:!?])|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|as|because|since|when|whenever|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than)\b)/iu;
const unitSubjectExclusions = new Set([
  ...Object.keys(unitAliases).map((k) => stem(k)),
  ...Object.keys(unitAliases),
  ...wordSet(
    'yes well sure okay ok around approx approximately roughly nearly almost down up more less least most under below over above within now just only even still already later further today yesterday earlier soon always often seldom never ever here there once twice first second third last next then ago negative minus cut cuts cutting cutt reduc reduct lower drop drops dropping dropp decreas shrink shrank shrunk minim elimin slash halv fell fall fast short small increas rais grow grew grown growth boost expand maxim ris rose spik doubl tripl high slow long larg built build ship shipping shipp achiev kept keep sav improv optim scal handl process ran run running runn serv reach deliv maintain manag led drove driv creat add remov fix mov went got getting gett mad mak took tak hit hitting hitt stop stopping stopp',
  ),
]);
const nonAdverbLyStems = wordSet(
  'anomaly assembly daily family hourly monopoly monthly quarterly rally reply supply weekly yearly',
);
const isModifierAdverbStem = (tok: string) =>
  tok.length >= 5 && tok.endsWith('ly') && !nonAdverbLyStems.has(tok);
const rightTailVerbs = wordSet(
  'cutting reducing lowering dropping decreasing shrinking minimizing eliminating slashing halving increasing raising growing boosting expanding maximizing doubling tripling achieving saving improving optimizing delivering maintaining causing preventing avoiding removing fixing',
);
const isSubjectStem = (tok: string) =>
  !/^\d/u.test(tok) && !unitSubjectExclusions.has(tok) && !isModifierAdverbStem(tok);
const clauseSubjectStemsOf = (clauseText: string): ReadonlySet<string> =>
  new Set(topicStemsOf(clauseText).filter(isSubjectStem));

function collectTailUnits(
  tail: string,
  digits: string,
  aliasPairs: Array<string>,
  nounPairs: Array<string>,
) {
  const clause = tail.split(/[.!?,;:()[\]{}\n]|\d/u, 1)[0] ?? '';
  for (const wordMatch of clause.matchAll(/[\p{L}]{2,}/gu)) {
    const lower = wordMatch[0].toLowerCase();
    if (clauseBoundaryWords.has(lower)) {
      break;
    }
    if (unitConnectors.has(lower) || lower.endsWith('ly')) {
      continue;
    }
    const alias = unitAliases[lower];
    if (alias) {
      aliasPairs.push(`${digits}|${alias}`);
      if (!unitScaleAliases.has(alias)) {
        break;
      }
      continue;
    }
    nounPairs.push(`${digits}|${stem(lower)}`);
    if (nounPairs.length >= 2) {
      break;
    }
  }
}

function rightTailEnd(clauseText: string, afterNumIdx: number, nextMatchIdx: number): number {
  const span = clauseText.slice(afterNumIdx, nextMatchIdx);
  for (const wordMatch of span.matchAll(/[a-zA-Z]{2,}/gu)) {
    const lower = wordMatch[0].toLowerCase();
    if (clauseBoundaryWords.has(lower) || rightTailVerbs.has(lower)) {
      return afterNumIdx + wordMatch.index;
    }
  }
  return nextMatchIdx;
}

function clauseNumberOccurrencesOf(clauseText: string): ReadonlyArray<NumberOccurrence> {
  const matches = [
    ...clauseText.matchAll(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)(%|°?[\p{L}]+|[℃℉])?(?![\p{L}\p{N}])/gu,
    ),
  ];
  const occurrences: Array<NumberOccurrence> = [];
  for (const [idx, match] of matches.entries()) {
    const [sign, head] = signOf(clauseText, match.index);
    const digits = `${sign === '-' ? '-' : ''}${match[1].replaceAll(',', '')}`;
    const plus = sign === '+';
    const attached = (match[2] ?? '').toLowerCase();
    const attachedUnit = unitAliases[attached];
    const rel = canonicalRel(head.match(metricRelRe)?.[1] ?? '');
    const prev = matches[idx - 1];
    const winStart = prev ? prev.index + prev[0].length : 0;
    const after = match.index + match[0].length;
    const winEnd = rightTailEnd(clauseText, after, matches[idx + 1]?.index ?? clauseText.length);
    const subjectStems = clauseSubjectStemsOf(clauseText.slice(winStart, winEnd));
    const aliasPairs: Array<string> = [];
    const nounPairs: Array<string> = [];
    if (attachedUnit) {
      aliasPairs.push(`${digits}|${attachedUnit}`);
    } else if (attached !== '') {
      aliasPairs.push(`${digits}|${stem(attached)}`);
    }
    if (attached === '' || (attachedUnit && unitScaleAliases.has(attachedUnit))) {
      collectTailUnits(clauseText.slice(after), digits, aliasPairs, nounPairs);
    }
    occurrences.push({ digits, plus, rel, aliasPairs, nounPairs, subjectStems });
  }
  return occurrences;
}

type ParsedClause = {
  readonly clause: string;
  readonly sep: string;
  readonly occs: ReadonlyArray<NumberOccurrence>;
  readonly stems: ReadonlySet<string>;
};
type StemSet = ReadonlySet<string>;

const sentenceSplitRe = /(?:(?<!\d)\.(?!\d)|[!\n?])+/u;
const frontedSepRe = /^[,:([]+$/u;
const frontedCloseSepRe = /^[,:()[\]–—-]+$/u;
const intraClauseAdvSepRe =
  /^(?:also|then|still|even|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)$/iu;
const clausePronounRe = /\b(?:it|them|this|that|these|those)\b/iu;
const hasClauseAnchor = (c: string) => metricActionVerbRe.test(c) || clausePronounRe.test(c);
function findFrontedClause(
  parsed: ReadonlyArray<ParsedClause>,
  start: number,
  allowCloseParen: boolean,
): ParsedClause | undefined {
  let entered = false;
  for (const part of parsed.slice(start)) {
    const sepRe = allowCloseParen && !entered ? frontedCloseSepRe : frontedSepRe;
    if (!(sepRe.test(part.sep) || (entered && intraClauseAdvSepRe.test(part.sep)))) {
      return undefined;
    }
    entered = true;
    if (part.stems.size > 0 || hasClauseAnchor(part.clause)) {
      return part;
    }
  }
  return undefined;
}
function isInitialDelim(sep: string, parsed: ReadonlyArray<ParsedClause>, idx: number): boolean {
  if (!/[([–—-]/u.test(sep)) {
    return false;
  }
  const prev = parsed[idx - 1];
  if (!prev || prev.occs.length > 0 || hasClauseAnchor(prev.clause)) {
    return !prev;
  }
  return (
    prev.stems.size === 0 ||
    metricActionVerbRe.test(findFrontedClause(parsed, idx + 1, true)?.clause ?? '')
  );
}
function delimModeFor(part: ParsedClause, parsed: ReadonlyArray<ParsedClause>, idx: number) {
  const next = parsed[idx + 1];
  const isInitial = isInitialDelim(part.sep, parsed, idx);
  const dashFronted =
    /[–—-]/u.test(part.sep) && !/[([\])]/u.test(part.sep) && !!next && frontedSepRe.test(next.sep);
  const isStart = part.sep === '' || /^[;:]$/u.test(part.sep);
  const preferPrev =
    hasClauseAnchor(part.clause) || (/[([–—-]/u.test(part.sep) && !isInitial && !dashFronted);
  const nextStems: StemSet = preferPrev
    ? new Set()
    : (findFrontedClause(parsed, idx + 1, isInitial || isStart)?.stems ?? new Set());
  return { preferPrev, nextStems };
}
function expandQualified(res: StemSet, carry: StemSet, sent: StemSet, prev: StemSet): StemSet {
  const isStrictSub = (sub: StemSet, sup: StemSet) =>
    sub.size > 0 && sup.size > sub.size && [...sub].every((s) => sup.has(s));
  if (isStrictSub(res, carry)) {
    return carry;
  }
  return carry.size === 0 && sent.size === 0 && isStrictSub(res, prev) ? prev : res;
}
function sentenceNumberOccurrencesOf(sentence: string, prevSentenceSubjects: StemSet) {
  const rawParts = sentence.split(numberClauseSplitRe);
  const parsed: Array<ParsedClause> = rawParts
    .filter((_, idx) => idx % 2 === 0)
    .map((clause, p) => ({
      clause,
      sep: p > 0 ? (rawParts[p * 2 - 1] ?? '').trim() : '',
      occs: clauseNumberOccurrencesOf(clause),
      stems: clauseSubjectStemsOf(clause),
    }));
  let carry = new Set<string>();
  let sentenceSubjects: StemSet = new Set();
  const out: Array<NumberOccurrence> = [];
  for (const [i, part] of parsed.entries()) {
    if (part.occs.length === 0) {
      carry = new Set([...carry, ...part.stems]);
      sentenceSubjects = part.stems.size > 0 ? carry : sentenceSubjects;
      continue;
    }
    const joinCarry =
      carry.size > 0 &&
      bareCoordSepRe.test(part.sep) &&
      !metricActionVerbRe.test(prefixBeforeFirstNum(part.clause));
    const { preferPrev, nextStems } = delimModeFor(part, parsed, i);
    const clauseFallback = part.occs.length === 1 ? part.stems : undefined;
    for (const [occIdx, occ] of part.occs.entries()) {
      let resolved = occ.subjectStems;
      if (resolved.size > 0 && occIdx === 0 && joinCarry) {
        resolved = new Set([...carry, ...resolved]);
      } else if (resolved.size === 0) {
        const intra = part.occs
          .slice(occIdx + 1)
          .find((x) => x.subjectStems.size > 0)?.subjectStems;
        const order = preferPrev
          ? [carry, sentenceSubjects, intra, clauseFallback, prevSentenceSubjects]
          : [intra, nextStems, clauseFallback, carry, sentenceSubjects, prevSentenceSubjects];
        resolved = order.find((s) => s && s.size > 0) ?? prevSentenceSubjects;
      }
      resolved = expandQualified(resolved, carry, sentenceSubjects, prevSentenceSubjects);
      if (resolved.size > 0) {
        sentenceSubjects = resolved;
        carry = new Set();
      }
      out.push(resolved === occ.subjectStems ? occ : { ...occ, subjectStems: resolved });
    }
    carry = new Set();
  }
  const trailing = carry.size > 0 ? carry : sentenceSubjects;
  return { occs: out, nextPrev: trailing.size > 0 ? trailing : prevSentenceSubjects };
}

function numberOccurrencesOf(text: string): ReadonlyArray<NumberOccurrence> {
  let prev: StemSet = new Set();
  return stripListBullets(text)
    .split(sentenceSplitRe)
    .flatMap((sentence) => {
      const result = sentenceNumberOccurrencesOf(sentence, prev);
      prev = result.nextPrev;
      return result.occs;
    });
}

function matchesSourceOccurrence(
  cand: NumberOccurrence,
  src: NumberOccurrence,
  allSrc: StemSet,
  strictSubjects: boolean,
): boolean {
  if (
    cand.digits !== src.digits ||
    (cand.plus && !src.plus) ||
    (cand.rel !== '' && cand.rel !== src.rel)
  ) {
    return false;
  }
  const srcUnits = new Set([...src.aliasPairs, ...src.nounPairs]);
  if (
    cand.aliasPairs.some((pair) => !srcUnits.has(pair)) ||
    (cand.nounPairs.length > 0 && !cand.nounPairs.some((pair) => srcUnits.has(pair)))
  ) {
    return false;
  }
  if (cand.subjectStems.size === 0) {
    return src.subjectStems.size === 0;
  }
  if (src.subjectStems.size === 0) {
    return !strictSubjects && ![...cand.subjectStems].some((item) => allSrc.has(item));
  }
  let hasShared = false;
  let hasUnbacked = false;
  for (const item of cand.subjectStems) {
    if (src.subjectStems.has(item)) {
      hasShared = true;
    } else if (strictSubjects || allSrc.has(item)) {
      return false;
    } else {
      hasUnbacked = true;
    }
  }
  return (
    hasShared && (!hasUnbacked || [...src.subjectStems].every((s) => cand.subjectStems.has(s)))
  );
}

/** Whether `text` pairs any number with a unit, noun, relation, or subject metric not matched jointly in `sources`. */
export function hasNumberUnitMismatch(
  text: string,
  sources: ReadonlyArray<string>,
  strictSubjects = false,
): boolean {
  const sourceOccs = sources.flatMap(numberOccurrencesOf);
  const allSrc = new Set(sources.flatMap((src) => [...clauseSubjectStemsOf(src)]));
  return numberOccurrencesOf(text).some(
    (cand) => !sourceOccs.some((src) => matchesSourceOccurrence(cand, src, allSrc, strictSubjects)),
  );
}
