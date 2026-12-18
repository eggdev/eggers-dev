/**
 * Signed number extraction and clause-scoped metric-to-subject pairing
 * for Studio chat fact additions, corrections, and profile updates.
 */

const wordSet = (words: string) => new Set(words.split(' '));
const kvMap = (raw: string): Readonly<Record<string, string>> =>
  Object.fromEntries(raw.split(' ').map((pair) => pair.replaceAll('_', ' ').split('=')));

const stopWords = wordSet(
  'about across after all also and are as at be been before being between both but can could did during each for from had has have he her his how in into is it its more my of on or our per prefer she since some such than that the their them then there they this those through to use used using very via want was we were what when where which while who whom whose why will with would you your',
);
const metricRelRe =
  /\b(down\s+to|up\s+to|more\s+than|less\s+than|at\s+least|at\s+most|by|to|from|under|below|over|above|within|at)\s*$/iu;
const canonicalRels = kvMap(
  'down_to=to below=under less_than=under above=over more_than=over up_to=at-most at_most=at-most at_least=at-least',
);
const canonicalRel = (raw: string): string => {
  const norm = raw.toLowerCase().replaceAll(/\s+/gu, ' ').trim();
  return canonicalRels[norm] ?? norm;
};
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
const subjectExclusions = new Set([
  ...Object.keys(unitAliases),
  ...wordSet(
    'yes well sure okay ok around approx approximately roughly nearly almost down up more less least most under below over above within now just only even still already later further today yesterday earlier soon always often seldom never ever here there once twice first second third last next then ago negative minus cut cuts cutting reduce reduced reduces reducing lower lowered lowers lowering drop dropped drops dropping decrease decreased decreases decreasing fell fall increase increased increases increasing raise raised raises raising grow grew grown growth boost boosted expand maximize rise rose spike double triple high slow long large build built ship shipped achieve achieved keep kept save saved improve improved optimize scale scaled handle handled process processed run ran serve served reach reached deliver delivered maintain maintained manage managed led drove drive create created add added remove removed fix fixed move moved went got get make made take took hit stop stopped',
  ),
]);
const nonAdverbLy = wordSet(
  'anomaly assembly daily family hourly monopoly monthly quarterly rally reply supply weekly yearly',
);
const unarySignRe =
  /(?:^|[^\p{L}\p{N})%−-])(?:([-−+])\s*[$€£¥]?|[$€£¥]([-−+])\s*|(negative|minus)\s+[$€£¥]?)$/iu;
const rangeLeftRe =
  /\d(?:[.,]\d+)?(?:%|(?:[℃℉]|°?[\p{L}]{1,6})|\s(?:k|m|mm|b|bn|ms|s|sec|secs|seconds?|min|mins|minutes?|h|hr|hrs|hours?|d|days?|wk|wks|weeks?|mo|mos|months?|yr|yrs|years?|x|bp|bps|kb|mb|gb|tb|pb|rps|qps|tps|us|ns|hz|khz|mhz|ghz))?$/iu;
const clauseSplitRe =
  /(?:(?<!\d)[.,:]|[.,:](?!\d)|[!?;–—()[\]\n]|--)+\s*|\s+[&|]\s+|\s+\+\s+(?![\d$€£¥])|\s+\/\s+|(?:^|(?<=\s))-(?!\s*[\d$€£¥])\s*|\s*-(?!\s*[\d$€£¥])(?=\s|$|[.,;:!?])|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|as|because|since|when|whenever|where|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b\s*/giu;
const sentenceSplitRe = /(?:(?<!\d)\.(?!\d)|[!\n?])+/u;

function signOf(text: string, at: number): readonly ['' | '-' | '+', string] {
  const before = text.slice(0, at);
  const hit = unarySignRe.exec(before);
  if (!hit) {
    return ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()];
  }
  const raw = hit[1] ?? hit[2] ?? hit[3] ?? '';
  const head = before.slice(0, hit.index).trimEnd();
  if (
    (raw === '-' || raw === '+') &&
    /\s/u.test(hit[0].slice(hit[0].indexOf(raw) + 1)) &&
    rangeLeftRe.test(head)
  ) {
    return ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()];
  }
  return [raw === '+' ? '+' : '-', head];
}

