import * as PrepGroundingGroups from '@repo/jobs/contract/prep-grounding-groups';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingMatch from '@repo/jobs/contract/prep-grounding-match';
import * as PrepGroundingParen from '@repo/jobs/contract/prep-grounding-paren';
import * as PrepGroundingParenScope from '@repo/jobs/contract/prep-grounding-paren-scope';
import * as PrepGroundingRel from '@repo/jobs/contract/prep-grounding-rel';
import type { ExtraPairCache, StemScan } from '@repo/jobs/contract/prep-grounding-rel';
import * as PrepGroundingTails from '@repo/jobs/contract/prep-grounding-tails';
import type {
  GroupedOccurrence,
  MutableGroupedOccurrence,
  ParsedClause,
  SentenceScopeState,
  StemSet,
} from '@repo/jobs/contract/prep-grounding-tails';
import * as PrepGroundingVerbs from '@repo/jobs/contract/prep-grounding-verbs';

const splitNumRe = new RegExp(PrepGroundingLex.numberClauseSplitRe.source, 'giu');

/**
 * Sentence-level qualifier/subject resolution and metric-to-subject matching
 * shared by interview prep and role-problem grounding checks.
 */

const bareCoordSepRe = /^(?:[&+/]|and|or|nor)$/iu;
const prefixBeforeFirstNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';

