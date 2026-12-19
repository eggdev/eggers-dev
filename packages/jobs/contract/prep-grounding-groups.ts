import { isQualifierStem, isShortOrPeriodQualifier } from '@repo/jobs/contract/prep-grounding-lex';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import {
  coordScopeSepRe,
  finiteClauseVerbRe,
  frontedBridgeSepRe,
  frontedPrepClauseRe,
  metricActionVerbRe,
  scopeForNonQualPart,
  unitTagsOf,
} from '@repo/jobs/contract/prep-grounding-tails';
import type {
  ParsedClause,
  SentenceScopeState,
  StemSet,
} from '@repo/jobs/contract/prep-grounding-tails';
import {
  createSpanCache,
  emptyDelimSepRe,
  frontedOpenSepRe,
  frontedSepRe,
  hasClauseActionVerb,
  hasCompletedClauseVerb,
  isEnclosedFrontedClose,
  isFrontedSepLink,
  npLeadDetRe,
  parenBreakSepRe,
  parenSepRe,
  resetSpanCache,
} from '@repo/jobs/contract/prep-grounding-verbs';

/** Creates an empty sentence scope state with a fresh `ClauseSpanCache`. */
export const createScopeState = (): SentenceScopeState => ({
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
  chainUntil: [-1, -1],
  chainVal: [false, false],
  chainSawMetric: [false, false],
  span: createSpanCache(),
});

/**
 * Source-group conflict detection and claim-group compatibility checking
 * so separate employer or period scopes cannot be stitched into one claim.
 */

const nounTagsOf = (occ: NumberOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

const contrastSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than)$/iu;

