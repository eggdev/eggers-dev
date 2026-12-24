import * as Contacts from '@repo/jobs/repo/contacts';
import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import type * as Query from '@repo/jobs/types/studio-query';
import type * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

const activePredicate = "j.stage IN ('Applied', 'Interviewing', 'Offer')";
const archivedPredicate = `(j.stage = 'Closed' AND (j.applied_at IS NOT NULL OR EXISTS (
  SELECT 1 FROM json_each(j.stage_history) WHERE json_extract(value, '$.stage') IN ('Applied', 'Interviewing', 'Offer')
)))`;
const applicationScopes = {
  active: activePredicate,
  applied: "j.stage = 'Applied'",
  interviewing: "j.stage = 'Interviewing'",
  offer: "j.stage = 'Offer'",
  archived: archivedPredicate,
  all: `(${activePredicate} OR ${archivedPredicate})`,
};

export function queryApplications(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  query: Query.ApplicationsQuery,
) {
  const status = query.status ?? 'active';
  const scope = (predicate: string) => ({
    sql: `j.organization_id = ? AND ${predicate}`,
    params: [organizationId],
  });
  return Effect.gen(function* () {
    const [page, byStage] = yield* Effect.all([
      JobQuery.readPage(
        db,
        scope(applicationScopes[status]),
        { ...query, sort: query.sort ?? 'updated' },
        true,
      ),
      JobQuery.readCounts(db, scope(applicationScopes.all), false),
    ]);
    const totals = new Map(byStage.map((row) => [row.stage, row.total]));
    const applied = totals.get('Applied') ?? 0;
    const interviewing = totals.get('Interviewing') ?? 0;
    const offer = totals.get('Offer') ?? 0;
    const archived = totals.get('Closed') ?? 0;
    const active = applied + interviewing + offer;
    const counts = { active, applied, interviewing, offer, archived, all: active + archived };
    const contacts = yield* Contacts.contactsForJobs(
      db,
      organizationId,
      page.rows.map((row) => row.id),
    );
    const byJob = Map.groupBy(contacts, (contact) => contact.jobId);
    const result: Query.ApplicationsPage = {
      applications: page.rows.map((row) => ({
        ...JobQuery.summaryOf(row),
        notes: row.notes,
        contacts: byJob.get(row.id) ?? [],
      })),
      counts,
      total: counts[status],
      nextCursor: page.nextCursor,
    };
    return result;
  });
}
