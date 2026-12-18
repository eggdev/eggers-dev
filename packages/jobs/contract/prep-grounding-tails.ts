import {
  finiteClauseVerbRe,
  frontedPrepClauseRe,
  isQualifierStem,
  isShortOrPeriodQualifier,
  metricActionVerbRe,
} from '@repo/jobs/contract/prep-grounding-lex';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';

/**
 * Trailing qualifier attachment and sentence-fronted scope carryover helpers
 * for interview prep and role-problem metric grounding.
 */

export type StemSet = ReadonlySet<string>;

export type ParsedClause = {
  readonly clause: string;
  readonly sep: string;
  readonly occs: ReadonlyArray<NumberOccurrence>;
  readonly stems: StemSet;
};

export type SentenceScopeState = {
  carry: StemSet;
  carryIsPrep: boolean;
  yearCarry: StemSet;
  activeScope: StemSet;
  scopePending: boolean;
  sentenceSubjects: StemSet;
  prevHadOccs: boolean;
};

export function unionStems(a: StemSet, b: StemSet): StemSet {
  if (b.size === 0) {
    return a;
  }
  return a.size === 0 ? b : new Set([...a, ...b]);
}

function qualKindOf(tok: string): '' | 'period' | 'region' {
  if (!isShortOrPeriodQualifier(tok)) {
    return '';
  }
  return isQualifierStem(tok) || /\d/u.test(tok) ? 'period' : 'region';
}

export function scopeForNonQualPart(activeScope: StemSet, partStems: StemSet): StemSet {
  if (activeScope.size === 0) {
    return activeScope;
  }
  for (const kind of ['period', 'region'] as const) {
    const scopeHasKind = [...activeScope].some((s) => qualKindOf(s) === kind);
    const partHasNew = [...partStems].some((s) => qualKindOf(s) === kind && !activeScope.has(s));
    if (scopeHasKind && partHasNew) {
      return new Set();
    }
  }
  return activeScope;
}

function commaChainFeedsNextMetric(parsed: ReadonlyArray<ParsedClause>, idx: number): boolean {
  for (const next of parsed.slice(idx + 1)) {
    if (next.occs.length === 0 && next.stems.size === 0 && next.clause.trim() === '') {
      continue;
    }
    if (!/^[,:]$/u.test(next.sep)) {
      return false;
    }
    if (
      next.occs.some((o) => o.qualifier === undefined) ||
      metricActionVerbRe.test(next.clause) ||
      finiteClauseVerbRe.test(next.clause)
    ) {
      return true;
    }
  }
  return false;
}

const isFrontedScopeClause = (
  part: ParsedClause,
  idx: number,
  nextNonEmpty: ParsedClause | undefined,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !metricActionVerbRe.test(part.clause) &&
  !finiteClauseVerbRe.test(part.clause) &&
  (frontedPrepClauseRe.test(part.clause) || (idx === 0 && part.stems.size <= 3)) &&
  nextNonEmpty !== undefined &&
  /^[,:]$/u.test(nextNonEmpty.sep);

function trailingModifierStems(
  part: ParsedClause,
  feedsNextMetric: boolean,
  qualOnly: boolean,
): StemSet {
  if ((part.occs.length > 0 && !qualOnly) || metricActionVerbRe.test(part.clause)) {
    return new Set();
  }
  const parenSep = /[([]/u.test(part.sep);
  const commaOrDashSep =
    /^(?:,|–|—|-|--|:|\/)$/u.test(part.sep) &&
    (frontedPrepClauseRe.test(part.clause) ||
      qualOnly ||
      (part.stems.size > 0 && part.stems.size <= 3 && !finiteClauseVerbRe.test(part.clause))) &&
    !feedsNextMetric;
  if (!parenSep && !commaOrDashSep) {
    return new Set();
  }
  if (!qualOnly) {
    return part.stems;
  }
  return new Set([
    ...part.stems,
    ...part.occs.flatMap((occ) => (occ.qualifier ? [occ.qualifier] : [])),
  ]);
}

export function applyTrailingTail(
  parsed: ReadonlyArray<ParsedClause>,
  idx: number,
  prevHadOccs: boolean,
  out: Array<NumberOccurrence>,
): { readonly qualOnly: boolean; readonly absorbed: boolean } {
  const part = parsed[idx];
  const qualOnly =
    part !== undefined &&
    part.occs.length > 0 &&
    part.occs.every((occ) => occ.qualifier !== undefined);
  if (!part || !prevHadOccs || out.length === 0) {
    return { qualOnly, absorbed: false };
  }
  const extra = trailingModifierStems(part, commaChainFeedsNextMetric(parsed, idx), qualOnly);
  const last = extra.size > 0 ? out.at(-1) : undefined;
  if (!last) {
    return { qualOnly, absorbed: false };
  }
  out[out.length - 1] = { ...last, tailStems: unionStems(last.tailStems, extra) };
  return { qualOnly, absorbed: true };
}

export function applyEmptyScopePart(
  state: SentenceScopeState,
  part: ParsedClause,
  idx: number,
  nextNonEmpty: ParsedClause | undefined,
  absorbed: boolean,
): void {
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  state.carry = new Set([...state.carry, ...part.stems]);
  state.carryIsPrep ||=
    frontedPrepClauseRe.test(part.clause) && !metricActionVerbRe.test(part.clause);
  state.sentenceSubjects = part.stems.size > 0 ? state.carry : state.sentenceSubjects;
  if (isFrontedScopeClause(part, idx, nextNonEmpty)) {
    state.activeScope =
      state.scopePending && /^[,:]$/u.test(part.sep)
        ? unionStems(state.activeScope, part.stems)
        : part.stems;
    state.scopePending = true;
  } else if (part.stems.size > 0) {
    state.activeScope = new Set();
    state.scopePending = false;
  }
}
