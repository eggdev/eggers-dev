import init from '@repo/bank/repo/migrations/0001_init.sql';
import roleWebsite from '@repo/bank/repo/migrations/0002_role_website.sql';
import technologies from '@repo/bank/repo/migrations/0003_technologies.sql';
import credentialsAndCoach from '@repo/bank/repo/migrations/0004_credentials_and_coach.sql';
import roleKind from '@repo/bank/repo/migrations/0005_role_kind.sql';
import agentStats from '@repo/bank/repo/migrations/0006_agent_stats.sql';
import resumeMeta from '@repo/bank/repo/migrations/0007_resume_meta.sql';
import type { BundledMigration } from '@repo/sync/service/migrations';

export const migrations: ReadonlyArray<BundledMigration> = [
  { name: '0001_init', legacyName: '20261201022857_init', sql: init },
  { name: '0002_role_website', legacyName: '20261201164927_role_website', sql: roleWebsite },
  { name: '0003_technologies', legacyName: '20261201182134_technologies', sql: technologies },
  {
    name: '0004_credentials_and_coach',
    legacyName: '20261202040112_credentials_and_coach',
    sql: credentialsAndCoach,
  },
  { name: '0005_role_kind', legacyName: '20261202202955_role_kind', sql: roleKind },
  { name: '0006_agent_stats', legacyName: '20261208211952_agent_stats', sql: agentStats },
  { name: '0007_resume_meta', legacyName: '20261210151615_resume_meta', sql: resumeMeta },
];
