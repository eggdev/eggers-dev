import { checkedNames, findTechnologies } from '@repo/bank/contract/technologies';

/**
 * Pure lexical stemming, shared-stem accounting, and number/unit pairing
 * helpers shared by interview prep and role-problem grounding checks.
 */

const wordSet = (words: string) => new Set(words.split(' '));

const functionWords = wordSet(
  'about across after all also and are because been before being between both but can could did during each for from had has have how into its onto our since some such than that the their them then there they through use used using very via was were what when where which while will with would you your',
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
  '%=% percent=% pct=% percentage=% ms=ms millisecond=ms milliseconds=ms s=sec sec=sec secs=sec second=sec seconds=sec min=min mins=min minute=min minutes=min h=hr hr=hr hrs=hr hour=hr hours=hr d=day day=day days=day wk=week wks=week week=week weeks=week mo=month mos=month month=month months=month yr=year yrs=year year=year years=year k=k thousand=k mm=m million=m b=b bn=b billion=b x=x',
);

const unitScaleAliases = new Set(['k', 'm', 'b']);

const unitConnectors = wordSet(
  'the a an of more less plus or and approx approximately about around',
);

const clauseBoundaryWords = wordSet(
  'in on at by for from with to via under over across using through after before during without than into onto that which while when where whilst alongside plus versus vs or nor besides except including excluding minus between among against toward towards together coupled combined accompanied wherein whereby also furthermore moreover additionally meanwhile simultaneously concurrently',
);

/** Every numeric token in `text`, stripped of thousands separators. */
export const numbersIn = (text: string): ReadonlyArray<string> =>
  [...text.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)].map((m) => m[0].replaceAll(',', ''));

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
  '6:ing: 6:ers: 6:er: 5:ed: 5:ies:y 5:es: 4:s:'.split(' ').map((entry) => {
    const [minStr, suf, rep = ''] = entry.split(':');
    return [Number(minStr), suf ?? '', rep] as const;
  });

function stem(word: string): string {
  const low = word.toLowerCase();
  const hit = stemRules.find(([min, suf]) => low.length >= min && low.endsWith(suf));
  const base = hit ? `${low.slice(0, -hit[1].length)}${hit[2]}` : low;
  return base.length >= 5 && base.endsWith('e') ? base.slice(0, -1) : base;
}

/** Normalized topic stems of `text`, dropping short function words and keeping digits. */
export function topicStemsOf(text: string): ReadonlyArray<string> {
  const out: Array<string> = [];
  const seen = new Set<string>();
  for (const match of text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
    const token = match[0];
    const hasDigit = /\d/u.test(token);
    if (!hasDigit && (token.length < 3 || functionWords.has(token))) {
      continue;
    }
    const stemmed = hasDigit ? token : stem(token);
    if (!seen.has(stemmed)) {
      seen.add(stemmed);
      out.push(stemmed);
    }
  }
  return out;
}

/** Counts shared and total topic stems between `candidate` and `sources`. */
export function sharedStemStats(
  candidate: string,
  sources: ReadonlyArray<string>,
): { readonly shared: number; readonly total: number; readonly sourceCount: number } {
  const candidateStems = topicStemsOf(candidate);
  const sourceSet = new Set(sources.flatMap(topicStemsOf));
  const shared = candidateStems.filter((token) => sourceSet.has(token)).length;
  return { shared, total: candidateStems.length, sourceCount: sourceSet.size };
}

type NumberOccurrence = {
  readonly digits: string;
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
  /((?:(?<!\d)[.,:]|[.,:](?!\d)|[!?;–—()[\]\n]|--)+|\s+[&+|-]\s+|\s+\/\s+|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|as|because|since|when|whenever|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than)\b)/iu;

const unitSubjectExclusions = new Set([
  ...Object.keys(unitAliases).map((k) => stem(k)),
  ...Object.keys(unitAliases),
  ...wordSet(
    'down up more less least most under below over above within now just only even still already later further cut cuts cutting cutt reduc reduct lower drop drops dropping dropp decreas shrink shrank shrunk minim elimin slash halv fell fall fast short small increas rais grow grew grown growth boost expand maxim ris rose spik doubl tripl high slow long larg built build ship shipping shipp achiev kept keep sav improv optim scal handl process ran run running runn serv reach deliv maintain manag led drove driv creat add remov fix mov went got getting gett mad mak took tak hit hitting hitt stop stopping stopp',
  ),
]);

const rightTailVerbs = wordSet(
  'cutting reducing lowering dropping decreasing shrinking minimizing eliminating slashing halving increasing raising growing boosting expanding maximizing doubling tripling achieving saving improving optimizing delivering maintaining causing preventing avoiding removing fixing',
);

const clauseSubjectStemsOf = (clauseText: string): ReadonlySet<string> =>
  new Set(
    topicStemsOf(clauseText).filter(
      (tok) => !/^\d+(?:\.\d+)?$/u.test(tok) && !unitSubjectExclusions.has(tok),
    ),
  );

