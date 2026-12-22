import type { Role } from '@repo/bank/contract/bank';
import * as Resume from '@repo/jobs/contract/resume';

/**
 * Per-role bullet budgets and two-pass minimum scaling for the resume plan.
 */

/** A YYYY-MM string as an integer month index, or null when missing/invalid. */
export const monthOf = (value: string) => {
  const [, year, month] = /^(\d{4})-(\d{2})$/u.exec(value) ?? [];
  return year && month ? Number(year) * 12 + Number(month) - 1 : null;
};

/**
 * The budget of a job by its mark, or by its tenure and recency when it has
 * none: a primary role 4 to 5, a concurrent one 3 to 4, an early one 1, a
 * foundational one of two years or more 2 to 3, a shorter one 1 to 2. An
 * unmarked role of 18 months or more that ended within 30 months of the
 * latest role counts as primary; one with no confirmed software technologies
 * (in a bank that has them) or that ended more than 8 years (96 months)
 * before the latest role decays to early (1 bullet).
 */
export function jobBudget(role: Role, latestEnd: number, now: number, hasTech = true) {
  const tag = role.resumeRole ?? '';
  const start = monthOf(role.start);
  const end = Math.min(now, monthOf(role.end) ?? now);
  const tenure = start === null ? 0 : Math.max(0, end - start);
  if (tag === 'early' || (tag === '' && (!hasTech || latestEnd - end > 96))) {
    return { min: 1, max: 1, tier1: false };
  }
  if (tag === 'concurrent') {
    return { min: 3, max: 4, tier1: true };
  }
  if (tag === 'primary' || (tenure >= 18 && latestEnd - end <= 30)) {
    return { min: 4, max: 5, tier1: true };
  }
  return tenure >= 24 ? { min: 2, max: 3, tier1: false } : { min: 1, max: 2, tier1: false };
}

/** Two-pass floor scaling when summed minimums exceed the 24-bullet resume cap. */
export function scaleMinimums<U extends { min: number }>(all: ReadonlyArray<U>): void {
  const floor = all.reduce((sum, unit) => sum + unit.min, 0);
  if (floor <= Resume.resumeLimits.lines) {
    return;
  }
  const want = new Map(all.map((unit) => [unit, unit.min]));
  let remaining: number = Resume.resumeLimits.lines;
  for (const unit of all) {
    if (unit.min === 0) {
      continue;
    }
    unit.min = remaining > 0 ? 1 : 0;
    remaining = Math.max(0, remaining - unit.min);
  }
  const extraWant = all.reduce(
    (sum, unit) => sum + Math.max(0, (want.get(unit) ?? 0) - unit.min),
    0,
  );
  if (remaining === 0 || extraWant === 0) {
    return;
  }
  const pool = remaining;
  for (const unit of all) {
    const extra = Math.max(0, (want.get(unit) ?? 0) - unit.min);
    if (extra === 0 || remaining === 0) {
      continue;
    }
    const add = Math.min(extra, remaining, Math.floor((extra * pool) / extraWant));
    unit.min += add;
    remaining -= add;
  }
}
