import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import { qualKindOf, unitTagsOf } from '@repo/jobs/contract/prep-grounding-tails';
import type { GroupedOccurrence, StemSet } from '@repo/jobs/contract/prep-grounding-tails';

/**
 * Deduplicated, indexed claim-group compatibility checking so repeated metrics
 * scale linearly without quadratic candidate-by-source or prefix rescans.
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

type UniqueSrc = {
  readonly sample: GroupedOccurrence;
  readonly groupIds: Array<number>;
  readonly groupIdSet: Set<number>;
};

const sharesAny = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  [...a].some((s) => b.has(s));

const nounTagsOf = (occ: NumberOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

const sortedUnique = (xs: Iterable<string>): string => [...new Set(xs)].toSorted().join('\u0001');

const occSig = (occ: GroupedOccurrence): string =>
  `${occ.digits}\0${occ.plus ? '1' : '0'}\0${occ.rel}\0${sortedUnique(occ.aliasPairs)}\0${sortedUnique(occ.nounPairs)}\0${sortedUnique(occ.subjectStems)}\0${sortedUnique(occ.tailStems)}`;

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

function indexUniqueSources(sourceOccs: ReadonlyArray<GroupedOccurrence>) {
  const bySig = new Map<string, UniqueSrc>();
  const emptyByDigits = new Map<string, Array<UniqueSrc>>();
  const byDigitStem = new Map<string, Array<UniqueSrc>>();
  const pushTo = (map: Map<string, Array<UniqueSrc>>, key: string, val: UniqueSrc) => {
    const arr = map.get(key);
    if (arr) {
      arr.push(val);
    } else {
      map.set(key, [val]);
    }
  };
  for (const src of sourceOccs) {
    const sig = occSig(src);
    const existing = bySig.get(sig);
    if (existing) {
      if (!existing.groupIdSet.has(src.groupId)) {
        existing.groupIdSet.add(src.groupId);
        existing.groupIds.push(src.groupId);
      }
      continue;
    }
    const entry: UniqueSrc = {
      sample: src,
      groupIds: [src.groupId],
      groupIdSet: new Set([src.groupId]),
    };
    bySig.set(sig, entry);
    if (src.subjectStems.size === 0 && src.tailStems.size === 0) {
      pushTo(emptyByDigits, src.digits, entry);
      continue;
    }
    const seen = new Set<string>();
    for (const s of src.subjectStems) {
      seen.add(s);
      pushTo(byDigitStem, `${src.digits}\0${s}`, entry);
    }
    for (const s of src.tailStems) {
      if (!seen.has(s)) {
        pushTo(byDigitStem, `${src.digits}\0${s}`, entry);
      }
    }
  }
  return { emptyByDigits, byDigitStem };
}

function bucketForCandidate(
  cand: GroupedOccurrence,
  knownStems: ReadonlySet<string>,
  emptyByDigits: ReadonlyMap<string, ReadonlyArray<UniqueSrc>>,
  byDigitStem: ReadonlyMap<string, ReadonlyArray<UniqueSrc>>,
): ReadonlyArray<UniqueSrc> {
  let sawKnown = false;
  let smallest: ReadonlyArray<UniqueSrc> | undefined;
  const consider = (s: string) => {
    if (!knownStems.has(s)) {
      return;
    }
    sawKnown = true;
    const bucket = byDigitStem.get(`${cand.digits}\0${s}`);
    if (!bucket) {
      smallest = [];
    } else if (!smallest || bucket.length < smallest.length) {
      smallest = bucket;
    }
  };
  for (const s of cand.subjectStems) {
    consider(s);
    if (smallest?.length === 0) {
      return [];
    }
  }
  for (const s of cand.tailStems) {
    consider(s);
    if (smallest?.length === 0) {
      return [];
    }
  }
  return sawKnown ? (smallest ?? []) : (emptyByDigits.get(cand.digits) ?? []);
}

function buildGidLists(entries: ReadonlyArray<ReadonlyArray<UniqueSrc>>) {
  return entries.map((srcs) => {
    const ids: Array<number> = [];
    const set = new Set<number>();
    for (const u of srcs) {
      for (const gid of u.groupIds) {
        if (!set.has(gid)) {
          set.add(gid);
          ids.push(gid);
        }
      }
    }
    return { ids, set };
  });
}

function hasCommonGid(
  lists: ReadonlyArray<{ readonly ids: Array<number>; readonly set: Set<number> }>,
) {
  let minIdx = 0;
  for (let i = 1; i < lists.length; i += 1) {
    if ((lists[i]?.ids.length ?? 0) < (lists[minIdx]?.ids.length ?? 0)) {
      minIdx = i;
    }
  }
  return (lists[minIdx]?.ids ?? []).some((gid) => lists.every((l) => l.set.has(gid)));
}

/** Whether candidate relation `c` is compatible with source relation `s`. */
const boundRels = new Set(
  'under over at-most at-least not-equal approx plus-minus within'.split(' '),
);
export const relMatches = (c: string, s: string): boolean =>
  (c === '' && !boundRels.has(s)) ||
  c === s ||
  (c === 'at' && s === 'to') ||
  (c === 'equal' && s === '');

