import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/*
 * The tables of the chat package. They hold counts, days and times, and no
 * question or answer.
 */

/**
 * How many public chat questions went to the model on one UTC day,
 * `YYYY-MM-DD`, in one organization, so the daily cap holds when the object
 * sleeps.
 */
export const chatDays = sqliteTable(
  'chat_days',
  {
    organizationId: text('organization_id').notNull(),
    day: text('day').notNull(),
    questions: integer('questions').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.day] })],
);

/**
 * Each public question that the limits let through, in the last hour: the
 * SHA-256 of its visitor and its time in milliseconds. The Durable Object
 * forgets its memory when it sleeps, so the sliding windows of the limits
 * live here. A refused question writes no row, and a row older than the
 * longest window goes, so the overall limit bounds the table.
 */
export const chatQuestions = sqliteTable(
  'chat_questions',
  {
    visitor: text('visitor').notNull(),
    at: integer('at').notNull(),
  },
  (table) => [
    index('chat_questions_visitor').on(table.visitor, table.at),
    index('chat_questions_at').on(table.at),
  ],
);
