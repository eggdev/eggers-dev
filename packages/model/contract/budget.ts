/**
 * The monthly budget of every model call, and its words. The server holds
 * calls to it; the studio and the public page read only the words. This
 * module is plain data and functions, so a screen may import it.
 */

/** The most that every model call together may cost in one calendar month, UTC, in US dollars. */
export const monthlyModelBudgetUsd = 10;

/** The month of a time, `YYYY-MM`, in UTC: the key of its spend. */
export const monthOf = (at: Date) => at.toISOString().slice(0, 7);

/** The first day of the month after a time, in UTC, when the budget starts again. */
export const budgetResetOf = (at: Date) =>
  new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));

/** A day as the studio writes it, such as "January 1, 2027". */
const dayText = (day: Date) =>
  day.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** Dollars as the studio writes them: cents, and a whole budget with none. */
const dollars = (usd: number) => (Number.isInteger(usd) ? `$${usd}` : `$${usd.toFixed(2)}`);

/** Why the studio's model call did not run while the budget is spent, with the day it resets. */
export const budgetUsedUp = (resetsOn: Date) =>
  `This month's model budget of ${dollars(monthlyModelBudgetUsd)} is used up. It resets on ${dayText(resetsOn)}.`;

/** Why the public chat does not answer while the budget is spent. It names no sum. */
export const publicBudgetUsedUp = 'The assistant is resting until the 1st of next month.';

/** The owner's line of this month's spend, such as "Model spend this month: $1.23 of $10". */
export const spendLine = (spentUsd: number, budgetUsd = monthlyModelBudgetUsd) =>
  `Model spend this month: $${spentUsd.toFixed(2)} of ${dollars(budgetUsd)}`;
