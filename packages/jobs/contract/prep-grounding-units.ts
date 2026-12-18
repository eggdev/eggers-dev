import { checkedNames, findTechnologies } from '@repo/bank/contract/technologies';

/**
 * Pure lexical stemming, shared-stem accounting, and number/unit pairing
 * helpers shared by interview prep and role-problem grounding checks.
 */

const functionWords = new Set([
  'about',
  'across',
  'after',
  'all',
  'also',
  'and',
  'are',
  'because',
  'been',
  'before',
  'being',
  'between',
  'both',
  'but',
  'can',
  'could',
  'did',
  'during',
  'each',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'into',
  'its',
  'onto',
  'our',
  'since',
  'some',
  'such',
  'than',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'through',
  'use',
  'used',
  'using',
  'very',
  'via',
  'was',
  'were',
  'what',
  'when',
  'where',
  'which',
  'while',
  'will',
  'with',
  'would',
  'you',
  'your',
]);

const clauseSplitRe = /[.!?;,\n–—]+|\b(?:and|but|however|though|although|while|whereas|yet)\b/iu;
const negationCueRe =
  /\b(?:no|not|never|neither|nor|without|zero|avoid(?:s|ed|ing)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed)?|skip(?:s|ped)?|oppose(?:s|d)?|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\b/iu;
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');
const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/iu;
const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|slower|longer|larger)\b/iu;

export const inflationTerms: ReadonlyArray<RegExp> = [
  /\bfounded\b/iu,
  /\bco-?founded\b/iu,
  /\bceo\b/iu,
  /\bcto\b/iu,
  /\bcfo\b/iu,
  /\bcoo\b/iu,
  /\b(?:vp|svp|evp)\b/iu,
  /\bexecutive\b/iu,
  /\b(?:entire|whole)\s+company\b/iu,
  /\bcompany-?wide\b/iu,
  /\borg(?:anization)?-?wide\b/iu,
  /\bdivision\b/iu,
  /\bdepartment\b/iu,
  /\bpatented\b/iu,
  /\b(?:phd|doctorate)\b/iu,
  /\b(?:built|created)\s+from\s+scratch\b/iu,
  /\bsingle-?handedly\b/iu,
  /\barchitected\b/iu,
  /\bmanaged\b/iu,
  /\bhired\b/iu,
  /\bmentored\b/iu,
  /\bsupervised\b/iu,
  /\bdirected\b/iu,
  /\bspearheaded\b/iu,
  /\boversaw\b/iu,
  /\bpioneered\b/iu,
  /\binvented\b/iu,
  /\borchestrated\b/iu,
  /\bled\s+(?:a|an|the|our|my|\d+|teams?|orgs?|engineering|company|compan(?:y|ies)|migration|effort|project)\b/iu,
];

const unitAliases: Readonly<Record<string, string>> = {
  '%': '%',
  percent: '%',
  pct: '%',
  percentage: '%',
  ms: 'ms',
  millisecond: 'ms',
  milliseconds: 'ms',
  s: 'sec',
  sec: 'sec',
  secs: 'sec',
  second: 'sec',
  seconds: 'sec',
  min: 'min',
  mins: 'min',
  minute: 'min',
  minutes: 'min',
  h: 'hr',
  hr: 'hr',
  hrs: 'hr',
  hour: 'hr',
  hours: 'hr',
  d: 'day',
  day: 'day',
  days: 'day',
  wk: 'week',
  wks: 'week',
  week: 'week',
  weeks: 'week',
  mo: 'month',
  mos: 'month',
  month: 'month',
  months: 'month',
  yr: 'year',
  yrs: 'year',
  year: 'year',
  years: 'year',
  k: 'k',
  thousand: 'k',
  mm: 'm',
  million: 'm',
  b: 'b',
  bn: 'b',
  billion: 'b',
  x: 'x',
};

const unitScaleAliases = new Set(['k', 'm', 'b']);

const unitConnectors = new Set([
  'the',
  'a',
  'an',
  'of',
  'more',
  'less',
  'plus',
  'or',
  'and',
  'approx',
  'approximately',
  'about',
  'around',
]);

const clauseBoundaryWords = new Set([
  'in',
  'on',
  'at',
  'by',
  'for',
  'from',
  'with',
  'to',
  'via',
  'under',
  'over',
  'across',
  'using',
  'through',
  'after',
  'before',
  'during',
  'without',
  'than',
  'into',
  'onto',
  'that',
  'which',
  'while',
  'when',
  'where',
]);

/** Every numeric token in `text`, stripped of thousands separators. */
export function numbersIn(text: string): ReadonlyArray<string> {
  return [...text.matchAll(/\d+(?:[.,]\d+)*/gu)].map((match) => match[0].replaceAll(',', ''));
}

/** Whether `text` names a technology outside confirmed bank technologies and allowed missing list. */
export function namesUnconfirmed(
  text: string,
  confirmed: ReadonlySet<string>,
  missing: ReadonlyArray<string>,
): boolean {
  return [...findTechnologies([text]), ...checkedNames(missing, [text])].some(
    (match) => !confirmed.has(match.key),
  );
}