function stemWord(word: string): string {
  const low = word.toLowerCase();
  if (low.length >= 6 && low.endsWith('ing')) {
    return low.slice(0, -3);
  }
  if (low.length >= 6 && low.endsWith('ers')) {
    return low.slice(0, -3);
  }
  if (low.length >= 6 && low.endsWith('er')) {
    return low.slice(0, -2);
  }
  if (low.length >= 5 && low.endsWith('ed')) {
    return low.slice(0, -2);
  }
  if (low.length >= 5 && low.endsWith('ies')) {
    return `${low.slice(0, -3)}y`;
  }
  if (low.length >= 5 && low.endsWith('es')) {
    return low.slice(0, -2);
  }
  if (low.length >= 4 && low.endsWith('s')) {
    return low.slice(0, -1);
  }
  return low;
}

function subjectStemsOf(text: string): ReadonlySet<string> {
  const out = new Set<string>();
  for (const [token] of text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
    if (token.length < 3 || /^\d/u.test(token) || stopWords.has(token)) {
      continue;
    }
    const stemmed = stemWord(token);
    if (
      subjectExclusions.has(token) ||
      subjectExclusions.has(stemmed) ||
      (stemmed.length >= 5 && stemmed.endsWith('ly') && !nonAdverbLy.has(stemmed))
    ) {
      continue;
    }
    out.add(stemmed);
  }
  return out;
}

const stripListBullets = (text: string): string => text.replaceAll(/^[ \t]*[-+*][ \t]+/gmu, '');

/** Extracts signed numeric tokens from chat text while leaving binary ranges unsigned. */
export const chatNumbersIn = (text: string): ReadonlyArray<string> => {
  const clean = stripListBullets(text);
  return [...clean.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)].map(
    (m) => `${signOf(clean, m.index)[0] === '-' ? '-' : ''}${m[0].replaceAll(',', '')}`,
  );
};

type ChatOccurrence = {
  readonly digits: string;
  readonly plus: boolean;
  readonly rel: string;
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
  readonly subjectStems: ReadonlySet<string>;
};

function tailUnitsOf(
  tail: string,
  digits: string,
  aliasPairs: Array<string>,
  nounPairs: Array<string>,
) {
  const clause = tail.split(/[.!?,;:()[\]{}\n]|\d/u, 1)[0] ?? '';
  for (const m of clause.matchAll(/[\p{L}]{2,}/gu)) {
    const lower = m[0].toLowerCase();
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
    nounPairs.push(`${digits}|${stemWord(lower)}`);
    if (nounPairs.length >= 2) {
      break;
    }
  }
}

function rightTailEnd(clauseText: string, afterIdx: number, nextIdx: number): number {
  for (const m of clauseText.slice(afterIdx, nextIdx).matchAll(/[a-zA-Z]{2,}/gu)) {
    if (clauseBoundaryWords.has(m[0].toLowerCase())) {
      return afterIdx + m.index;
    }
  }
  return nextIdx;
}

function clauseOccurrencesOf(clauseText: string): ReadonlyArray<ChatOccurrence> {
  const matches = [
    ...clauseText.matchAll(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)(%|°?[\p{L}]+|[℃℉])?(?![\p{L}\p{N}])/gu,
    ),
  ];
  const out: Array<ChatOccurrence> = [];
  for (const [idx, m] of matches.entries()) {
    const [sign, head] = signOf(clauseText, m.index);
    const digits = `${sign === '-' ? '-' : ''}${m[1].replaceAll(',', '')}`;
    const plus = sign === '+';
    const attached = (m[2] ?? '').toLowerCase();
    const attachedUnit = unitAliases[attached];
    const rel = canonicalRel(head.match(metricRelRe)?.[1] ?? '');
    const prev = matches[idx - 1];
    const winStart = prev ? prev.index + prev[0].length : 0;
    const afterIdx = m.index + m[0].length;
    const winEnd = rightTailEnd(clauseText, afterIdx, matches[idx + 1]?.index ?? clauseText.length);
    const subjectStems = subjectStemsOf(clauseText.slice(winStart, winEnd));
    const aliasPairs: Array<string> = [];
    const nounPairs: Array<string> = [];
    if (attachedUnit) {
      aliasPairs.push(`${digits}|${attachedUnit}`);
      if (!unitScaleAliases.has(attachedUnit)) {
        out.push({ digits, plus, rel, aliasPairs, nounPairs, subjectStems });
        continue;
      }
    } else if (attached !== '') {
      aliasPairs.push(`${digits}|${stemWord(attached)}`);
      out.push({ digits, plus, rel, aliasPairs, nounPairs, subjectStems });
      continue;
    }
    tailUnitsOf(clauseText.slice(afterIdx), digits, aliasPairs, nounPairs);
    out.push({ digits, plus, rel, aliasPairs, nounPairs, subjectStems });
  }
  return out;
}