const isInlineModifierPart = (part: ParsedClause): boolean =>
  (part.inParen && !part.parenHasMetric) ||
  (((part.inParen && !parenBreakSepRe.test(part.sep)) || /^[([]/u.test(part.sep)) &&
    !metricActionVerbRe.test(part.clause) &&
    !finiteClauseVerbRe.test(part.clause));

const metricActionGlobalRe = new RegExp(metricActionVerbRe.source, 'giu');

const isFrontedScopeClause = (
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  scopePending: boolean,
  frontedSepSeen: boolean,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !metricActionVerbRe.test(part.clause) &&
  !finiteClauseVerbRe.test(part.clause) &&
  (frontedPrepClauseRe.test(part.clause) ||
    ((idx === 0 || (scopePending && !frontedSepSeen && !npLeadDetRe.test(part.clause.trim()))) &&
      part.stems.size <= 3)) &&
  nextFronted;

const addStems = (target: Set<string>, src: StemSet): void => {
  for (const s of src) {
    target.add(s);
  }
};

const isSkippedEmptyDelim = (
  state: SentenceScopeState,
  part: ParsedClause,
  absorbed: boolean,
  nextSep: string,
) =>
  !absorbed &&
  state.prevHadOccs &&
  part.stems.size === 0 &&
  part.clause.trim() === '' &&
  (emptyDelimSepRe.test(part.sep) ||
    coordScopeSepRe.test(part.sep) ||
    (part.inParen && !parenBreakSepRe.test(part.sep)) ||
    (/^[;.!?]+$/u.test(part.sep) && /^[;.!?)\]]+$/u.test(nextSep)));

const canKeepFrontedGroup = (
  state: SentenceScopeState,
  part: ParsedClause,
  isFronted: boolean,
  nextSep: string,
): boolean =>
  !isFronted &&
  (state.frontedGroupId >= 0 || state.scopePending) &&
  (part.stems.size === 0 ||
    frontedBridgeSepRe.test(nextSep) ||
    frontedOpenSepRe.test(nextSep) ||
    parenSepRe.test(nextSep)) &&
  (state.activeScope.size === 0 || scopeForNonQualPart(state.activeScope, part.stems).size > 0) &&
  !hasClauseActionVerb(part.clause, metricActionGlobalRe) &&
  !hasCompletedClauseVerb(part.clause, finiteClauseVerbRe) &&
  isFrontedSepLink(part.sep, frontedBridgeSepRe, state.frontedSepSeen);

const isPreservedParenAside = (state: SentenceScopeState, part: ParsedClause): boolean =>
  part.inParen &&
  !part.parenHasMetric &&
  (state.prevHadOccs || state.frontedGroupId >= 0 || state.scopePending);

const applyEmptyCarry = (
  state: SentenceScopeState,
  part: ParsedClause,
  isFronted: boolean,
  chainedFronted: boolean,
  keepFronted: boolean,
): void => {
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
};

/** Updates sentence scope state for clauses with no numeric occurrences. */
export function applyEmptyScopePart(
  state: SentenceScopeState,
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  absorbed: boolean,
  nextSep = '',
): void {
  if (isSkippedEmptyDelim(state, part, absorbed, nextSep)) {
    if (state.frontedGroupId >= 0 && frontedSepRe.test(part.sep)) {
      state.frontedSepSeen = true;
    }
    return;
  }
  if (!absorbed && isPreservedParenAside(state, part)) {
    return;
  }
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  const isFronted = isFrontedScopeClause(
    part,
    idx,
    nextFronted,
    state.scopePending,
    state.frontedSepSeen,
  );
  const chainedFronted = isFronted && state.scopePending && frontedSepRe.test(part.sep);
  const keepFronted = canKeepFrontedGroup(state, part, isFronted, nextSep);
  state.prevClauseStart = -1;
  resetSpanCache(state.span);
  state.curGroupId = -1;
  state.frontedGroupId = chainedFronted || keepFronted ? state.frontedGroupId : -1;
  state.frontedSepSeen = keepFronted
    ? state.frontedSepSeen || frontedOpenSepRe.test(part.sep)
    : false;
  state.chainUntil = [-1, -1];
  applyEmptyCarry(state, part, isFronted, chainedFronted, keepFronted);
}

const closeParenSepRe = /^[)\]]+$/u;
const openParenSepRe = /^[([]+$/u;
const emptyPunctSepRe = /^[;.!?\s]+$/u;

const advanceEmptyFollowState = (
  sep: string,
  state: { sawDelim: boolean; closedParen: boolean },
  inParen: boolean,
  parenHasMetric: boolean,
): void => {
  if (frontedSepRe.test(sep) || (state.closedParen && openParenSepRe.test(sep))) {
    state.sawDelim = true;
    state.closedParen = false;
  } else if (closeParenSepRe.test(sep)) {
    state.closedParen = true;
  } else if (!(inParen && !parenHasMetric)) {
    if (contrastSepRe.test(sep)) {
      state.sawDelim = false;
      state.closedParen = false;
    } else if (!emptyPunctSepRe.test(sep) && !inParen) {
      state.closedParen = false;
    }
  }
};

/** Precomputes whether a clause is followed by a fronted-scope delimiter in `O(N)`. */
export function computeFrontedFollow(parsed: ReadonlyArray<ParsedClause>): ReadonlyArray<boolean> {
  const out = Array.from<boolean>({ length: parsed.length }).fill(false);
  let nextNonEmpty: ParsedClause | undefined;
  let nextIdx = -1;
  const follow = { sawDelim: false, closedParen: false };
  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    const part = parsed[i];
    if (nextNonEmpty !== undefined) {
      out[i] =
        follow.sawDelim ||
        frontedSepRe.test(nextNonEmpty.sep) ||
        isEnclosedFrontedClose(
          part?.sep ?? '',
          (part?.occs.length ?? 0) > 0,
          nextNonEmpty.sep,
          part?.inParen ?? false,
        ) ||
        (isInlineModifierPart(nextNonEmpty) && (out[nextIdx] ?? false));
    }
    if (!part) {
      continue;
    }
    if (part.occs.length > 0 || part.stems.size > 0 || part.clause.trim() !== '') {
      nextNonEmpty = part;
      nextIdx = i;
      follow.sawDelim = false;
      follow.closedParen = closeParenSepRe.test(part.sep);
    } else {
      advanceEmptyFollowState(part.sep, follow, part.inParen, part.parenHasMetric);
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
      addStems(state.activeScope, scope);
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

const isStrictSub = (sub: StemSet, sup: StemSet): boolean =>
  sub.size > 0 && sup.size > sub.size && [...sub].every((s) => sup.has(s));

/** Expands qualified resolved stems with matching carry or previous-sentence qualifiers. */
export function expandQualified(
  res: StemSet,
  carry: StemSet,
  sent: StemSet,
  prev: StemSet,
): StemSet {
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

/** Merges non-qualifier head nouns from `base` or `fallback` when `resolved` holds only qualifiers. */
export function mergeNonQualifiers(resolved: StemSet, base: StemSet, fallback?: StemSet): StemSet {
  if (resolved.size === 0 || ![...resolved].every(isShortOrPeriodQualifier)) {
    return resolved;
  }
  const srcBase = [...base].some((s) => !isShortOrPeriodQualifier(s)) ? base : (fallback ?? base);
  const nouns = [...srcBase].filter((s) => !isShortOrPeriodQualifier(s));
  return nouns.length > 0 ? new Set([...nouns, ...resolved]) : resolved;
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
  const canInheritFronted = isFrontedSepLink(partSep, frontedBridgeSepRe, state.frontedSepSeen);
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
