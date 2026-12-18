import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import { qualKindOf, unitTagsOf } from '@repo/jobs/contract/prep-grounding-tails';
import type { GroupedOccurrence } from '@repo/jobs/contract/prep-grounding-tails';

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
  const summaries = summarizeGroups(sourceOccs);
  const conflicts = (a: number, b: number): boolean => {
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
