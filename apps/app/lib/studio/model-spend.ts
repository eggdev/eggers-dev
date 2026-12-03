import type { ModelSpendView } from '@features/studio/components/studio-source';
import type { ModelSpendBody } from '@repo/chat/contract/chat';
import type { Fit } from '@repo/jobs/contract/jobs';
import type { Resume } from '@repo/jobs/contract/resume';
import { budgetUsedUp, spendLine } from '@repo/model/contract/budget';

/**
 * The state of the studio's model runs, as one string that changes when a
 * fit rating or a resume starts or settles: how many are in each state.
 */
export function modelRunsOf(
  fits: Iterable<Pick<Fit, 'state'>>,
  resumes: ReadonlyArray<Pick<Resume, 'state'>>,
): string {
  const counts = new Map<string, number>();
  for (const { state } of fits) {
    counts.set(`fit:${state}`, (counts.get(`fit:${state}`) ?? 0) + 1);
  }
  for (const { state } of resumes) {
    counts.set(`resume:${state}`, (counts.get(`resume:${state}`) ?? 0) + 1);
  }
  return [...counts].toSorted(([a], [b]) => a.localeCompare(b)).join(',');
}

/**
 * This month's spend as the studio shows it: the owner's line, and, once the
 * budget refused a call this month or the month has spent it all, why a
 * model call cannot run. A refused fit rating may need a larger hold than a
 * talk, so the refusal itself decides, not the dollars left.
 */
export const spendViewOf = (spent?: ModelSpendBody): ModelSpendView | null =>
  spent
    ? {
        line: spendLine(spent.spentUsd, spent.budgetUsd),
        usedUp:
          spent.refused || spent.spentUsd >= spent.budgetUsd
            ? budgetUsedUp(new Date(spent.resetsOn))
            : null,
      }
    : null;
