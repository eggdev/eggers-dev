import {
  clauseNumberOccurrencesOf,
  clauseSubjectStemsOf,
  isQualifierStem,
  stripListBullets,
} from '@repo/jobs/contract/prep-grounding-lex';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';

/**
 * Sentence-level qualifier/subject resolution and metric-to-subject matching
 * shared by interview prep and role-problem grounding checks.
 */

type ParsedClause = {
  readonly clause: string;
  readonly sep: string;
  readonly occs: ReadonlyArray<NumberOccurrence>;
  readonly stems: ReadonlySet<string>;
};
type StemSet = ReadonlySet<string>;

const bareCoordSepRe = /^(?:[&+/]|and|or|nor)$/iu;
const metricActionVerbRe =
  /\b(?:cut(?:s|ting)?|reduc(?:e|ed|es|ing)|lower(?:ed|s|ing)?|drop(?:ped|s|ping)?|decreas(?:e|ed|es|ing)|shrink(?:s|ing)?|shrank|shrunk|minim(?:ize|ized|es|ing)|eliminat(?:e|ed|es|ing)|slash(?:ed|es|ing)?|halv(?:e|ed|es|ing)|fell|fall(?:s|en|ing)?|increas(?:e|ed|es|ing)|rais(?:e|ed|es|ing)|grow(?:s|n|ing)?|grew|boost(?:ed|s|ing)?|expand(?:ed|s|ing)?|maxim(?:ize|ized|es|ing)|doubl(?:e|ed|es|ing)|tripl(?:e|ed|es|ing)|achiev(?:e|ed|es|ing)|sav(?:e|ed|es|ing)|improv(?:e|ed|es|ing)|optim(?:ize|ized|es|ing)|scal(?:e|ed|es|ing)|handl(?:e|ed|es|ing)|process(?:ed|es|ing)?|ran|run(?:s|ning)?|serv(?:e|ed|es|ing)|reach(?:ed|es|ing)?|deliv(?:er|ered|ering)|maintain(?:ed|s|ing)?|manag(?:e|ed|es|ing)|led|drove|driv(?:e|en|es|ing)|creat(?:e|ed|es|ing)|add(?:ed|s|ing)?|remov(?:e|ed|es|ing)|fix(?:ed|es|ing)?|mov(?:e|ed|es|ing)|built|build(?:s|ing)?|ship(?:ped|s|ping)?|kept|keep(?:s|ing)?|caus(?:e|ed|es|ing)|prevent(?:ed|s|ing)?|avoid(?:ed|s|ing)?)\b/iu;
const prefixBeforeFirstNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';
const numberClauseSplitRe =
  /((?:(?<!\d)[.,:]|[.,:](?!\d)|[!?;–—()[\]\n]|--)+|\s+[&|]\s+|\s+\+\s+(?![\d$€£¥])|\s+\/\s+|(?:^|(?<=\s))-(?!\s*[\d$€£¥])\s*|\s*-(?!\s*[\d$€£¥])(?=\s|$|[.,;:!?])|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|as|because|since|when|whenever|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than)\b)/iu;

