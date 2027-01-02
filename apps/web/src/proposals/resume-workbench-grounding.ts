import * as DateGrounding from '@/src/proposals/resume-workbench-date-grounding';
import * as PrepGrounding from '@/src/proposals/resume-workbench-prep-grounding';
import * as RoleGrounding from '@/src/proposals/resume-workbench-role-grounding';
import * as VerbGrounding from '@/src/proposals/resume-workbench-verb-grounding';

const comparatorNumberPattern =
  /(?:(?:sub-|under\s+|below\s+|within\s+|over\s+|above\s+|[<>]=?\s*))?\d+(?:,\d{3})*(?:\.\d+)?(?:%\+|%|\+|ms|[mMkK]\b)?/giu;

const negationPattern =
  /\b(?:instead\s+of|rather\s+than|no\s+longer|no|not|never|none|neither|nor|without|zero|lacks|lacking|omits|omitting)\b|\b[a-z]+n['’]t\b/giu;
const articleWords = new Set(['a', 'an', 'the']);
// No hyphen guards: cadence words bind inside compounds too ("monthly-permits"),
// so a hyphenated cadence cannot smuggle an unbound number unit.
const cadenceWordPattern =
  /\b(?:hourly|hour|daily|day|weekly|biweekly|week|monthly|month|quarterly|quarter|yearly|annual|annually|year)\b/giu;
const npClauseSplit =
  /[.,;()–—]|(?<!-)\b(?:and|or|so|that|which|where|when|while|because|instead|with|across|into|from|for|by|on|in|at|to|of|after|before|during|replacing|eliminating|reviewed|notifying|keeping|covering|indexing|serving)\b(?!-)/iu;
const adverbialNextWords = new Set(
  'a across an and are as at birch mina built by covering delivered directed eliminated eliminating enabled enforced engineered for from in indexes indexing into is keeping led lumen of on or over per replaced replacing rolled runs serving shipped shipping so the through to unified under using kitefern while with within'.split(
    ' ',
  ),
);
const adverbialPrevWords = new Set(['a', 'an', 'each', 'every', 'per']);
const clauseVerbPattern = new RegExp(`\\b(?:${VerbGrounding.clauseVerbSource})\\b`, 'iu');
const vpCoordSplitPattern = new RegExp(
  `\\b(?:and|or|but|so|while)\\s+(?=(?:${VerbGrounding.clauseVerbSource})\\b)|,\\s*(?=(?:${VerbGrounding.clauseVerbSource})\\b)`,
  'giu',
);

const phraseBreakPattern = new RegExp(
  `[.,;()–—]|(?<!-)\\b(?:and|or|instead|so|of|for|from|into|with|across|by|on|in|at|to|that|which|where|while|during|under|below|within|over|above|was|were|be|been|being|has|have|had|backed|${VerbGrounding.clauseVerbSource})\\b(?!-)`,
  'iu',
);

function canonicalizeNumericClaim(raw: string): string {
  const compact = raw.trim().toLowerCase().replaceAll(',', '').replaceAll(/\s+/gu, ' ');
  if (
    compact.startsWith('sub-') ||
    compact.startsWith('under ') ||
    compact.startsWith('below ') ||
    compact.startsWith('< ') ||
    (compact.startsWith('<') && !compact.startsWith('<='))
  ) {
    const rest = compact.replace(/^(?:sub-|under |below |<\s*)/u, '');
    return `<${rest}`;
  }
  if (compact.startsWith('within ') || compact.startsWith('<=')) {
    const rest = compact.replace(/^(?:within |<=\s*)/u, '');
    return `<=${rest}`;
  }
  if (compact.startsWith('over ') || compact.startsWith('above ') || compact.startsWith('>')) {
    const rest = compact.replace(/^(?:over |above |>=\s*|>\s*)/u, '').replace(/\+$/u, '');
    return `${rest}+`;
  }
  return compact;
}

type UnitSig = {
  readonly raw: string;
  readonly canonical: string;
  readonly kind: 'noun' | 'pre';
  readonly stems: ReadonlyArray<string>;
  readonly headStem: string;
  readonly rawUnit: string;
};

function enclosingSpan(
  input: string,
  index: number,
  boundary: RegExp,
): { readonly text: string; readonly start: number } {
  let spanStart = 0;
  let spanEnd = input.length;
  for (const m of input.matchAll(boundary)) {
    const mStart = m.index ?? 0;
    const mEnd = mStart + m[0].length;
    if (mEnd <= index) {
      spanStart = mEnd;
    } else if (mStart >= index) {
      spanEnd = mStart;
      break;
    }
  }
  return { text: input.slice(spanStart, spanEnd), start: spanStart };
}

function cadenceStemsAt(input: string, index: number): ReadonlyArray<string> {
  const collected = new Set<string>();
  const localSeg = enclosingSpan(input, index, new RegExp(npClauseSplit.source, 'giu')).text;
  for (const m of localSeg.matchAll(cadenceWordPattern)) {
    collected.add(`cad:${m[0].toLowerCase().slice(0, 4)}`);
  }

  const sentSpan = enclosingSpan(input, index, /[.!?]+/gu);
  const sentence = sentSpan.text;
  const relIndex = Math.max(0, index - sentSpan.start);
  const vpClause = enclosingSpan(sentence, relIndex, vpCoordSplitPattern).text;

  for (const m of sentence.matchAll(cadenceWordPattern)) {
    const cStart = m.index ?? 0;
    const beforeCadence = sentence.slice(0, cStart);
    if (!clauseVerbPattern.test(beforeCadence)) {
      collected.add(`cad:${m[0].toLowerCase().slice(0, 4)}`);
    }
  }

  for (const m of vpClause.matchAll(cadenceWordPattern)) {
    const cStart = m.index ?? 0;
    const cEnd = cStart + m[0].length;
    const beforeCadence = vpClause.slice(0, cStart);
    const prevToken = (beforeCadence.match(/[A-Za-z]+(?=\s*$)/u)?.[0] ?? '').toLowerCase();
    const afterTrim = vpClause.slice(cEnd).trimStart();
    const startsWithPunctOrDigit = afterTrim === '' || /^[,;:()–—\d]/u.test(afterTrim);
    const nextWord = (afterTrim.match(/^[A-Za-z]+/u)?.[0] ?? '').toLowerCase();
    if (
      adverbialPrevWords.has(prevToken) ||
      startsWithPunctOrDigit ||
      adverbialNextWords.has(nextWord)
    ) {
      collected.add(`cad:${m[0].toLowerCase().slice(0, 4)}`);
    }
  }
  return [...collected];
}

function unitSignaturesAroundNumbers(
  input: string,
  skipSpans: ReadonlyArray<{ readonly start: number; readonly end: number }> = [],
): ReadonlyArray<UnitSig> {
  const results: UnitSig[] = [];
  for (const match of input.matchAll(comparatorNumberPattern)) {
    const raw = match[0].trim();
    const canonical = canonicalizeNumericClaim(raw);
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (skipSpans.some((sp) => start >= sp.start && end <= sp.end)) {
      continue;
    }
    const cadenceStems = cadenceStemsAt(input, start);
    const beforeChar = start > 0 ? (input[start - 1] ?? '') : '';
    if (/[A-Za-z]/u.test(beforeChar)) {
      const attached = (input.slice(0, start).match(/[A-Za-z]+$/u)?.[0] ?? '').toLowerCase();
      const stem = attached.slice(0, 4);
      results.push({
        raw,
        canonical,
        kind: 'pre',
        stems: [stem, ...cadenceStems],
        headStem: stem,
        rawUnit: attached,
      });
      continue;
    }
    const afterClause = input.slice(end).split(phraseBreakPattern)[0]?.split(/\d/u)[0] ?? '';
    const nounWords = (afterClause.match(/[A-Za-z]{2,}/gu) ?? [])
      .map((w) => w.toLowerCase())
      .filter((w) => !articleWords.has(w));
    const lastWord = nounWords.at(-1);
    if (lastWord !== undefined) {
      const stems = [...nounWords.map((w) => w.slice(0, 4)), ...cadenceStems];
      results.push({
        raw,
        canonical,
        kind: 'noun',
        stems,
        headStem: lastWord.slice(0, 4),
        rawUnit: nounWords.join(' '),
      });
      continue;
    }
    const beforeWords = (input.slice(Math.max(0, start - 28), start).match(/[A-Za-z]{3,}/gu) ?? [])
      .map((w) => w.toLowerCase())
      .filter((w) => !articleWords.has(w));
    const prev = beforeWords.at(-1) ?? 'end';
    const stem = prev.slice(0, 4);
    results.push({
      raw,
      canonical,
      kind: 'pre',
      stems: [stem, ...cadenceStems],
      headStem: stem,
      rawUnit: prev,
    });
  }
  return results;
}

function matchesAttestedUnit(draftSig: UnitSig, attestedList: ReadonlyArray<UnitSig>): boolean {
  return attestedList.some((att) => {
    if (att.kind !== draftSig.kind || att.headStem !== draftSig.headStem) {
      return false;
    }
    const allowedSet = new Set(att.stems);
    return draftSig.stems.every((s) => allowedSet.has(s));
  });
}

function tokenizeAlphaWords(input: string): ReadonlyArray<string> {
  const strippedNums = input.replaceAll(comparatorNumberPattern, ' ');
  return (strippedNums.match(/[A-Za-z]{2,}/gu) ?? []).map((w) => w.toLowerCase());
}

function collectNegationViolations(trimmed: string, lowerCorpus: string): ReadonlyArray<string> {
  const out: string[] = [];
  for (const negMatch of trimmed.matchAll(negationPattern)) {
    const negWord = negMatch[0];
    const afterNeg = trimmed.slice((negMatch.index ?? 0) + negWord.length);
    const nextTarget = afterNeg.match(/[A-Za-z0-9+]+/u)?.[0] ?? '';
    const negPhrase = nextTarget === '' ? negWord : `${negWord} ${nextTarget}`;
    if (!lowerCorpus.includes(negPhrase.toLowerCase()) && !out.includes(negPhrase)) {
      out.push(negPhrase);
    }
  }
  return out;
}

function mask(match: string): string {
  return ' '.repeat(match.length);
}

function collectNumericAndVocabViolations(
  trimmed: string,
  allowedCorpus: string,
  allowedWords: ReadonlySet<string>,
  allowedRoots: ReadonlySet<string>,
  validStatusSpans: ReadonlyArray<{ readonly start: number; readonly end: number }>,
): ReadonlyArray<string> {
  const out: string[] = [];
  const corpusDateSpans = DateGrounding.validatedDateSpans(allowedCorpus, allowedCorpus);
  const validDateSpans = DateGrounding.validatedDateSpans(trimmed, allowedCorpus);
  const attestedByNum = new Map<string, UnitSig[]>();
  for (const entry of unitSignaturesAroundNumbers(allowedCorpus, corpusDateSpans)) {
    const existing = attestedByNum.get(entry.canonical) ?? [];
    existing.push(entry);
    attestedByNum.set(entry.canonical, existing);
  }
  for (const entry of unitSignaturesAroundNumbers(trimmed, validDateSpans)) {
    const attestedList = attestedByNum.get(entry.canonical);
    if (attestedList === undefined) {
      if (!out.includes(entry.raw)) {
        out.push(entry.raw);
      }
    } else if (!matchesAttestedUnit(entry, attestedList)) {
      const label = entry.kind === 'pre' ? entry.raw : `${entry.raw} ${entry.rawUnit}`;
      if (!out.includes(label)) {
        out.push(label);
      }
    }
  }
  const strippedDraftNums = trimmed
    .replaceAll(comparatorNumberPattern, mask)
    .replaceAll(negationPattern, mask);
  for (const tokenMatch of strippedDraftNums.matchAll(/[A-Za-z]{2,}/gu)) {
    const rawWord = tokenMatch[0];
    const wStart = tokenMatch.index ?? 0;
    const wEnd = wStart + rawWord.length;
    const inValidDate = validDateSpans.some((sp) => wStart >= sp.start && wEnd <= sp.end);
    const inValidStatus = validStatusSpans.some((sp) => wStart >= sp.start && wEnd <= sp.end);
    if (
      !inValidDate &&
      !inValidStatus &&
      !VerbGrounding.matchesCorpusWord(rawWord.toLowerCase(), allowedWords, allowedRoots) &&
      !out.includes(rawWord)
    ) {
      out.push(rawWord);
    }
  }
  return out;
}

/**
 * Simulated local source-grounding check: binds numbers + comparators to attested
 * units and cadences, rejects unattested negations, and requires every action verb's
 * direct object (`built platform` vs `built SQLite FTS5`) to be attested in source.
 */
export function validateDraftAgainstSource(
  draft: string,
  allowedCorpus: string,
  sourceName: string,
  sourceExcerpt: string,
  itemKind: 'summary' | 'bullet' = 'bullet',
): string | null {
  const trimmed = draft.trim();
  if (trimmed.length === 0) {
    return itemKind === 'summary'
      ? 'Blank draft cannot replace your public summary. Restore wording from your profile timeline or discard the draft.'
      : `Blank draft cannot replace a live resume bullet. Use ${sourceName} wording or choose Remove from resume.`;
  }
  const allowedWords = new Set(tokenizeAlphaWords(allowedCorpus));
  const allowedRoots = VerbGrounding.buildAllowedRoots(allowedWords);
  const validDateSpans = DateGrounding.validatedDateSpans(trimmed, allowedCorpus);
  const roleViolations: string[] = [];
  const validStatusSpans = RoleGrounding.checkRoleAndStatusViolations(
    trimmed,
    allowedCorpus,
    roleViolations,
  );
  // A verified "served as" describes tenure. Keep standalone actions subject
  // to the usual verb checks, even elsewhere in the same sentence.
  const actions = trimmed.replaceAll(/\bserv(?:ed|ing)\s+as\b/giu, (phrase, offset: number) =>
    validStatusSpans.some(({ start, end }) => start === offset && end === offset + phrase.length)
      ? mask(phrase)
      : phrase,
  );
  const rawViolations = [
    ...collectNegationViolations(trimmed, allowedCorpus.toLowerCase()),
    ...roleViolations,
    ...collectNumericAndVocabViolations(
      trimmed,
      allowedCorpus,
      allowedWords,
      allowedRoots,
      validStatusSpans,
    ),
    ...VerbGrounding.collectVerbObjectViolations(actions, allowedCorpus),
    ...PrepGrounding.collectRelationalViolations(trimmed, allowedCorpus, validDateSpans),
  ];
  const unsupportedClaims: string[] = [];
  for (const item of rawViolations) {
    const low = item.toLowerCase();
    const overlaps = unsupportedClaims.some((prev) => {
      const pLow = prev.toLowerCase();
      return pLow.includes(low) || low.includes(pLow);
    });
    if (!overlaps) {
      unsupportedClaims.push(item);
    }
  }
  if (unsupportedClaims.length > 0) {
    const shown = unsupportedClaims.slice(0, 2);
    const quoted = shown.map((c) => `“${c}”`).join(' and ');
    return `${quoted} ${shown.length === 1 ? 'is' : 'are'} not in ${sourceName} (“${sourceExcerpt}”). Keep claims grounded in ${sourceName} or add a verified fact to your bank.`;
  }
  const contentWords = tokenizeAlphaWords(trimmed).filter((w) => w.length >= 4);
  const directSourceHits = contentWords.filter(
    (w) =>
      !VerbGrounding.glueWords.has(w) &&
      VerbGrounding.matchesCorpusWord(w, allowedWords, allowedRoots),
  );
  if (directSourceHits.length < 2) {
    return `Draft claims are not backed by ${sourceName} (“${sourceExcerpt}”). Keep edits grounded in ${sourceName}.`;
  }
  return null;
}
