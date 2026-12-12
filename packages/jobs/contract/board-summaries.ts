import { workplaces } from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import type { Board } from '@repo/jobs/contract/boards';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { list, oneOf, text } from '@repo/sync/contract/fields';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

export const boardSummaryLimits = {
  boardUrl: 500,
  paySummary: 120,
} as const;

/**
 * Synced hiring summary for one supported ATS board, updated whenever the
 * server reads that board via on-demand inspection, hourly watch pulls, or
 * the daily catalog sweep.
 */
export const boardSummaryRecord = record('BoardSummary', {
  fields: {
    id: 'string',
    boardUrl: text({ max: boardSummaryLimits.boardUrl }),
    totalOpenings: 'integer',
    sweOpenings: 'integer',
    newestPostedAt: 'string',
    newestSweAt: 'string',
    workplaces: list(oneOf(...workplaces)),
    paySummary: text({ max: boardSummaryLimits.paySummary }),
    checkedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type BoardSummary = RowOf<typeof boardSummaryRecord>;

/** Stable lowercase summary key matching one public Greenhouse, Lever, or Ashby board. */
export function boardSummaryKeyOf(board: Pick<Board, 'provider' | 'eu' | 'name'>): string {
  return `${board.provider}:${board.eu ? 'eu:' : ''}${board.name.toLowerCase()}`;
}

export type SummarizableOpening = {
  readonly title: string;
  readonly department: string;
  readonly workplace: string;
  readonly postedAt: string;
  readonly closesAt?: string | null;
  readonly pay?: string | null;
};

function newerIso(current: string, candidate: string, now: number): string {
  const parsed = Date.parse(candidate);
  if (!Number.isFinite(parsed) || parsed > now) {
    return current;
  }
  const normalized = new Date(parsed).toISOString();
  if (!current) {
    return normalized;
  }
  return Date.parse(normalized) > Date.parse(current) ? normalized : current;
}

/** Computes a compact hiring summary across active openings of one board. */
export function summarizeOpenings(
  id: string,
  boardUrl: string,
  openings: ReadonlyArray<SummarizableOpening>,
  checkedAt: string,
  now: number,
): BoardSummary {
  let totalOpenings = 0;
  let sweOpenings = 0;
  let newestPostedAt = '';
  let newestSweAt = '';
  const workplaceSet = new Set<Workplace>();
  let swePay = '';
  let anyPay = '';

  for (const opening of openings) {
    if (opening.closesAt) {
      const closes = Date.parse(opening.closesAt);
      if (Number.isFinite(closes) && closes <= now) {
        continue;
      }
    }
    totalOpenings += 1;
    newestPostedAt = newerIso(newestPostedAt, opening.postedAt, now);
    const placeType = workplaces.find((value) => value === opening.workplace);
    if (placeType) {
      workplaceSet.add(placeType);
    }
    const pay = (opening.pay ?? '').trim();
    if (pay && !anyPay) {
      anyPay = pay;
    }
    if (isSoftwareRole(opening.title, opening.department)) {
      sweOpenings += 1;
      newestSweAt = newerIso(newestSweAt, opening.postedAt, now);
      if (pay && !swePay) {
        swePay = pay;
      }
    }
  }

  return {
    id,
    boardUrl: boardUrl.slice(0, boardSummaryLimits.boardUrl),
    totalOpenings,
    sweOpenings,
    newestPostedAt,
    newestSweAt,
    workplaces: workplaces.filter((value) => workplaceSet.has(value)),
    paySummary: (swePay || anyPay).slice(0, boardSummaryLimits.paySummary),
    checkedAt,
  };
}
