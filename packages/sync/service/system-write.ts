import * as Events from '@repo/sync/repo/events';
import * as Database2 from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { Change } from '@repo/sync/types/protocol';
import { Effect } from 'effect';

/**
 * Commits changes as the system actor: for code that is not a command, such
 * as a route or a webhook. No person acts, so no access rule runs. `key` must
 * be the same each time the same outside event arrives, so a repeat commits
 * once. A webhook uses the event ID of its sender.
 */
export function commitAsSystem<E, R>(
  organizationId: string,
  key: string,
  write: (db: SqlDatabase) => Effect.Effect<ReadonlyArray<Change>, E, R>,
) {
  return EventLog2.EventLog.pipe(
    Effect.flatMap((log) => log.commit(organizationId, `system:${key}`, write)),
  );
}

/** Reads whether a prior `commitAsSystem` key already committed and its recorded changes when available. */
export function findSystemCommit(organizationId: string, key: string) {
  return Database2.Database.pipe(
    Effect.flatMap((db) => Events.findTransactionChanges(db, organizationId, `system:${key}`)),
  );
}

/** Reads the latest live record data and transaction ID that wrote it, surviving log trims. */
export function findRecordWriter(organizationId: string, model: string, recordId: string) {
  return Database2.Database.pipe(
    Effect.flatMap((db) => Events.findRecordCommit(db, organizationId, model, recordId)),
  );
}
