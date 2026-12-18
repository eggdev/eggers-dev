import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import {
  coordScopeSepRe,
  finiteClauseVerbRe,
  frontedBridgeSepRe,
  frontedPrepClauseRe,
  frontedSepRe,
  metricActionVerbRe,
  qualKindOf,
  scopeForNonQualPart,
  unitTagsOf,
} from '@repo/jobs/contract/prep-grounding-tails';
import type {
  GroupedOccurrence,
  ParsedClause,
  SentenceScopeState,
  StemSet,
} from '@repo/jobs/contract/prep-grounding-tails';

/**
 * Source-group conflict detection and claim-group compatibility checking
 * so separate employer or period scopes cannot be stitched into one claim.
 */

type MetricSig = {
  readonly digits: string;
  readonly rel: string;
  readonly units: Set<string>;
  readonly nouns: Set<string>;
  readonly subjects: Set<string>;
};

type GroupSummary = {
  readonly id: number;
  readonly all: Set<string>;
  readonly tails: Set<string>;
  readonly periods: Set<string>;
  readonly regions: Set<string>;
  readonly metrics: Array<MetricSig>;
};

const sharesAny = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  [...a].some((s) => b.has(s));

const nounTagsOf = (occ: NumberOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

function recordStem(sum: GroupSummary, s: string, target: Set<string>): void {
  sum.all.add(s);
  const k = qualKindOf(s);
  if (k === 'period') {
    sum.periods.add(s);
  } else if (k === 'region') {
    sum.regions.add(s);
  } else {
    target.add(s);
  }
}

function summarizeGroups(occs: ReadonlyArray<GroupedOccurrence>): Map<number, GroupSummary> {
  const map = new Map<number, GroupSummary>();
  for (const occ of occs) {
    const sum = map.get(occ.groupId) ?? {
      id: occ.groupId,
      all: new Set(),
      tails: new Set(),
      periods: new Set(),
      regions: new Set(),
      metrics: [],
    };
    map.set(occ.groupId, sum);
    if (occ.qualifier !== undefined) {
      recordStem(sum, occ.qualifier, new Set());
      continue;
    }
    const subjects = new Set<string>();
    for (const s of occ.subjectStems) {
      recordStem(sum, s, subjects);
    }
    for (const s of occ.tailStems) {
      recordStem(sum, s, sum.tails);
    }
    sum.metrics.push({
      digits: occ.digits,
      rel: occ.rel,
      units: new Set(unitTagsOf(occ)),
      nouns: new Set(nounTagsOf(occ)),
      subjects,
    });
  }
  return map;
}

const groupsConflict = (a: GroupSummary, b: GroupSummary): boolean =>
  a.id !== b.id &&
  ((a.periods.size > 0 && b.periods.size > 0 && !sharesAny(a.periods, b.periods)) ||
    (a.regions.size > 0 && b.regions.size > 0 && !sharesAny(a.regions, b.regions)) ||
    ([...a.tails].some((s) => !b.all.has(s)) && [...b.tails].some((s) => !a.all.has(s))) ||
    a.metrics.some((ma) =>
      b.metrics.some(
        (mb) =>
          ma.digits !== mb.digits &&
          ma.rel === mb.rel &&
          sharesAny(ma.units, mb.units) &&
          (sharesAny(ma.subjects, mb.subjects) || sharesAny(ma.nouns, mb.nouns)),
      ),
    ));

function canAssign(
  lists: ReadonlyArray<ReadonlyArray<number>>,
  idx: number,
  chosen: ReadonlyArray<number>,
  conflicts: (a: number, b: number) => boolean,
): boolean {
  if (idx >= lists.length) {
    return true;
  }
  return (lists[idx] ?? []).some(
    (gid) =>
      !chosen.some((prev) => conflicts(prev, gid)) &&
      canAssign(lists, idx + 1, [...chosen, gid], conflicts),
  );
}

const emptyDelimSepRe = /^[([)\]]*(?:[,–—:/|]|-{1,2})$|^[([)\]]+$/u;
const contrastSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than)$/iu;

