import {
  applyEmptyScopePart,
  assignGroupId,
  computeFrontedFollow,
  hasIncompatibleClaimGroup,
  updateOccScope,
} from '@repo/jobs/contract/prep-grounding-groups';
import {
  clauseNumberOccurrencesOf,
  clauseSubjectStemsOf,
  isQualifierStem,
  isShortOrPeriodQualifier,
  numberClauseSplitRe,
  stripListBullets,
} from '@repo/jobs/contract/prep-grounding-lex';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import { splitDelimKeepingAdverbialYet } from '@repo/jobs/contract/prep-grounding-paren';
import {
  applyTrailingTail,
  intraAdvSepRe,
  isMetricContinuation,
  metricActionVerbRe,
  propagateContinuationTail,
  unionStems,
} from '@repo/jobs/contract/prep-grounding-tails';
import type {
  GroupedOccurrence,
  MutableGroupedOccurrence,
  ParsedClause,
  SentenceScopeState,
  StemSet,
} from '@repo/jobs/contract/prep-grounding-tails';
import { frontedSepRe } from '@repo/jobs/contract/prep-grounding-verbs';

const splitNumRe = new RegExp(numberClauseSplitRe.source, 'giu');

/**
 * Sentence-level qualifier/subject resolution and metric-to-subject matching
 * shared by interview prep and role-problem grounding checks.
 */

const bareCoordSepRe = /^(?:[&+/]|and|or|nor)$/iu;
const prefixBeforeFirstNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';

