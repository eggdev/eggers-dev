import type { TechnologyStatus } from '@repo/bank/contract/bank';
import * as TechnologyRepo from '@repo/bank/repo/technologies';
import type * as SyncDb from '@repo/sync/service/database';
import { Clock, Effect } from 'effect';

/**
 * Moves one technology from the state `from` to the state `to`. A technology
 * in any other state stays as it is, so a late confirm cannot bring back a
 * removed one, and a late dismiss cannot lower a confirmed one. A technology
 * that is gone changes nothing.
 */
export function moveTechnology(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  id: string,
  from: TechnologyStatus,
  to: TechnologyStatus,
) {
  return Effect.gen(function* () {
    const current = yield* TechnologyRepo.findTechnology(db, organizationId, id);
    if (current?.status !== from) {
      return [];
    }
    const updatedAt = new Date(yield* Clock.currentTimeMillis);
    return [
      TechnologyRepo.technologyChange(
        yield* TechnologyRepo.saveTechnology(db, { ...current, status: to, updatedAt }),
      ),
    ];
  });
}
