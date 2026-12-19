import { clauseSubjectStemsOf } from '@repo/jobs/contract/prep-grounding-lex';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import {
  isAllGenericAgentStems,
  isParenAsideClause,
  parenEmployerScopeOf,
} from '@repo/jobs/contract/prep-grounding-paren-scope';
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
  isBareFrontedScope,
  isEnclosedFrontedClose,
  isFrontedSepLink,
  parenBreakSepRe,
  parenSepRe,
  resetSpanCache,
} from '@repo/jobs/contract/prep-grounding-verbs';

/** Creates an empty sentence scope state with a fresh `ClauseSpanCache`. */
export const createScopeState = (): SentenceScopeState => ({
  carry: new Set(),
  carrySealed: false,
  carryIsPrep: false,
  carryHasVerb: false,
  yearCarry: new Set(),
  activeScope: new Set(),
  scopePending: false,
  scopeOnce: false,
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
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than|[.!?]+)$/iu;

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
  state: SentenceScopeState,
  nextSep: string,
  hasVerb: boolean,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !hasVerb &&
  (frontedPrepClauseRe.test(part.clause) ||
    (part.inParen && !part.parenHasMetric && parenEmployerScopeOf(part.clause) !== undefined) ||
    isBareFrontedScope(
      part.clause,
      part.stems.size,
      idx,
      state.scopePending,
      state.frontedSepSeen,
      nextSep,
      part.inParen,
      part.parenHasMetric,
      isAllGenericAgentStems(part.stems),
    )) &&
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

const isPreservedParenAside = (state: SentenceScopeState, part: ParsedClause, hasVerb: boolean) =>
  part.inParen &&
  !part.parenHasMetric &&
  (isParenAsideClause(
    part.clause,
    part.stems,
    frontedPrepClauseRe.test(part.clause),
    state.scopePending,
    state.prevHadOccs,
  ) ||
    ((state.prevHadOccs || state.frontedGroupId >= 0 || state.scopePending) &&
      (parenBreakSepRe.test(part.sep) || hasVerb)));

const closeParenSepRe = /^[)\]]+$/u;
const openParenSepRe = /^[([]+$/u;
const emptyPunctSepRe = /^[;.!?\s]+$/u;
const clauseBreakSepRe =
  /^(?:;|but|however|though|although|while|whilst|whereas|yet|and|or|nor|because|since|when|whenever|after|before|until|once|so|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|instead\s+of|rather\s+than)$/iu;
const trailingScopePrepRe = /\b(?:at|in|for|across|during|within|on|from)\s+([^()[\]]+)$/iu;

const isPpLink = (sep: string, nf: boolean) =>
  frontedBridgeSepRe.test(sep) || (/^[([]+$/u.test(sep) && nf);

const tryTrailingScopePp = (
  state: SentenceScopeState,
  part: ParsedClause,
  hasVerb: boolean,
  allowPp: boolean,
): boolean => {
  if (!allowPp || state.carryHasVerb || hasVerb || part.inParen || part.stems.size === 0) {
    return false;
  }
  const tail = trailingScopePrepRe.exec(part.clause)?.[1];
  const ppStems = tail ? clauseSubjectStemsOf(tail) : undefined;
  if (!ppStems || ppStems.size === 0) {
    return false;
  }
  Object.assign(state, {
    activeScope: new Set(ppStems),
    scopePending: true,
    scopeOnce: true,
    frontedSepSeen: true,
  });
  return true;
};

const applyEmptyCarry = (
  state: SentenceScopeState,
  part: ParsedClause,
  isFronted: boolean,
  chained: boolean,
  keep: boolean,
  hasVerb: boolean,
  idx: number,
  allowPp: boolean,
): void => {
  if (part.stems.size > 0) {
    state.carry = state.carrySealed ? new Set(state.carry) : state.carry;
    state.carrySealed = false;
    addStems(state.carry, part.stems);
    state.sentenceSubjects = state.carry;
  }
  state.carryIsPrep ||= frontedPrepClauseRe.test(part.clause) && !hasVerb;
  if (isFronted) {
    state.activeScope = chained ? state.activeScope : new Set();
    addStems(state.activeScope, part.stems);
    state.scopePending = true;
    state.scopeOnce = chained ? state.scopeOnce : idx > 0 && part.inParen;
  } else if (!keep && !tryTrailingScopePp(state, part, hasVerb, allowPp) && part.stems.size > 0) {
    Object.assign(state, { activeScope: new Set(), scopePending: false, scopeOnce: false });
  }
  if (!part.inParen) {
    state.carryHasVerb ||= hasVerb;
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
  if (!part.inParen && clauseBreakSepRe.test(part.sep)) {
    state.carryHasVerb = false;
  }
  const hasVerb =
    hasClauseActionVerb(part.clause, metricActionGlobalRe) ||
    hasCompletedClauseVerb(part.clause, finiteClauseVerbRe);
  if (!absorbed && isPreservedParenAside(state, part, hasVerb)) {
    return;
  }
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  const isFronted =
    !(state.carryHasVerb && part.inParen) &&
    isFrontedScopeClause(part, idx, nextFronted, state, nextSep, hasVerb);
  const chainedFronted =
    isFronted && state.scopePending && (frontedSepRe.test(part.sep) || part.inParen);
  const keepFronted = canKeepFrontedGroup(state, part, isFronted, nextSep);
  state.prevClauseStart = -1;
  resetSpanCache(state.span);
  state.curGroupId = -1;
  state.frontedGroupId = chainedFronted || keepFronted ? state.frontedGroupId : -1;
  state.frontedSepSeen = keepFronted && (state.frontedSepSeen || frontedOpenSepRe.test(part.sep));
  state.chainUntil = [-1, -1];
  const ppOk = isPpLink(nextSep, nextFronted);
  applyEmptyCarry(state, part, isFronted, chainedFronted, keepFronted, hasVerb, idx, ppOk);
}

const advanceEmptyFollowState = (
  part: ParsedClause,
  follow: { sawDelim: boolean; closedParen: boolean },
): void => {
  if (frontedSepRe.test(part.sep) || (follow.closedParen && openParenSepRe.test(part.sep))) {
    follow.sawDelim = true;
    follow.closedParen = false;
  } else if (closeParenSepRe.test(part.sep)) {
    follow.closedParen = true;
  } else if (!(part.inParen && !part.parenHasMetric)) {
    if (contrastSepRe.test(part.sep)) {
      follow.sawDelim = false;
      follow.closedParen = false;
    } else if (!emptyPunctSepRe.test(part.sep) && !part.inParen) {
      follow.closedParen = false;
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
          follow.closedParen,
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
      advanceEmptyFollowState(part, follow);
    }
  }
  return out;
}

const isFrontedOccScope = (p: ParsedClause, i: number, nf: boolean, s: SentenceScopeState) =>
  p.occs.some((o) => o.qualifier === undefined) &&
  !metricActionVerbRe.test(p.clause) &&
  !finiteClauseVerbRe.test(p.clause) &&
  (frontedPrepClauseRe.test(p.clause) || (i === 0 && p.stems.size <= 3) || s.carryIsPrep) &&
  nf;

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
  cont = false,
): boolean {
  const frontedOcc = !absorbed && !qualOnly && isFrontedOccScope(part, idx, nextFronted, state);
  if (frontedOcc) {
    const scope = frontedOccScopeStems(part, state.carry);
    if (state.scopePending) {
      addStems(state.activeScope, scope);
    } else {
      Object.assign(state, { activeScope: scope, scopeOnce: false });
    }
    state.scopePending = true;
  } else if (!qualOnly) {
    if (!state.scopePending && state.scopeOnce && !cont) {
      Object.assign(state, { activeScope: new Set(), scopeOnce: false });
    }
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
