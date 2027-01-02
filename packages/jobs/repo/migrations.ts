import init from '@repo/jobs/repo/migrations/0001_init.sql';
import fitTechnologies from '@repo/jobs/repo/migrations/0002_fit_technologies.sql';
import applicationTracking from '@repo/jobs/repo/migrations/0003_application_tracking.sql';
import fitChecks from '@repo/jobs/repo/migrations/0004_fit_checks.sql';
import discoverySources from '@repo/jobs/repo/migrations/0005_discovery_sources.sql';
import linkedin from '@repo/jobs/repo/migrations/0006_linkedin.sql';
import boardSummaries from '@repo/jobs/repo/migrations/0007_board_summaries.sql';
import boardOpeningsIndex from '@repo/jobs/repo/migrations/0008_board_openings_index.sql';
import promptAlerts from '@repo/jobs/repo/migrations/0009_prompt_alerts.sql';
import layaTriage from '@repo/jobs/repo/migrations/0010_laya_triage.sql';
import deepRequestedAt from '@repo/jobs/repo/migrations/0011_deep_requested_at.sql';
import deepAttempts from '@repo/jobs/repo/migrations/0012_deep_attempts.sql';
import careerFitPrep from '@repo/jobs/repo/migrations/0013_career_fit_prep.sql';
import companyApplyGuides from '@repo/jobs/repo/migrations/0014_company_apply_guides.sql';
import scalableIndexes from '@repo/jobs/repo/migrations/0015_scalable_indexes.sql';
import perfIndexes from '@repo/jobs/repo/migrations/0016_perf_indexes.sql';
import interviewPrepQuestionsToAsk from '@repo/jobs/repo/migrations/0017_interview_prep_questions_to_ask.sql';
import resumeLineEdits from '@repo/jobs/repo/migrations/0018_resume_line_edits.sql';
import type { BundledMigration } from '@repo/sync/service/migrations';

export const migrations: ReadonlyArray<BundledMigration> = [
  { name: '0001_init', legacyName: '20261201022858_init', sql: init },
  {
    name: '0002_fit_technologies',
    legacyName: '20261201212704_fit_technologies',
    sql: fitTechnologies,
  },
  {
    name: '0003_application_tracking',
    legacyName: '20261202032719_application_tracking',
    sql: applicationTracking,
  },
  { name: '0004_fit_checks', legacyName: '20261202043114_fit_checks', sql: fitChecks },
  {
    name: '0005_discovery_sources',
    legacyName: '20261202043307_discovery_sources',
    sql: discoverySources,
  },
  { name: '0006_linkedin', legacyName: '20261211182205_linkedin', sql: linkedin },
  {
    name: '0007_board_summaries',
    legacyName: '20261211221946_exotic_tinkerer',
    sql: boardSummaries,
  },
  {
    name: '0008_board_openings_index',
    legacyName: '20261212043358_first_genesis',
    sql: boardOpeningsIndex,
  },
  { name: '0009_prompt_alerts', legacyName: '20261213012551_prompt_alerts', sql: promptAlerts },
  { name: '0010_laya_triage', legacyName: '20261213164437_fixed_post', sql: layaTriage },
  {
    name: '0011_deep_requested_at',
    legacyName: '20261213175144_glossy_the_santerians',
    sql: deepRequestedAt,
  },
  {
    name: '0012_deep_attempts',
    legacyName: '20261213181343_unusual_the_santerians',
    sql: deepAttempts,
  },
  { name: '0013_career_fit_prep', legacyName: '20261218005242_huge_lilith', sql: careerFitPrep },
  {
    name: '0014_company_apply_guides',
    legacyName: '20261221200155_nervous_shooting_star',
    sql: companyApplyGuides,
  },
  { name: '0015_scalable_indexes', sql: scalableIndexes },
  { name: '0016_perf_indexes', sql: perfIndexes },
  { name: '0017_interview_prep_questions_to_ask', sql: interviewPrepQuestionsToAsk },
  { name: '0018_resume_line_edits', sql: resumeLineEdits },
];
