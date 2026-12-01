import { chatDays } from '@repo/chat/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { getTableName, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/**
 * Counts one more question on a day, in one statement, and returns the count
 * of that day with it. Two questions at once each get their own count.
 */
export function countQuestion(db: DrizzleDatabase, organizationId: string, day: string) {
  return db
    .insert(chatDays)
    .values({ organizationId, day, questions: 1 })
    .onConflictDoUpdate({
      target: [chatDays.organizationId, chatDays.day],
      set: { questions: sql`${chatDays.questions} + 1` },
    })
    .returning()
    .pipe(
      Effect.flatMap(storedRow(getTableName(chatDays))),
      Effect.map((row) => row.questions),
    );
}
