import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import { chatQualKindOf, chatUnitTagsOf } from '@repo/chat/service/studio-metric-tails';
import type { GroupedChatOccurrence } from '@repo/chat/service/studio-metric-tails';

/**
 * Source-group conflict detection and claim-group compatibility checking
 * so separate employer or period scopes cannot be stitched into one chat claim.
 */

type ChatMetricSig = {
  readonly digits: string;
  readonly rel: string;
  readonly units: Set<string>;
  readonly nouns: Set<string>;
  readonly subjects: Set<string>;
};

type ChatGroupSummary = {
  readonly id: number;
  readonly all: Set<string>;
  readonly tails: Set<string>;
  readonly periods: Set<string>;
  readonly regions: Set<string>;
  readonly metrics: Array<ChatMetricSig>;
};

const chatSharesAny = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  [...a].some((s) => b.has(s));

const chatNounTagsOf = (occ: ChatOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

function recordChatStem(sum: ChatGroupSummary, s: string, target: Set<string>): void {
  sum.all.add(s);
  const k = chatQualKindOf(s);
  if (k === 'period') {
    sum.periods.add(s);
  } else if (k === 'region') {
    sum.regions.add(s);
  } else {
    target.add(s);
  }
}

function summarizeChatGroups(
  occs: ReadonlyArray<GroupedChatOccurrence>,
): Map<number, ChatGroupSummary> {
  const map = new Map<number, ChatGroupSummary>();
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
      recordChatStem(sum, occ.qualifier, new Set());
      continue;
    }
    const subjects = new Set<string>();
    for (const s of occ.subjectStems) {
      recordChatStem(sum, s, subjects);
    }
    for (const s of occ.tailStems) {
      recordChatStem(sum, s, sum.tails);
    }
    sum.metrics.push({
      digits: occ.digits,
      rel: occ.rel,
      units: new Set(chatUnitTagsOf(occ)),
      nouns: new Set(chatNounTagsOf(occ)),
      subjects,
    });
  }
  return map;
}

const chatGroupsConflict = (a: ChatGroupSummary, b: ChatGroupSummary): boolean =>
  a.id !== b.id &&
  ((a.periods.size > 0 && b.periods.size > 0 && !chatSharesAny(a.periods, b.periods)) ||
    (a.regions.size > 0 && b.regions.size > 0 && !chatSharesAny(a.regions, b.regions)) ||
    ([...a.tails].some((s) => !b.all.has(s)) && [...b.tails].some((s) => !a.all.has(s))) ||
    a.metrics.some((ma) =>
      b.metrics.some(
        (mb) =>
          ma.digits !== mb.digits &&
          ma.rel === mb.rel &&
          chatSharesAny(ma.units, mb.units) &&
          (chatSharesAny(ma.subjects, mb.subjects) || chatSharesAny(ma.nouns, mb.nouns)),
      ),
    ));

function canAssignChat(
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
      canAssignChat(lists, idx + 1, [...chosen, gid], conflicts),
  );
}

/** Whether any candidate chat claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleChatClaimGroup(
  candOccs: ReadonlyArray<GroupedChatOccurrence>,
  sourceOccs: ReadonlyArray<GroupedChatOccurrence>,
  matches: (cand: GroupedChatOccurrence, src: GroupedChatOccurrence) => boolean,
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
  const summaries = summarizeChatGroups(sourceOccs);
  const conflicts = (a: number, b: number): boolean => {
    const sa = summaries.get(a);
    const sb = summaries.get(b);
    return sa !== undefined && sb !== undefined && chatGroupsConflict(sa, sb);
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
        ? canAssignChat(lists, 0, [], conflicts)
        : !lists.some((l1, i) =>
            lists.slice(i + 1).some((l2) => l1.every((g1) => l2.every((g2) => conflicts(g1, g2)))),
          );
    if (!ok) {
      return true;
    }
  }
  return false;
}
