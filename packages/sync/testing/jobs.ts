import type { SqlDatabase } from '@repo/sync/service/database';

export function jobsNamed(db: SqlDatabase, name: string) {
  return db<{
    readonly id: string;
    readonly status: string;
    readonly attempts: number;
    readonly run_at: number;
    readonly last_error: string | null;
  }>`
    SELECT id, status, attempts, run_at, last_error
    FROM sync_jobs WHERE name = ${name}
  `;
}
