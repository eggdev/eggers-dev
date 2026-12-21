import init from '@repo/jobs/repo/migrations/20261201022858_init/migration.sql';
import fitTechnologies from '@repo/jobs/repo/migrations/20261201212704_fit_technologies/migration.sql';
import applicationTracking from '@repo/jobs/repo/migrations/20261202032719_application_tracking/migration.sql';
import fitChecks from '@repo/jobs/repo/migrations/20261202043114_fit_checks/migration.sql';
import discoverySources from '@repo/jobs/repo/migrations/20261202043307_discovery_sources/migration.sql';
import linkedin from '@repo/jobs/repo/migrations/20261211182205_linkedin/migration.sql';
import boardSummaries from '@repo/jobs/repo/migrations/20261211221946_exotic_tinkerer/migration.sql';
import boardOpeningsIndex from '@repo/jobs/repo/migrations/20261212043358_first_genesis/migration.sql';
import promptAlerts from '@repo/jobs/repo/migrations/20261213012551_prompt_alerts/migration.sql';
import layaTriage from '@repo/jobs/repo/migrations/20261213164437_fixed_post/migration.sql';
import deepRequestedAt from '@repo/jobs/repo/migrations/20261213175144_glossy_the_santerians/migration.sql';
import deepAttempts from '@repo/jobs/repo/migrations/20261213181343_unusual_the_santerians/migration.sql';
import careerFitPrep from '@repo/jobs/repo/migrations/20261218005242_huge_lilith/migration.sql';
import companyApplyGuides from '@repo/jobs/repo/migrations/20261221200155_nervous_shooting_star/migration.sql';

/**
 * Each migration of the package as text, by the name of its folder. A Worker
 * has no file system, so the bundle carries the SQL. check-db holds that this
 * file imports each folder of `repo/migrations/`.
 */
export const migrations = {
  '20261201022858_init': init,
  '20261201212704_fit_technologies': fitTechnologies,
  '20261202032719_application_tracking': applicationTracking,
  '20261202043114_fit_checks': fitChecks,
  '20261202043307_discovery_sources': discoverySources,
  '20261211182205_linkedin': linkedin,
  '20261211221946_exotic_tinkerer': boardSummaries,
  '20261212043358_first_genesis': boardOpeningsIndex,
  '20261213012551_prompt_alerts': promptAlerts,
  '20261213164437_fixed_post': layaTriage,
  '20261213175144_glossy_the_santerians': deepRequestedAt,
  '20261213181343_unusual_the_santerians': deepAttempts,
  '20261218005242_huge_lilith': careerFitPrep,
  '20261221200155_nervous_shooting_star': companyApplyGuides,
};
