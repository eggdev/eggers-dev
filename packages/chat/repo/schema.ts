import { integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';

/*
 * The one table of the chat package: how many public chat questions went to
 * the model on each day, so the daily cap holds when the API restarts or
 * sleeps. It holds a count and a day, and no question or answer.
 */

/** The questions of one organization on one UTC day, `YYYY-MM-DD`. */
export const chatDays = pgTable(
  'chat_days',
  {
    organizationId: text('organization_id').notNull(),
    day: text('day').notNull(),
    questions: integer('questions').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.day] })],
);
