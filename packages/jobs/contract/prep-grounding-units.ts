import { checkedNames, findTechnologies } from '@repo/bank/contract/technologies';

/**
 * Pure lexical stemming, shared-stem accounting, and number/unit pairing
 * helpers shared by interview prep and role-problem grounding checks.
 */

const functionWords = new Set(
  'about across after all also and are because been before being between both but can could did during each for from had has have how into its onto our since some such than that the their them then there they through use used using very via was were what when where which while will with would you your'.split(
    ' ',
  ),
);

const metricRelRe =
  /\b(down\s+to|up\s+to|more\s+than|less\s+than|at\s+least|at\s+most|by|to|from|under|below|over|above|within|at)\s*$/iu;

const canonicalRels: Readonly<Record<string, string>> = Object.fromEntries(
  'down_to=to below=under less_than=under above=over more_than=over up_to=at-most at_most=at-most at_least=at-least'
    .split(' ')
    .map((pair) => pair.replace('_', ' ').split('=')),
);

const canonicalRel = (raw: string): string => {
  const norm = raw.toLowerCase().replaceAll(/\s+/gu, ' ').trim();
  return canonicalRels[norm] ?? norm;
};

export const inflationTerms: ReadonlyArray<RegExp> = [
  ...'founded ceo cto cfo coo executive division department patented architected managed hired mentored supervised directed spearheaded oversaw pioneered invented orchestrated'
    .split(' ')
    .map((word) => new RegExp(String.raw`\b${word}\b`, 'iu')),
  /\bco-?founded\b/iu,
  /\b(?:vp|svp|evp)\b/iu,
  /\b(?:entire|whole)\s+company\b/iu,
  /\bcompany-?wide\b/iu,
  /\borg(?:anization)?-?wide\b/iu,
  /\b(?:phd|doctorate)\b/iu,
  /\b(?:built|created)\s+from\s+scratch\b/iu,
  /\bsingle-?handedly\b/iu,
  /\bled\s+(?:a|an|the|our|my|\d+|teams?|orgs?|engineering|company|compan(?:y|ies)|migration|effort|project)\b/iu,
];

const unitAliases: Readonly<Record<string, string>> = Object.fromEntries(
  '%=% percent=% pct=% percentage=% ms=ms millisecond=ms milliseconds=ms s=sec sec=sec secs=sec second=sec seconds=sec min=min mins=min minute=min minutes=min h=hr hr=hr hrs=hr hour=hr hours=hr d=day day=day days=day wk=week wks=week week=week weeks=week mo=month mos=month month=month months=month yr=year yrs=year year=year years=year k=k thousand=k mm=m million=m b=b bn=b billion=b x=x'
    .split(' ')
    .map((pair) => pair.split('=')),
);

const unitScaleAliases = new Set(['k', 'm', 'b']);

const unitConnectors = new Set(
  'the a an of more less plus or and approx approximately about around'.split(' '),
);

const clauseBoundaryWords = new Set(
  'in on at by for from with to via under over across using through after before during without than into onto that which while when where whilst alongside plus versus vs or nor besides except including excluding minus between among against toward towards together coupled combined accompanied wherein whereby also furthermore moreover additionally meanwhile simultaneously concurrently'.split(
    ' ',
  ),
);

/** Every numeric token in `text`, stripped of thousands separators. */
export function numbersIn(text: string): ReadonlyArray<string> {
  return [...text.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)].map((match) =>
    match[0].replaceAll(',', ''),
  );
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
  if (base.length >= 6 && (base.endsWith('ing') || base.endsWith('ers'))) {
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
  let shared = 0;
  for (const token of candidateStems) {
    if (sourceSet.has(token)) {
      shared += 1;
    }
  }
  return { shared, total: candidateStems.length, sourceCount: sourceSet.size };
}

type NumberOccurrence = {
  readonly digits: string;
  readonly rel: string;
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
  readonly subjectStems: ReadonlySet<string>;
};

const numberClauseSplitRe =
  /(?:(?<!\d)[.,:]|[.,:](?!\d)|[!?;–—()[\]\n])+|\s+[&+|-]\s+|\s+\/\s+|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|as|because|since|when|whenever|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than)\b/iu;

const unitSubjectExclusions = new Set([
  ...Object.keys(unitAliases).map((k) => stem(k)),
  ...Object.keys(unitAliases),
  ...'down up more less least most under below over above within cut cuts cutting cutt reduc reduct lower drop drops dropping dropp decreas shrink shrank shrunk minim elimin slash halv fell fall fast short small increas rais grow grew grown growth boost expand maxim ris rose spik doubl tripl high slow long larg built build ship shipping shipp achiev kept keep sav improv optim scal handl process ran run running runn serv reach deliv maintain manag led drove driv creat add remov fix mov went got getting gett mad mak took tak hit hitting hitt stop stopping stopp'.split(
    ' ',
  ),
]);

const rightTailVerbs = new Set(
  'cutting reducing lowering dropping decreasing shrinking minimizing eliminating slashing halving increasing raising growing boosting expanding maximizing doubling tripling achieving saving improving optimizing delivering maintaining causing preventing avoiding removing fixing'.split(
    ' ',
  ),
);

function clauseSubjectStemsOf(clauseText: string): ReadonlySet<string> {
  const stems = new Set<string>();
  for (const token of topicStemsOf(clauseText)) {
    if (/^\d+(?:\.\d+)?$/u.test(token) || unitSubjectExclusions.has(token)) {
      continue;
    }
    stems.add(token);
  }
  return stems;
}