const isInlineModifierPart = (part: ParsedClause): boolean =>
  /^[([\]]/u.test(part.sep) &&
  !metricActionVerbRe.test(part.clause) &&
  !finiteClauseVerbRe.test(part.clause);

const isFrontedScopeClause = (
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  scopePending: boolean,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !metricActionVerbRe.test(part.clause) &&
  !finiteClauseVerbRe.test(part.clause) &&
  (frontedPrepClauseRe.test(part.clause) ||
    ((idx === 0 || scopePending) && part.stems.size <= 3)) &&
  nextFronted;

const addStems = (target: Set<string>, src: StemSet): void => {
  for (const s of src) {
    target.add(s);
  }
};

const isSkippedEmptyDelim = (state: SentenceScopeState, part: ParsedClause, absorbed: boolean) =>
  !absorbed &&
  state.prevHadOccs &&
  part.stems.size === 0 &&
  part.clause.trim() === '' &&
  (emptyDelimSepRe.test(part.sep) || coordScopeSepRe.test(part.sep));

const nonAuxFiniteRe =
  /\b(?:became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;
const endsWithAuxRe =
  /\b(?:have|has|had|am|is|are|was|were|be|been|do|does|did|will|would|can|could|may|might|shall|should|must)$/iu;
const pronounActionRe = /\b(?:i|we|they|he|she)\s+[a-z'’-]{3,}(?:ed|ing)\b/iu;
const hasCompletedClauseVerb = (clause: string): boolean =>
  pronounActionRe.test(clause) ||
  (finiteClauseVerbRe.test(clause) &&
    (nonAuxFiniteRe.test(clause) || !endsWithAuxRe.test(clause.trim())));

const subjectNpSpanRe =
  /(?:^|\b(?:my|our|the|a|an|this|that|these|those|his|her|their)\s+)(?:(?!(?:i|we|you|they|he|she|is|are|was|were|be|been|am|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must|built|shipped|reduced|lowered|dropped|decreased|increased|raised|achieved|saved|improved|owned|led|drove|ran|created|added|removed|fixed|moved|kept|grew|rose|fell|cut|cuts)\b)[a-z0-9'’-]+\s+){1,6}(?:team|teams|squad|squads|group|groups|org|orgs|organization|organizations|unit|units|division|divisions|dept|department|departments|crew|pod|pods|guild|staff|engineers?|developers?|architects?|leads?|managers?|directors?|founders?|partners?|colleagues?|peers?|coworkers?|members?|analysts?|scientists?|researchers?|designers?|sres?|ops|devops)\b/giu;
const detBareNounPhraseRe =
  /^\s*(?:my|our|the|a|an|this|that|these|those|his|her|their)\s+(?:(?!(?:is|are|was|were|be|been|am|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must|built|shipped|reduced|lowered|dropped|decreased|increased|raised|achieved|saved|improved|owned|led|drove|ran|created|added|removed|fixed|moved|kept|grew|rose|fell)\b)[a-z0-9'’-]+(?:\s+|$)){1,3}$/iu;
const stripSubjectNpForVerbCheck = (clause: string): string =>
  detBareNounPhraseRe.test(clause) ? '' : clause.replaceAll(subjectNpSpanRe, ' ');

const canKeepFrontedGroup = (
  state: SentenceScopeState,
  part: ParsedClause,
  isFronted: boolean,
  nextSep: string,
): boolean =>
  !isFronted &&
  (state.frontedGroupId >= 0 || state.scopePending) &&
  (part.stems.size === 0 || frontedBridgeSepRe.test(nextSep) || frontedSepRe.test(nextSep)) &&
  (state.activeScope.size === 0 || scopeForNonQualPart(state.activeScope, part.stems).size > 0) &&
  !metricActionVerbRe.test(stripSubjectNpForVerbCheck(part.clause)) &&
  !hasCompletedClauseVerb(part.clause) &&
  (frontedSepRe.test(part.sep) || (state.frontedSepSeen && frontedBridgeSepRe.test(part.sep)));

/** Updates sentence scope state for clauses with no numeric occurrences. */
export function applyEmptyScopePart(
  state: SentenceScopeState,
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  absorbed: boolean,
  nextSep = '',
): void {
  if (isSkippedEmptyDelim(state, part, absorbed)) {
    if (state.frontedGroupId >= 0 && frontedSepRe.test(part.sep)) {
      state.frontedSepSeen = true;
    }
    return;
  }
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  const isFronted = isFrontedScopeClause(part, idx, nextFronted, state.scopePending);
  const chainedFronted = isFronted && state.scopePending && frontedSepRe.test(part.sep);
  const keepFronted = canKeepFrontedGroup(state, part, isFronted, nextSep);
  state.prevClauseStart = -1;
  state.curGroupId = -1;
  state.frontedGroupId = chainedFronted || keepFronted ? state.frontedGroupId : -1;
  state.frontedSepSeen = keepFronted ? state.frontedSepSeen || frontedSepRe.test(part.sep) : false;
  state.chainUntil = -1;
  if (part.stems.size > 0) {
    state.carry = state.carrySealed ? new Set(state.carry) : state.carry;
    state.carrySealed = false;
    addStems(state.carry, part.stems);
    state.sentenceSubjects = state.carry;
  }
  state.carryIsPrep ||=
    frontedPrepClauseRe.test(part.clause) && !metricActionVerbRe.test(part.clause);
  if (isFronted) {
    state.activeScope = chainedFronted ? state.activeScope : new Set();
    addStems(state.activeScope, part.stems);
    state.scopePending = true;
  } else if (part.stems.size > 0 && !keepFronted) {
    state.activeScope = new Set();
    state.scopePending = false;
  }
}

/** Precomputes whether a clause is followed by a fronted-scope delimiter in `O(N)`. */
export function computeFrontedFollow(parsed: ReadonlyArray<ParsedClause>): ReadonlyArray<boolean> {
  const out = Array.from<boolean>({ length: parsed.length }).fill(false);
  let nextNonEmpty: ParsedClause | undefined;
  let nextIdx = -1;
  let sawDelimToNext = false;
  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    if (nextNonEmpty !== undefined) {
      out[i] =
        sawDelimToNext ||
        frontedSepRe.test(nextNonEmpty.sep) ||
        (isInlineModifierPart(nextNonEmpty) && (out[nextIdx] ?? false));
    }
    const part = parsed[i];
    if (part && (part.occs.length > 0 || part.stems.size > 0 || part.clause.trim() !== '')) {
      nextNonEmpty = part;
      nextIdx = i;
      sawDelimToNext = false;
    } else if (part && frontedSepRe.test(part.sep)) {
      sawDelimToNext = true;
    } else if (part && contrastSepRe.test(part.sep)) {
      sawDelimToNext = false;
    }
  }
  return out;
}

const isFrontedOccScope = (
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  state: SentenceScopeState,
): boolean =>
  part.occs.some((o) => o.qualifier === undefined) &&
  !metricActionVerbRe.test(part.clause) &&
  !finiteClauseVerbRe.test(part.clause) &&
  (frontedPrepClauseRe.test(part.clause) ||
    (idx === 0 && part.stems.size <= 3) ||
    state.carryIsPrep) &&
  nextFronted;

function frontedOccScopeStems(part: ParsedClause, carry: StemSet): Set<string> {
  const unitStems = new Set(part.occs.flatMap((occ) => [...nounTagsOf(occ), ...unitTagsOf(occ)]));
  const out = new Set<string>(carry);
  for (const s of part.stems) {
    if (!unitStems.has(s)) {
      out.add(s);
    }
  }
  return out;
}

/** Updates active scope and returns whether the current metric clause fronts sentence scope. */
export function updateOccScope(
  state: SentenceScopeState,
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  absorbed: boolean,
  qualOnly: boolean,
): boolean {
  const frontedOcc = !absorbed && !qualOnly && isFrontedOccScope(part, idx, nextFronted, state);
  if (frontedOcc) {
    const scope = frontedOccScopeStems(part, state.carry);
    if (state.scopePending) {
      for (const s of scope) {
        state.activeScope.add(s);
      }
    } else {
      state.activeScope = scope;
    }
    state.scopePending = true;
  } else if (!qualOnly) {
    state.scopePending = false;
    state.activeScope = contrastSepRe.test(part.sep)
      ? new Set()
      : scopeForNonQualPart(state.activeScope, part.stems);
  }
  return frontedOcc;
}

/** Assigns a claim/source group id while keeping fronted scope clauses linked to the following metric. */
export function assignGroupId(
  state: SentenceScopeState,
  partSep: string,
  absorbed: boolean,
  qualOnly: boolean,
  cont: boolean,
  frontedOcc: boolean,
  groupSeq: { next: number },
): number {
  const canInheritFronted =
    frontedSepRe.test(partSep) || (state.frontedSepSeen && frontedBridgeSepRe.test(partSep));
  if (!absorbed && !qualOnly && !cont && state.frontedGroupId >= 0 && canInheritFronted) {
    state.curGroupId = state.frontedGroupId;
    state.frontedGroupId = -1;
    state.frontedSepSeen = false;
    return state.curGroupId;
  }
  const reuse = qualOnly
    ? state.curGroupId >= 0
    : cont && state.prevClauseStart >= 0 && state.curGroupId >= 0;
  if (!absorbed && !reuse) {
    state.curGroupId = groupSeq.next++;
  }
  const resolved = state.curGroupId >= 0 ? state.curGroupId : groupSeq.next++;
  if (!qualOnly) {
    state.frontedGroupId = frontedOcc ? resolved : -1;
    state.frontedSepSeen = false;
  }
  return resolved;
}

/** Whether any candidate claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleClaimGroup(
  candOccs: ReadonlyArray<GroupedOccurrence>,
  sourceOccs: ReadonlyArray<GroupedOccurrence>,
  matches: (cand: GroupedOccurrence, src: GroupedOccurrence) => boolean,
): boolean {
  const byClaim = new Map<number, Array<ReadonlyArray<number>>>();
  for (const cand of candOccs) {
    const gids = [...new Set(sourceOccs.filter((s) => matches(cand, s)).map((s) => s.groupId))];
    if (gids.length === 0) {
      return true;
    }
    if (cand.qualifier === undefined) {
      byClaim.set(cand.groupId, [...(byClaim.get(cand.groupId) ?? []), gids]);
    }
  }
  let summaries: Map<number, GroupSummary> | undefined;
  const conflicts = (a: number, b: number): boolean => {
    summaries ??= summarizeGroups(sourceOccs);
    const sa = summaries.get(a);
    const sb = summaries.get(b);
    return sa !== undefined && sb !== undefined && groupsConflict(sa, sb);
  };
  for (const lists of byClaim.values()) {
    if (lists.length < 2) {
      continue;
    }
    if (lists[0]?.some((gid) => lists.slice(1).every((other) => other.includes(gid)))) {
      continue;
    }
    const ok =
      lists.length <= 8
        ? canAssign(lists, 0, [], conflicts)
        : !lists.some((l1, i) =>
            lists.slice(i + 1).some((l2) => l1.every((g1) => l2.every((g2) => conflicts(g1, g2)))),
          );
    if (!ok) {
      return true;
    }
  }
  return false;
}