function collectTailUnits(
  tail: string,
  digits: string,
  aliasPairs: Array<string>,
  nounPairs: Array<string>,
) {
  const clause = tail.split(/[.!?,;:()[\]{}\n]|\d/u, 1)[0] ?? '';
  for (const wordMatch of clause.matchAll(/[a-zA-Z]{2,}/gu)) {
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
    ...clauseText.matchAll(/(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)(%|[a-zA-Z]+)?(?![\p{L}\p{N}])/gu),
  ];
  const occurrences: Array<NumberOccurrence> = [];
  for (const [idx, match] of matches.entries()) {
    const digits = match[1].replaceAll(',', '');
    const attached = (match[2] ?? '').toLowerCase();
    const attachedUnit = unitAliases[attached];
    const head = clauseText.slice(0, match.index).trimEnd();
    const relMatch = head.match(metricRelRe);
    const rel = relMatch?.[1] ? canonicalRel(relMatch[1]) : '';
    const prev = matches[idx - 1];
    const winStart = prev ? prev.index + prev[0].length : 0;
    const afterNumIdx = match.index + match[0].length;
    const nextMatchIdx = matches[idx + 1]?.index ?? clauseText.length;
    const winEnd = rightTailEnd(clauseText, afterNumIdx, nextMatchIdx);
    const subjectStems = clauseSubjectStemsOf(clauseText.slice(winStart, winEnd));
    const aliasPairs: Array<string> = [];
    const nounPairs: Array<string> = [];
    if (attachedUnit) {
      aliasPairs.push(`${digits}|${attachedUnit}`);
      if (!unitScaleAliases.has(attachedUnit)) {
        occurrences.push({ digits, rel, aliasPairs, nounPairs, subjectStems });
        continue;
      }
    } else if (attached !== '') {
      continue;
    }
    collectTailUnits(clauseText.slice(afterNumIdx), digits, aliasPairs, nounPairs);
    occurrences.push({ digits, rel, aliasPairs, nounPairs, subjectStems });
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

function delimModeFor(part: ParsedClause, prev?: ParsedClause, next?: ParsedClause) {
  const isDelim = /[([–—-]/u.test(part.sep);
  const isInitial =
    isDelim &&
    (!prev || (prev.stems.size === 0 && prev.occs.length === 0 && !hasClauseAnchor(prev.clause)));
  const isDashBeforeFronted =
    /[–—-]/u.test(part.sep) &&
    !/[([\])]/u.test(part.sep) &&
    next !== undefined &&
    frontedSepRe.test(next.sep);
  const isStart = part.sep === '' || /^[;:]$/u.test(part.sep);
  const preferPrev =
    hasClauseAnchor(part.clause) || (isDelim && !isInitial && !isDashBeforeFronted);
  return { preferPrev, allowClose: isInitial || isStart };
}

function nextClauseStems(
  parsed: ReadonlyArray<ParsedClause>,
  start: number,
  allowCloseParen = false,
): StemSet {
  let entered = false;
  for (const part of parsed.slice(start)) {
    const sepRe = allowCloseParen && !entered ? frontedCloseSepRe : frontedSepRe;
    if (!(sepRe.test(part.sep) || (entered && intraClauseAdvSepRe.test(part.sep)))) {
      return new Set();
    }
    entered = true;
    if (part.stems.size > 0 || hasClauseAnchor(part.clause)) {
      return part.stems;
    }
  }
  return new Set();
}

const pickInherited = (candidates: ReadonlyArray<StemSet | undefined>, fallback: StemSet) =>
  candidates.find((s) => s && s.size > 0) ?? fallback;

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
      for (const stemWord of part.stems) {
        carry.add(stemWord);
      }
      if (part.stems.size > 0) {
        sentenceSubjects = carry;
      }
      continue;
    }
    const joinCarry =
      carry.size > 0 &&
      bareCoordSepRe.test(part.sep) &&
      !metricActionVerbRe.test(prefixBeforeFirstNum(part.clause));
    const { preferPrev, allowClose } = delimModeFor(part, parsed[i - 1], parsed[i + 1]);
    const nextStems = preferPrev ? new Set<string>() : nextClauseStems(parsed, i + 1, allowClose);
    for (const [occIdx, occ] of part.occs.entries()) {
      let resolved = occ.subjectStems;
      if (resolved.size > 0 && occIdx === 0 && joinCarry) {
        resolved = new Set([...carry, ...resolved]);
      } else if (resolved.size === 0) {
        const intra = part.occs
          .slice(occIdx + 1)
          .find((x) => x.subjectStems.size > 0)?.subjectStems;
        const order = preferPrev
          ? [carry, sentenceSubjects, intra, prevSentenceSubjects]
          : [intra, nextStems, carry, sentenceSubjects, prevSentenceSubjects];
        resolved = pickInherited(order, prevSentenceSubjects);
      }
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
  const out: Array<NumberOccurrence> = [];
  let prevSentenceSubjects: ReadonlySet<string> = new Set();
  for (const sentence of text.split(sentenceSplitRe)) {
    const result = sentenceNumberOccurrencesOf(sentence, prevSentenceSubjects);
    out.push(...result.occs);
    prevSentenceSubjects = result.nextPrev;
  }
  return out;
}

function matchesSourceOccurrence(
  cand: NumberOccurrence,
  src: NumberOccurrence,
  allSourceSubjects: ReadonlySet<string>,
  strictSubjects: boolean,
): boolean {
  if (cand.digits !== src.digits || (cand.rel !== '' && cand.rel !== src.rel)) {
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
    return !strictSubjects || src.subjectStems.size === 0;
  }
  if (src.subjectStems.size === 0) {
    return !strictSubjects && ![...cand.subjectStems].some((item) => allSourceSubjects.has(item));
  }
  let hasShared = false;
  let hasUnbacked = false;
  for (const item of cand.subjectStems) {
    if (src.subjectStems.has(item)) {
      hasShared = true;
    } else if (strictSubjects || allSourceSubjects.has(item)) {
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