const isStrictSubsetOf = (sub: ReadonlySet<string>, sup: ReadonlySet<string>): boolean =>
  sub.size > 0 && sup.size > sub.size && [...sub].every((s) => sup.has(s));

function numberOccurrencesOf(text: string): ReadonlyArray<ChatOccurrence> {
  const out: Array<ChatOccurrence> = [];
  let prevSentenceSubjects: ReadonlySet<string> = new Set();
  for (const sentence of stripListBullets(text).split(sentenceSplitRe)) {
    let carry = new Set<string>();
    let sentenceSubjects: ReadonlySet<string> = new Set();
    for (const clause of sentence.split(clauseSplitRe)) {
      const occs = clauseOccurrencesOf(clause);
      if (occs.length === 0) {
        for (const s of subjectStemsOf(clause)) {
          carry.add(s);
        }
        if (carry.size > 0) {
          sentenceSubjects = carry;
        }
        continue;
      }
      const clauseFallback = occs.length === 1 ? subjectStemsOf(clause) : undefined;
      for (const [idx, occ] of occs.entries()) {
        const intra = occs.slice(idx + 1).find((x) => x.subjectStems.size > 0)?.subjectStems;
        let resolved =
          [
            occ.subjectStems,
            carry,
            intra,
            clauseFallback,
            sentenceSubjects,
            prevSentenceSubjects,
          ].find((s) => s && s.size > 0) ?? prevSentenceSubjects;
        if (isStrictSubsetOf(resolved, carry)) {
          resolved = carry;
        } else if (
          carry.size === 0 &&
          sentenceSubjects.size === 0 &&
          isStrictSubsetOf(resolved, prevSentenceSubjects)
        ) {
          resolved = prevSentenceSubjects;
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
    if (trailing.size > 0) {
      prevSentenceSubjects = trailing;
    }
  }
  return out;
}

function matchesChatOccurrence(
  cand: ChatOccurrence,
  src: ChatOccurrence,
  otherNumSubjects: ReadonlySet<string>,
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
    cand.aliasPairs.some((p) => !srcUnits.has(p)) ||
    (cand.nounPairs.length > 0 && !cand.nounPairs.some((p) => srcUnits.has(p)))
  ) {
    return false;
  }
  if (cand.subjectStems.size === 0) {
    return src.subjectStems.size === 0;
  }
  if (src.subjectStems.size === 0) {
    return ![...cand.subjectStems].some((item) => otherNumSubjects.has(item));
  }
  let shared = false;
  for (const item of cand.subjectStems) {
    if (src.subjectStems.has(item)) {
      shared = true;
    } else if (otherNumSubjects.has(item)) {
      return false;
    }
  }
  return shared;
}

/** Whether `candidate` binds any number to the wrong sign, unit, relation, or subject in `sources`. */
export function hasChatMetricMismatch(candidate: string, sources: ReadonlyArray<string>): boolean {
  const sourceOccs = sources.flatMap(numberOccurrencesOf);
  const otherNumSubjects = new Set(sourceOccs.flatMap((src) => [...src.subjectStems]));
  return numberOccurrencesOf(candidate).some(
    (cand) => !sourceOccs.some((src) => matchesChatOccurrence(cand, src, otherNumSubjects)),
  );
}
