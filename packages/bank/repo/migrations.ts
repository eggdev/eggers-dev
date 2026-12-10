import init from '@repo/bank/repo/migrations/20261201022857_init/migration.sql';
import roleWebsite from '@repo/bank/repo/migrations/20261201164927_role_website/migration.sql';
import technologies from '@repo/bank/repo/migrations/20261201182134_technologies/migration.sql';
import credentialsAndCoach from '@repo/bank/repo/migrations/20261202040112_credentials_and_coach/migration.sql';
import roleKind from '@repo/bank/repo/migrations/20261202202955_role_kind/migration.sql';
import agentStats from '@repo/bank/repo/migrations/20261208211952_agent_stats/migration.sql';
import resumeMeta from '@repo/bank/repo/migrations/20261210151615_resume_meta/migration.sql';

/**
 * Each migration of the package as text, by the name of its folder. A Worker
 * has no file system, so the bundle carries the SQL. check-db holds that this
 * file imports each folder of `repo/migrations/`.
 */
export const migrations = {
  '20261201022857_init': init,
  '20261201164927_role_website': roleWebsite,
  '20261201182134_technologies': technologies,
  '20261202040112_credentials_and_coach': credentialsAndCoach,
  '20261202202955_role_kind': roleKind,
  '20261208211952_agent_stats': agentStats,
  '20261210151615_resume_meta': resumeMeta,
};