const sentenceSplitRe = /(?:(?<!\d)\.(?!\d)|[\n?]|!(?!=))+/u;
const delimFrontedSepRe = /^[,:([]+$/u;
const frontedCloseSepRe = /^[,:()[\]–—-]+$/u;
const clausePronounRe = /\b(?:it|them|this|that|these|those)\b/iu;
const hasClauseAnchor = (c: string) => metricActionVerbRe.test(c) || clausePronounRe.test(c);

function findFrontedClause(
  parsed: ReadonlyArray<ParsedClause>,
  start: number,
  allowCloseParen: boolean,
): ParsedClause | undefined {
  let entered = false;
  for (let k = start; k < parsed.length; k += 1) {
    const part = parsed[k];
    if (!part) {
      continue;
    }
    const sepRe = allowCloseParen && !entered ? frontedCloseSepRe : delimFrontedSepRe;
    if (!(sepRe.test(part.sep) || (entered && intraAdvSepRe.test(part.sep)))) {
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

function mergeNonQualifiers(resolved: StemSet, base: StemSet, fallback?: StemSet): StemSet {
  if (resolved.size === 0 || ![...resolved].every(isShortOrPeriodQualifier)) {
    return resolved;
  }
  const srcBase = [...base].some((s) => !isShortOrPeriodQualifier(s)) ? base : (fallback ?? base);
  const nouns = [...srcBase].filter((s) => !isShortOrPeriodQualifier(s));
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
  const joinPrep = carryIsPrep && frontedSepRe.test(part.sep) && carry.size > 0;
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
  if (yearCarry.size > 0 && frontedSepRe.test(part.sep) && ![...resolved].some(isQualifierStem)) {
    resolved = new Set([...resolved, ...yearCarry]);
  }
  const merged = mergeNonQualifiers(
    resolved,
    carry.size > 0 ? carry : sentenceSubjects,
    prevSentenceSubjects,
  );
  return expandQualified(merged, carry, sentenceSubjects, prevSentenceSubjects);
}

function pushResolvedOcc(
  state: SentenceScopeState,
  occ: NumberOccurrence,
  resolved: StemSet,
  qualOnly: boolean,
  absorbed: boolean,
  groupId: number,
  out: Array<MutableGroupedOccurrence>,
): void {
  if (!absorbed) {
    if (occ.qualifier !== undefined) {
      state.sentenceSubjects = new Set([...resolved, occ.qualifier]);
      if (qualOnly) {
        state.yearCarry.add(occ.qualifier);
      }
    } else if (resolved.size > 0) {
      state.sentenceSubjects = resolved;
      state.carry = new Set();
      state.carrySealed = false;
      state.carryIsPrep = false;
    }
  }
  if (resolved === state.carry) {
    state.carrySealed = true;
  }
  const nextTail =
    state.activeScope.size > 0 && occ.qualifier === undefined
      ? unionStems(occ.tailStems, state.activeScope)
      : occ.tailStems;
  out.push({ ...occ, subjectStems: resolved, tailStems: new Set(nextTail), groupId });
}

function sentenceNumberOccurrencesOf(
  sentence: string,
  prevSentenceSubjects: StemSet,
  groupSeq: { next: number },
) {
  const rawParts = splitDelimKeepingAdverbialYet(sentence, splitNumRe);
  const parsed: Array<ParsedClause> = rawParts
    .filter((_, idx) => idx % 2 === 0)
    .map((clause, p) => ({
      clause,
      sep: p > 0 ? (rawParts[p * 2 - 1] ?? '').trim() : '',
      occs: clauseNumberOccurrencesOf(clause),
      stems: clauseSubjectStemsOf(clause),
    }));
  const state: SentenceScopeState = {
    carry: new Set(),
    carrySealed: false,
    carryIsPrep: false,
    yearCarry: new Set(),
    activeScope: new Set(),
    scopePending: false,
    sentenceSubjects: new Set(),
    prevHadOccs: false,
    prevClauseStart: -1,
    curGroupId: -1,
    frontedGroupId: -1,
    frontedSepSeen: false,
    chainClauseStart: -1,
    chainUntil: -1,
    chainVal: false,
  };
  const frontedFollow = computeFrontedFollow(parsed);
  const out: Array<MutableGroupedOccurrence> = [];
  for (const [i, part] of parsed.entries()) {
    const { qualOnly, absorbed } = applyTrailingTail(parsed, i, state, out);
    const nextFronted = frontedFollow[i] ?? false;
    if (part.occs.length === 0) {
      applyEmptyScopePart(state, part, i, nextFronted, absorbed, parsed[i + 1]?.sep ?? '');
      continue;
    }
    const frontedOcc = updateOccScope(state, part, i, nextFronted, absorbed, qualOnly);
    const { preferPrev, nextStems } = delimModeFor(part, parsed, i);
    const cont =
      !absorbed &&
      !qualOnly &&
      isMetricContinuation(part, state.prevHadOccs, out, state.prevClauseStart);
    const groupId = assignGroupId(state, part.sep, absorbed, qualOnly, cont, frontedOcc, groupSeq);
    const clauseStart = out.length;
    for (const [occIdx, occ] of part.occs.entries()) {
      const resolved = resolveOccStems({
        occ,
        occIdx,
        part,
        preferPrev,
        nextStems,
        carry: state.carry,
        carryIsPrep: state.carryIsPrep,
        yearCarry: state.yearCarry,
        sentenceSubjects: state.sentenceSubjects,
        prevSentenceSubjects,
      });
      pushResolvedOcc(state, occ, resolved, qualOnly, absorbed, groupId, out);
    }
    state.prevHadOccs = absorbed || !qualOnly;
    if (!absorbed && !qualOnly) {
      if (cont && state.prevClauseStart >= 0) {
        propagateContinuationTail(
          out,
          state.prevClauseStart,
          clauseStart,
          clauseSubjectStemsOf(prefixBeforeFirstNum(part.clause)),
        );
      } else {
        state.prevClauseStart = out.length > clauseStart ? clauseStart : -1;
      }
    }
    if (!qualOnly) {
      state.carry = new Set();
      state.carrySealed = false;
      state.carryIsPrep = false;
      state.yearCarry = new Set();
    }
  }
  const trailing = state.carry.size > 0 ? state.carry : state.sentenceSubjects;
  return { occs: out, nextPrev: trailing.size > 0 ? trailing : prevSentenceSubjects };
}

function numberOccurrencesOf(
  text: string,
  groupSeq: { next: number },
): ReadonlyArray<GroupedOccurrence> {
  let prev: StemSet = new Set();
  return stripListBullets(text)
    .replaceAll(/(?<!\d)\.{2,}(?!\d)/gu, '…')
    .split(sentenceSplitRe)
    .flatMap((sentence) => {
      const result = sentenceNumberOccurrencesOf(sentence, prev, groupSeq);
      prev = result.nextPrev;
      return result.occs;
    });
}

type StemScan = {
  readonly failed: boolean;
  readonly shared: boolean;
  readonly unbacked: boolean;
};

function scanCandStems(
  stems: StemSet,
  srcAll: StemSet,
  allSrc: StemSet,
  strict: boolean,
): StemScan {
  let shared = false;
  let unbacked = false;
  for (const item of stems) {
    if (srcAll.has(item)) {
      shared = true;
    } else if (strict || allSrc.has(item)) {
      return { failed: true, shared: false, unbacked: false };
    } else {
      unbacked = true;
    }
  }
  return { failed: false, shared, unbacked };
}

const relMatches = (candRel: string, srcRel: string): boolean =>
  candRel === '' || candRel === srcRel || (candRel === 'at' && srcRel === 'to');

function matchesSourceOccurrence(
  cand: NumberOccurrence,
  src: NumberOccurrence,
  allSrc: StemSet,
  strictSubjects: boolean,
): boolean {
  if (cand.digits !== src.digits || (cand.plus && !src.plus) || !relMatches(cand.rel, src.rel)) {
    return false;
  }
  const srcUnits = new Set([...src.aliasPairs, ...src.nounPairs]);
  if (
    cand.aliasPairs.some((pair) => !srcUnits.has(pair)) ||
    (cand.nounPairs.length > 0 && !cand.nounPairs.some((pair) => srcUnits.has(pair)))
  ) {
    return false;
  }
  const candAll = unionStems(cand.subjectStems, cand.tailStems);
  const srcAll = unionStems(src.subjectStems, src.tailStems);
  if (candAll.size === 0) {
    return srcAll.size === 0;
  }
  if (srcAll.size === 0) {
    return (
      !strictSubjects && cand.tailStems.size === 0 && ![...candAll].some((item) => allSrc.has(item))
    );
  }
  const core = scanCandStems(cand.subjectStems, srcAll, allSrc, strictSubjects);
  const tail = core.failed ? core : scanCandStems(cand.tailStems, srcAll, allSrc, false);
  const shared = core.shared || tail.shared;
  const unbacked = core.unbacked || tail.unbacked;
  return !tail.failed && shared && (!unbacked || [...srcAll].every((s) => candAll.has(s)));
}

/** Whether `text` pairs any number with a unit, noun, relation, or subject metric not matched jointly in `sources`. */
export function hasNumberUnitMismatch(
  text: string,
  sources: ReadonlyArray<string>,
  strictSubjects = false,
): boolean {
  const candOccs = numberOccurrencesOf(text, { next: 0 });
  if (candOccs.length === 0) {
    return false;
  }
  const srcSeq = { next: 0 };
  const sourceOccs = sources.flatMap((src) => numberOccurrencesOf(src, srcSeq));
  const allSrc = new Set([
    ...sources.flatMap((src) => [...clauseSubjectStemsOf(src)]),
    ...sourceOccs.flatMap((src) => [...src.subjectStems, ...src.tailStems]),
  ]);
  return hasIncompatibleClaimGroup(candOccs, sourceOccs, (cand, src) =>
    matchesSourceOccurrence(cand, src, allSrc, strictSubjects),
  );
}