/** Advances `cur` monotonically to the next occurrence after `idx` carrying subject stems. */
export function nextIntraStems(
  occs: ReadonlyArray<NumberOccurrence>,
  cur: { i: number },
  idx: number,
): StemSet | undefined {
  if (cur.i <= idx) {
    cur.i = idx + 1;
  }
  while (cur.i < occs.length && occs[cur.i]?.subjectStems.size === 0) {
    cur.i += 1;
  }
  return occs[cur.i]?.subjectStems;
}

/** Whether any candidate claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleClaimGroup(
  candOccs: ReadonlyArray<GroupedOccurrence>,
  sourceOccs: ReadonlyArray<GroupedOccurrence>,
  knownStems: ReadonlySet<string>,
  matches: (cand: GroupedOccurrence, src: GroupedOccurrence) => boolean,
): boolean {
  const { emptyByDigits, byDigitStem } = indexUniqueSources(sourceOccs);
  const matchCache = new Map<string, ReadonlyArray<UniqueSrc>>();
  const byClaim = new Map<number, Array<ReadonlyArray<UniqueSrc>>>();
  const seenByClaim = new Map<number, Set<string>>();
  for (const cand of candOccs) {
    const sig = occSig(cand);
    let matched = matchCache.get(sig);
    if (!matched) {
      matched = bucketForCandidate(cand, knownStems, emptyByDigits, byDigitStem).filter((u) =>
        matches(cand, u.sample),
      );
      matchCache.set(sig, matched);
    }
    if (matched.length === 0) {
      return true;
    }
    if (cand.qualifier !== undefined) {
      continue;
    }
    let seen = seenByClaim.get(cand.groupId);
    if (!seen) {
      seen = new Set();
      seenByClaim.set(cand.groupId, seen);
    }
    if (seen.has(sig)) {
      continue;
    }
    seen.add(sig);
    const list = byClaim.get(cand.groupId);
    if (list) {
      list.push(matched);
    } else {
      byClaim.set(cand.groupId, [matched]);
    }
  }
  let summaries: Map<number, GroupSummary> | undefined;
  const conflictCache = new Map<string, boolean>();
  const conflicts = (a: number, b: number): boolean => {
    const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
    const cached = conflictCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    summaries ??= summarizeGroups(sourceOccs);
    const sa = summaries.get(a);
    const sb = summaries.get(b);
    const res = sa !== undefined && sb !== undefined && groupsConflict(sa, sb);
    conflictCache.set(key, res);
    return res;
  };
  for (const entries of byClaim.values()) {
    if (entries.length < 2) {
      continue;
    }
    const gidLists = buildGidLists(entries);
    if (hasCommonGid(gidLists)) {
      continue;
    }
    const raw = gidLists.map((l) => l.ids);
    const ok =
      raw.length <= 8
        ? canAssign(raw, 0, [], conflicts)
        : !raw.some((l1, i) =>
            raw.slice(i + 1).some((l2) => l1.every((g1) => l2.every((g2) => conflicts(g1, g2)))),
          );
    if (!ok) {
      return true;
    }
  }
  return false;
}
