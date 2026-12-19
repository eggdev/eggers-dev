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
  emptyDelimSepRe,
  frontedOpenSepRe,
  frontedSepRe,
  hasClauseActionVerb,
  hasCompletedClauseVerb,
  isEnclosedFrontedClose,
  isFrontedSepLink,
  npLeadDetRe,
  parenSepRe,
} from '@repo/jobs/contract/prep-grounding-verbs';

/**
 * Source-group conflict detection and claim-group compatibility checking
 * so separate employer or period scopes cannot be stitched into one claim.
 */

const nounTagsOf = (occ: NumberOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

const contrastSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than)$/iu;

const isInlineModifierPart = (part: ParsedClause): boolean =>
  /^[([]/u.test(part.sep) &&
  !metricActionVerbRe.test(part.clause) &&
  !finiteClauseVerbRe.test(part.clause);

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
  state.curGroupId = -1;
  state.frontedGroupId = chainedFronted || keepFronted ? state.frontedGroupId : -1;
  state.frontedSepSeen = keepFronted
    ? state.frontedSepSeen || frontedOpenSepRe.test(part.sep)
    : false;
  state.chainUntil = [-1, -1];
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

const closeParenSepRe = /^[)\]]+$/u;
const openParenSepRe = /^[([]+$/u;
const emptyPunctSepRe = /^[;.!?\s]+$/u;

const advanceEmptyFollowState = (
  sep: string,
  state: { sawDelim: boolean; closedParen: boolean },
): void => {
  if (frontedSepRe.test(sep) || (state.closedParen && openParenSepRe.test(sep))) {
    state.sawDelim = true;
    state.closedParen = false;
  } else if (closeParenSepRe.test(sep)) {
    state.closedParen = true;
  } else if (contrastSepRe.test(sep)) {
    state.sawDelim = false;
    state.closedParen = false;
  } else if (!emptyPunctSepRe.test(sep)) {
    state.closedParen = false;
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
        isEnclosedFrontedClose(part?.sep ?? '', (part?.occs.length ?? 0) > 0, nextNonEmpty.sep) ||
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
      advanceEmptyFollowState(part.sep, follow);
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
