import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

/** Atomically counts one more question on a day and returns the updated count. */
export function countQuestion(db: SyncDb.SqlDatabase, organizationId: string, day: string) {
  return db
    .unsafe<{ readonly questions: number }>(
      `INSERT INTO chat_days (organization_id, day, questions) VALUES (?, ?, 1)
       ON CONFLICT (organization_id, day) DO UPDATE SET questions = chat_days.questions + 1
       RETURNING questions`,
      [organizationId, day],
    )
    .pipe(
      Effect.flatMap(storedRow('chat_days')),
      Effect.map(({ questions }) => SyncDb.asNumber(questions)),
    );
}