const sentenceSplitRe = /(?:(?<!\d)\.(?!\d)|[!\n?])+/u;
const frontedSepRe = /^[,:([]+$/u;
const frontedCloseSepRe = /^[,:()[\]–—-]+$/u;
const intraClauseAdvSepRe =
  /^(?:also|then|still|even|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)$/iu;
const clausePronounRe = /\b(?:it|them|this|that|these|those)\b/iu;
const hasClauseAnchor = (c: string) => metricActionVerbRe.test(c) || clausePronounRe.test(c);
const frontedPrepClauseRe = /^\s*(?:in|for|at|during|across|within|on|from|under|over)\b/iu;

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

const isStrictSub = (sub: StemSet, sup: StemSet): boolean =>
  sub.size > 0 && sup.size > sub.size && [...sub].every((s) => sup.has(s));

function expandQualified(res: StemSet, carry: StemSet, sent: StemSet, prev: StemSet): StemSet {
  if (isStrictSub(res, carry)) {
    return carry;
  }
  if (carry.size > 0 || sent.size > 0) {
    return res;
  }
  if (isStrictSub(res, prev)) {
    return prev;
  }
  if (
    res.size > 0 &&
    prev.size > 0 &&
    [...prev].every(isQualifierStem) &&
    ![...res].some(isQualifierStem)
  ) {
    return new Set([...prev, ...res]);
  }
  return res;
}

function mergeNonQualifiers(resolved: StemSet, base: StemSet): StemSet {
  if (resolved.size === 0 || ![...resolved].every(isQualifierStem)) {
    return resolved;
  }
  const nouns = [...base].filter((s) => !isQualifierStem(s));
  return nouns.length > 0 ? new Set([...nouns, ...resolved]) : resolved;
}

function resolveOccStems(params: {
  readonly occ: NumberOccurrence;
  readonly occIdx: number;
  readonly part: ParsedClause;
  readonly preferPrev: boolean;
  readonly nextStems: StemSet;
  readonly carry: StemSet;
  readonly carryIsPrep: boolean;
  readonly yearCarry: StemSet;
  readonly sentenceSubjects: StemSet;
  readonly prevSentenceSubjects: StemSet;
}): StemSet {
  const { occ, occIdx, part, preferPrev, nextStems, carry, yearCarry } = params;
  const { carryIsPrep, sentenceSubjects, prevSentenceSubjects } = params;
  const joinCoord =
    carry.size > 0 &&
    bareCoordSepRe.test(part.sep) &&
    !metricActionVerbRe.test(prefixBeforeFirstNum(part.clause));
  const joinPrep = carryIsPrep && /^[,:]$/u.test(part.sep) && carry.size > 0;
  let resolved: StemSet = occ.subjectStems;
  if (resolved.size > 0 && occIdx === 0 && (joinCoord || joinPrep)) {
    resolved = new Set([...carry, ...resolved]);
  } else if (resolved.size === 0) {
    const intra = part.occs.slice(occIdx + 1).find((x) => x.subjectStems.size > 0)?.subjectStems;
    const fallback = part.occs.length === 1 ? part.stems : undefined;
    const order = preferPrev
      ? [carry, sentenceSubjects, intra, fallback, prevSentenceSubjects]
      : [intra, nextStems, fallback, carry, sentenceSubjects, prevSentenceSubjects];
    resolved = order.find((s) => s && s.size > 0) ?? prevSentenceSubjects;
  }
  if (occ.qualifier !== undefined) {
    if (!resolved.has(occ.qualifier)) {
      return resolved;
    }
    const next = new Set(resolved);
    next.delete(occ.qualifier);
    return next;
  }
  if (yearCarry.size > 0 && /^[,:]$/u.test(part.sep) && ![...resolved].some(isQualifierStem)) {
    resolved = new Set([...resolved, ...yearCarry]);
  }
  const merged = mergeNonQualifiers(resolved, carry.size > 0 ? carry : sentenceSubjects);
  return expandQualified(merged, carry, sentenceSubjects, prevSentenceSubjects);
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
  let carryIsPrep = false;
  let yearCarry = new Set<string>();
  let sentenceSubjects: StemSet = new Set();
  const out: Array<NumberOccurrence> = [];
  for (const [i, part] of parsed.entries()) {
    if (part.occs.length === 0) {
      carry = new Set([...carry, ...part.stems]);
      carryIsPrep ||=
        frontedPrepClauseRe.test(part.clause) && !metricActionVerbRe.test(part.clause);
      sentenceSubjects = part.stems.size > 0 ? carry : sentenceSubjects;
      continue;
    }
    const qualOnly = part.occs.every((o) => o.qualifier !== undefined);
    const { preferPrev, nextStems } = delimModeFor(part, parsed, i);
    for (const [occIdx, occ] of part.occs.entries()) {
      const resolved = resolveOccStems({
        occ,
        occIdx,
        part,
        preferPrev,
        nextStems,
        carry,
        carryIsPrep,
        yearCarry,
        sentenceSubjects,
        prevSentenceSubjects,
      });
      if (occ.qualifier !== undefined) {
        sentenceSubjects = new Set([...resolved, occ.qualifier]);
        if (qualOnly) {
          yearCarry.add(occ.qualifier);
        }
      } else if (resolved.size > 0) {
        sentenceSubjects = resolved;
        carry = new Set();
        carryIsPrep = false;
      }
      out.push(resolved === occ.subjectStems ? occ : { ...occ, subjectStems: resolved });
    }
    if (!qualOnly) {
      carry = new Set();
      carryIsPrep = false;
      yearCarry = new Set();
    }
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
  const allSrc = new Set([
    ...sources.flatMap((src) => [...clauseSubjectStemsOf(src)]),
    ...sourceOccs.flatMap((src) => [...src.subjectStems]),
  ]);
  return numberOccurrencesOf(text).some(
    (cand) => !sourceOccs.some((src) => matchesSourceOccurrence(cand, src, allSrc, strictSubjects)),
  );
}