function stem(word: string): string {
  let base = word.toLowerCase();
  if (base.length >= 6 && base.endsWith('ing')) {
    base = base.slice(0, -3);
  } else if (base.length >= 6 && base.endsWith('ers')) {
    base = base.slice(0, -3);
  } else if (base.length >= 6 && base.endsWith('er')) {
    base = base.slice(0, -2);
  } else if (base.length >= 5 && base.endsWith('ed')) {
    base = base.slice(0, -2);
  } else if (base.length >= 5 && base.endsWith('ies')) {
    base = `${base.slice(0, -3)}y`;
  } else if (base.length >= 5 && base.endsWith('es')) {
    base = base.slice(0, -2);
  } else if (base.length >= 4 && base.endsWith('s')) {
    base = base.slice(0, -1);
  }
  return base.length >= 5 && base.endsWith('e') ? base.slice(0, -1) : base;
}

function topicStemsOf(text: string): ReadonlyArray<string> {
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

function polarityStemsOf(texts: ReadonlyArray<string>): {
  readonly positive: ReadonlySet<string>;
  readonly negated: ReadonlySet<string>;
} {
  const positive = new Set<string>();
  const negated = new Set<string>();
  for (const text of texts) {
    for (const seg of text.toLowerCase().split(clauseSplitRe)) {
      for (const match of seg.matchAll(/[\p{L}\p{N}]+/gu)) {
        const token = match[0];
        const hasDigit = /\d/u.test(token);
        if (
          (!hasDigit && (token.length < 3 || functionWords.has(token))) ||
          negationWordRe.test(token)
        ) {
          continue;
        }
        const stemmed = hasDigit ? token : stem(token);
        if (negationCueRe.test(seg.slice(0, match.index))) {
          negated.add(stemmed);
        } else {
          positive.add(stemmed);
        }
      }
    }
  }
  return { positive, negated };
}

/** Whether `candidate` introduces a directional shift or negation polarity absent from `sources`. */
export function hasPolarityOrDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
): boolean {
  const joined = sources.join('\n');
  if (
    (decreaseDirRe.test(candidate) && !decreaseDirRe.test(joined)) ||
    (increaseDirRe.test(candidate) && !increaseDirRe.test(joined))
  ) {
    return true;
  }
  const candPol = polarityStemsOf([candidate]);
  const srcPol = polarityStemsOf(sources);
  for (const token of candPol.positive) {
    if (srcPol.negated.has(token) && !srcPol.positive.has(token)) {
      return true;
    }
  }
  for (const token of candPol.negated) {
    if (srcPol.positive.has(token) && !srcPol.negated.has(token)) {
      return true;
    }
  }
  return false;
}

/** Counts shared and total topic stems between `candidate` and `sources`. */
export function sharedStemStats(
  candidate: string,
  sources: ReadonlyArray<string>,
): { readonly shared: number; readonly total: number; readonly sourceCount: number } {
  const candidateStems = topicStemsOf(candidate);
  const sourceSet = new Set(sources.flatMap(topicStemsOf));
  let shared = 0;
  for (const token of candidateStems) {
    if (sourceSet.has(token)) {
      shared += 1;
    }
  }
  return { shared, total: candidateStems.length, sourceCount: sourceSet.size };
}

type NumberOccurrence = {
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
};

function numberOccurrencesOf(text: string): ReadonlyArray<NumberOccurrence> {
  const occurrences: Array<NumberOccurrence> = [];
  for (const match of text.matchAll(
    /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)(%|[a-zA-Z]+)?(?![\p{L}\p{N}])/gu,
  )) {
    const digits = match[1].replaceAll(',', '');
    const attached = (match[2] ?? '').toLowerCase();
    const attachedUnit = unitAliases[attached];
    const aliasPairs: Array<string> = [];
    const nounPairs: Array<string> = [];
    if (attachedUnit) {
      aliasPairs.push(`${digits}|${attachedUnit}`);
      if (!unitScaleAliases.has(attachedUnit)) {
        occurrences.push({ aliasPairs, nounPairs });
        continue;
      }
    } else if (attached !== '') {
      continue;
    }
    const tail = text.slice(match.index + match[0].length);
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
    occurrences.push({ aliasPairs, nounPairs });
  }
  return occurrences;
}

/** Whether `text` pairs any number with a unit or counted noun absent from `sources`. */
export function hasNumberUnitMismatch(text: string, sources: ReadonlyArray<string>): boolean {
  const known = new Set(
    sources.flatMap(numberOccurrencesOf).flatMap((occ) => [...occ.aliasPairs, ...occ.nounPairs]),
  );
  return numberOccurrencesOf(text).some(
    (occ) =>
      occ.aliasPairs.some((pair) => !known.has(pair)) ||
      (occ.nounPairs.length > 0 && !occ.nounPairs.some((pair) => known.has(pair))),
  );
}