function collectTailUnits(
  tail: string,
  digits: string,
  aliasPairs: Array<string>,
  nounPairs: Array<string>,
): void {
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
  for (let idx = 0; idx < matches.length; idx += 1) {
    const match = matches[idx];
    if (!match) {
      continue;
    }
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
  readonly occs: ReadonlyArray<NumberOccurrence>;
  readonly stems: ReadonlySet<string>;
};

const sentenceSplitRe = /(?:(?<!\d)\.(?!\d)|[!\n?])+/u;

function nextClauseStems(parsed: ReadonlyArray<ParsedClause>, start: number): ReadonlySet<string> {
  const stems = new Set<string>();
  for (let i = start; i < parsed.length; i += 1) {
    const part = parsed[i];
    if (!part) {
      break;
    }
    if (part.occs.length > 0) {
      return stems.size > 0 ? stems : part.stems;
    }
    for (const s of part.stems) {
      stems.add(s);
    }
  }
  return stems;
}

function resolveInheritedSubjects(
  carry: ReadonlySet<string>,
  subj: ReadonlySet<string>,
  occs: ReadonlyArray<NumberOccurrence>,
  idx: number,
  parsed: ReadonlyArray<ParsedClause>,
  nextIdx: number,
  prev: ReadonlySet<string>,
): ReadonlySet<string> {
  if (carry.size > 0) {
    return carry;
  }
  if (subj.size > 0) {
    return subj;
  }
  const intra = occs.slice(idx + 1).find((item) => item.subjectStems.size > 0)?.subjectStems;
  if (intra) {
    return intra;
  }
  const next = nextClauseStems(parsed, nextIdx);
  return next.size > 0 ? next : prev;
}

function sentenceNumberOccurrencesOf(
  sentence: string,
  prevSentenceSubjects: ReadonlySet<string>,
): { readonly occs: ReadonlyArray<NumberOccurrence>; readonly trailingStems: ReadonlySet<string> } {
  const parsed: ReadonlyArray<ParsedClause> = sentence.split(numberClauseSplitRe).map((clause) => ({
    occs: clauseNumberOccurrencesOf(clause),
    stems: clauseSubjectStemsOf(clause),
  }));
  let carry = new Set<string>();
  let sentenceSubjects: ReadonlySet<string> = new Set();
  const out: Array<NumberOccurrence> = [];
  for (let i = 0; i < parsed.length; i += 1) {
    const part = parsed[i];
    if (!part) {
      continue;
    }
    if (part.occs.length === 0) {
      for (const stemWord of part.stems) {
        carry.add(stemWord);
      }
      if (part.stems.size > 0) {
        sentenceSubjects = carry;
      }
      continue;
    }
    for (let occIdx = 0; occIdx < part.occs.length; occIdx += 1) {
      const occ = part.occs[occIdx];
      if (!occ) {
        continue;
      }
      const resolved =
        occ.subjectStems.size > 0
          ? occ.subjectStems
          : resolveInheritedSubjects(
              carry,
              sentenceSubjects,
              part.occs,
              occIdx,
              parsed,
              i + 1,
              prevSentenceSubjects,
            );
      if (resolved.size > 0) {
        sentenceSubjects = resolved;
      }
      out.push(resolved === occ.subjectStems ? occ : { ...occ, subjectStems: resolved });
    }
    carry = new Set();
  }
  return { occs: out, trailingStems: carry };
}

function numberOccurrencesOf(text: string): ReadonlyArray<NumberOccurrence> {
  const out: Array<NumberOccurrence> = [];
  let prevSentenceSubjects: ReadonlySet<string> = new Set();
  for (const sentence of text.split(sentenceSplitRe)) {
    const result = sentenceNumberOccurrencesOf(sentence, prevSentenceSubjects);
    out.push(...result.occs);
    prevSentenceSubjects = result.occs.length === 0 ? result.trailingStems : new Set();
  }
  return out;
}

function matchesSourceOccurrence(
  cand: NumberOccurrence,
  src: NumberOccurrence,
  allSourceSubjects: ReadonlySet<string>,
): boolean {
  if (cand.digits !== src.digits) {
    return false;
  }
  if (cand.rel !== '' && cand.rel !== src.rel) {
    return false;
  }
  const srcUnits = new Set([...src.aliasPairs, ...src.nounPairs]);
  if (cand.aliasPairs.some((pair) => !srcUnits.has(pair))) {
    return false;
  }
  if (cand.nounPairs.length > 0 && !cand.nounPairs.some((pair) => srcUnits.has(pair))) {
    return false;
  }
  if (cand.subjectStems.size > 0 && src.subjectStems.size > 0) {
    let hasShared = false;
    for (const item of cand.subjectStems) {
      if (src.subjectStems.has(item)) {
        hasShared = true;
      } else if (allSourceSubjects.has(item)) {
        return false;
      }
    }
    if (!hasShared) {
      return false;
    }
  }
  return true;
}

/** Whether `text` pairs any number with a unit, noun, relation, or subject metric not matched jointly in `sources`. */
export function hasNumberUnitMismatch(text: string, sources: ReadonlyArray<string>): boolean {
  const sourceOccs = sources.flatMap(numberOccurrencesOf);
  const allSourceSubjects = new Set(sourceOccs.flatMap((occ) => [...occ.subjectStems]));
  return numberOccurrencesOf(text).some(
    (cand) => !sourceOccs.some((src) => matchesSourceOccurrence(cand, src, allSourceSubjects)),
  );
}