const delimFrontedSepRe = /^[,:([]+$/u;
const frontedCloseSepRe = /^[,:()[\]–—-]+$/u;
const clausePronounRe = /\b(?:it|them|this|that|these|those)\b/iu;
const hasClauseAnchor = (c: string) =>
  PrepGroundingTails.metricActionVerbRe.test(c) || clausePronounRe.test(c);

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
    if (!(sepRe.test(part.sep) || (entered && PrepGroundingTails.intraAdvSepRe.test(part.sep)))) {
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
    PrepGroundingTails.metricActionVerbRe.test(
      findFrontedClause(parsed, idx + 1, true)?.clause ?? '',
    )
  );
}

function delimModeFor(part: ParsedClause, parsed: ReadonlyArray<ParsedClause>, idx: number) {
  const next = parsed[idx + 1];
  const isInitial = isInitialDelim(part.sep, parsed, idx);
  const dashFronted =
    /[–—-]/u.test(part.sep) &&
    !/[([\])]/u.test(part.sep) &&
    !!next &&
    PrepGroundingVerbs.frontedSepRe.test(next.sep);
  const isStart = part.sep === '' || /^[;:]$/u.test(part.sep);
  const preferPrev =
    hasClauseAnchor(part.clause) || (/[([–—-]/u.test(part.sep) && !isInitial && !dashFronted);
  const nextStems: StemSet = preferPrev
    ? new Set()
    : (findFrontedClause(parsed, idx + 1, isInitial || isStart)?.stems ?? new Set());
  return { preferPrev, nextStems };
}

function resolveOccStems(
  occ: NumberOccurrence,
  occIdx: number,
  part: ParsedClause,
  preferPrev: boolean,
  nextStems: StemSet,
  intra: StemSet | undefined,
  state: SentenceScopeState,
  prevSentenceSubjects: StemSet,
): StemSet {
  const { carry, carryIsPrep, yearCarry, sentenceSubjects } = state;
  const joinCoord =
    carry.size > 0 &&
    bareCoordSepRe.test(part.sep) &&
    !PrepGroundingTails.metricActionVerbRe.test(prefixBeforeFirstNum(part.clause));
  const joinPrep = carryIsPrep && PrepGroundingVerbs.frontedSepRe.test(part.sep) && carry.size > 0;
  let resolved: StemSet = occ.subjectStems;
  if (resolved.size > 0 && occIdx === 0 && (joinCoord || joinPrep)) {
    resolved = new Set([...carry, ...resolved]);
  } else if (resolved.size === 0) {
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
  if (
    yearCarry.size > 0 &&
    PrepGroundingVerbs.frontedSepRe.test(part.sep) &&
    ![...resolved].some(PrepGroundingLex.isQualifierStem)
  ) {
    resolved = new Set([...resolved, ...yearCarry]);
  }
  const merged = PrepGroundingLex.mergeNonQualifiers(
    resolved,
    carry.size > 0 ? carry : sentenceSubjects,
    prevSentenceSubjects,
  );
  return PrepGroundingLex.expandQualified(merged, carry, sentenceSubjects, prevSentenceSubjects);
}

function pushResolvedOcc(
  state: SentenceScopeState,
  occ: NumberOccurrence,
  resolved: StemSet,
  qualOnly: boolean,
  absorbed: boolean,
  groupId: number,
  out: MutableGroupedOccurrence[],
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
      state.carryHasVerb = false;
    }
  }
  if (resolved === state.carry) {
    state.carrySealed = true;
  }
  const nextTail =
    state.activeScope.size > 0 && occ.qualifier === undefined
      ? PrepGroundingTails.unionStems(occ.tailStems, state.activeScope)
      : occ.tailStems;
  out.push({ ...occ, subjectStems: resolved, tailStems: new Set(nextTail), groupId });
}

function sentenceNumberOccurrencesOf(
  sentence: string,
  prevSentenceSubjects: StemSet,
  groupSeq: { next: number },
) {
  const rawParts = PrepGroundingParen.splitDelimKeepingAdverbialYet(sentence, splitNumRe);
  const clauses = rawParts.filter((_, idx) => idx % 2 === 0);
  const seps = clauses.map((_, p) => (p > 0 ? (rawParts[p * 2 - 1] ?? '').trim() : ''));
  const occsList = clauses.map(PrepGroundingLex.clauseNumberOccurrencesOf);
  const { inParen, parenHasMetric } = PrepGroundingRel.computeClauseInParen(
    seps,
    occsList.map((occs) => occs.some((o) => o.qualifier === undefined)),
  );
  const parsed: ParsedClause[] = PrepGroundingParenScope.collapseMetricFreeParens(
    rawParts,
    clauses,
    seps,
    occsList,
    inParen,
    parenHasMetric,
  ).map((part) => {
    const emp =
      part.inParen && !part.parenHasMetric
        ? PrepGroundingParenScope.parenEmployerScopeOf(part.clause)
        : undefined;
    return { ...part, stems: PrepGroundingLex.clauseSubjectStemsOf(emp ?? part.clause) };
  });
  const state: SentenceScopeState = PrepGroundingGroups.createScopeState();
  const frontedFollow = PrepGroundingGroups.computeFrontedFollow(parsed);
  const out: MutableGroupedOccurrence[] = [];
  for (const [i, part] of parsed.entries()) {
    const { qualOnly, absorbed } = PrepGroundingTails.applyTrailingTail(parsed, i, state, out);
    const nextFronted = frontedFollow[i] ?? false;
    if (part.occs.length === 0) {
      PrepGroundingGroups.applyEmptyScopePart(
        state,
        part,
        i,
        nextFronted,
        absorbed,
        parsed[i + 1]?.sep ?? '',
      );
      continue;
    }
    const cont =
      !absorbed &&
      !qualOnly &&
      PrepGroundingTails.isMetricContinuation(part, state, out, state.prevHadOccs);
    const frontedOcc = PrepGroundingGroups.updateOccScope(
      state,
      part,
      i,
      nextFronted,
      absorbed,
      qualOnly,
      cont,
    );
    const { preferPrev, nextStems } = delimModeFor(part, parsed, i);
    const groupId = PrepGroundingGroups.assignGroupId(
      state,
      part.sep,
      absorbed,
      qualOnly,
      cont,
      frontedOcc,
      groupSeq,
    );
    const clauseStart = out.length;
    const intraCur = { i: 0 };
    for (const [occIdx, occ] of part.occs.entries()) {
      const intra =
        occ.subjectStems.size === 0
          ? PrepGroundingMatch.nextIntraStems(part.occs, intraCur, occIdx)
          : undefined;
      const resolved = resolveOccStems(
        occ,
        occIdx,
        part,
        preferPrev,
        nextStems,
        intra,
        state,
        prevSentenceSubjects,
      );
      pushResolvedOcc(state, occ, resolved, qualOnly, absorbed, groupId, out);
    }
    state.prevHadOccs = absorbed || !qualOnly;
    if (!absorbed && !qualOnly) {
      if (cont && state.prevClauseStart >= 0) {
        PrepGroundingTails.propagateContinuationTail(
          state,
          out,
          state.prevClauseStart,
          clauseStart,
          PrepGroundingLex.clauseSubjectStemsOf(prefixBeforeFirstNum(part.clause)),
        );
      } else {
        state.prevClauseStart = out.length > clauseStart ? clauseStart : -1;
        PrepGroundingVerbs.resetSpanCache(state.span);
      }
    }
    if (!qualOnly) {
      state.carry = new Set();
      state.carrySealed = false;
      state.carryIsPrep = false;
      state.carryHasVerb = false;
      state.yearCarry = new Set();
    }
  }
  PrepGroundingVerbs.resolveTailNodes(out);
  const trailing = state.carry.size > 0 ? state.carry : state.sentenceSubjects;
  return { occs: out, nextPrev: trailing.size > 0 ? trailing : prevSentenceSubjects };
}

function numberOccurrencesOf(
  text: string,
  groupSeq: { next: number },
): ReadonlyArray<GroupedOccurrence> {
  let prev: StemSet = new Set();
  return PrepGroundingRel.splitSentencesKeepingParens(
    PrepGroundingRel.stripListBullets(text).replaceAll(/(?<!\d)\.{2,}(?!\d)/gu, '…'),
  ).flatMap((sentence) => {
    const result = sentenceNumberOccurrencesOf(sentence, prev, groupSeq);
    prev = result.nextPrev;
    return result.occs;
  });
}

function scanCandStems(
  stems: StemSet,
  src: GroupedOccurrence,
  allSrc: StemSet,
  strict: boolean,
): StemScan {
  let shared = false;
  let unbacked = false;
  for (const item of stems) {
    if (PrepGroundingRel.occHasStem(src, item)) {
      shared = true;
    } else if (strict || allSrc.has(item)) {
      return { failed: true, shared: false, unbacked: false };
    } else {
      unbacked = true;
    }
  }
  return { failed: false, shared, unbacked };
}

const unitsAndRelMatch = (cand: GroupedOccurrence, src: GroupedOccurrence): boolean => {
  if (
    cand.digits !== src.digits ||
    (cand.plus && !src.plus) ||
    !PrepGroundingMatch.relMatches(cand.rel, src.rel)
  ) {
    return false;
  }
  const srcUnits = new Set([...src.aliasPairs, ...src.nounPairs]);
  return (
    !cand.aliasPairs.some((pair) => !srcUnits.has(pair)) &&
    (cand.nounPairs.length === 0 || cand.nounPairs.some((pair) => srcUnits.has(pair)))
  );
};

function matchesSourceOccurrence(
  cand: GroupedOccurrence,
  src: GroupedOccurrence,
  allSrc: StemSet,
  strictSubjects: boolean,
  extraCache: ExtraPairCache,
): boolean {
  if (!unitsAndRelMatch(cand, src)) {
    return false;
  }
  if (!PrepGroundingRel.occHasAnyStem(cand)) {
    return !PrepGroundingRel.occHasAnyStem(src);
  }
  if (!PrepGroundingRel.occHasAnyStem(src)) {
    return (
      !strictSubjects &&
      cand.tailStems.size === 0 &&
      (cand.extraTail?.size ?? 0) === 0 &&
      ![...cand.subjectStems].some((item) => allSrc.has(item))
    );
  }
  let res = PrepGroundingRel.mergeScan(
    scanCandStems(cand.subjectStems, src, allSrc, strictSubjects),
    scanCandStems(cand.tailStems, src, allSrc, false),
  );
  if (res.failed) {
    return false;
  }
  const stats = PrepGroundingRel.getExtraPairStats(
    extraCache,
    cand.extraTail,
    src.extraTail,
    allSrc,
  );
  res = PrepGroundingRel.mergeScan(res, PrepGroundingRel.scanExtra(src, stats));
  return (
    !res.failed && res.shared && (!res.unbacked || PrepGroundingRel.allOwnIn(src, cand, stats))
  );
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
    ...sources.flatMap((src) => [...PrepGroundingLex.clauseSubjectStemsOf(src)]),
    ...sourceOccs.flatMap((src) => [...src.subjectStems, ...src.tailStems]),
  ]);
  PrepGroundingVerbs.collectExtraTailStems(sourceOccs, allSrc);
  const extraCache: ExtraPairCache = PrepGroundingRel.createExtraPairCache();
  return PrepGroundingMatch.hasIncompatibleClaimGroup(candOccs, sourceOccs, allSrc, (cand, src) =>
    matchesSourceOccurrence(cand, src, allSrc, strictSubjects, extraCache),
  );
}
