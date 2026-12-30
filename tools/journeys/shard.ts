import * as Journeys from '@tools/journeys/journeys';
import type { Journey } from '@tools/journeys/journeys';

export type ShardSpec = {
  readonly index: number;
  readonly total: number;
};

export function parseShardSpec(raw?: string): ShardSpec | null | string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return null;
  }
  const match = /^([1-9]\d*)\/([1-9]\d*)$/u.exec(trimmed);
  if (!match) {
    return `Invalid JOURNEY_SHARD "${trimmed}"; expected <index>/<total> such as 1/3.`;
  }
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (index < 1 || total < 1 || index > total) {
    return `Invalid JOURNEY_SHARD "${trimmed}"; shard index must be between 1 and ${total}.`;
  }
  return { index, total };
}

/**
 * Deterministically partitions `selected` journeys across `total` shards using
 * longest-budget-first bin assignment, preserving original journey order within
 * each returned shard.
 */
export function selectJourneyShard(
  root: string,
  selected: ReadonlyArray<Journey>,
  rawSpec: string | undefined,
): Journey[] | string {
  const spec = parseShardSpec(rawSpec);
  if (spec === null) {
    return [...selected];
  }
  if (typeof spec === 'string') {
    return spec;
  }
  if (spec.total === 1) {
    return [...selected];
  }
  const orderIndex = new Map(selected.map((journey, idx) => [journey.file, idx]));
  const weighted = selected
    .map((journey) => ({
      journey,
      budget: Journeys.budgetOf(root, journey),
    }))
    .toSorted(
      (a, b) =>
        b.budget - a.budget ||
        a.journey.id.localeCompare(b.journey.id) ||
        a.journey.file.localeCompare(b.journey.file),
    );

  const bins: Journey[][] = Array.from({ length: spec.total }, () => []);
  const totals = Array.from({ length: spec.total }, () => 0);
  for (const item of weighted) {
    let bestBin = 0;
    for (let idx = 1; idx < spec.total; idx += 1) {
      const idxLoad = totals[idx] ?? 0;
      const bestLoad = totals[bestBin] ?? 0;
      const idxCount = bins[idx]?.length ?? 0;
      const bestCount = bins[bestBin]?.length ?? 0;
      if (idxLoad < bestLoad || (idxLoad === bestLoad && idxCount < bestCount)) {
        bestBin = idx;
      }
    }
    bins[bestBin]?.push(item.journey);
    totals[bestBin] = (totals[bestBin] ?? 0) + item.budget;
  }

  const chosen = bins[spec.index - 1] ?? [];
  return chosen.toSorted((a, b) => (orderIndex.get(a.file) ?? 0) - (orderIndex.get(b.file) ?? 0));
}
