import * as Applications from '@repo/jobs/contract/applications';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as InterviewPrep from '@repo/jobs/contract/interview-prep';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Resume from '@repo/jobs/contract/resume';
import * as Sources from '@repo/jobs/contract/sources';
import type { Model, RecordRow } from '@repo/sync/contract/record';
import { Schema } from 'effect';

function recordSchema<Row extends RecordRow>(model: Model<Row>) {
  return Schema.declare(model.is);
}

const fit = Schema.Struct({
  state: Schema.Literals(Jobs.fitStates),
  score: Schema.Int,
  grade: Schema.Literals(['', ...FitChecks.fitGrades]),
  recommendation: Schema.Literals(['', ...Jobs.recommendations]),
  depth: Schema.Literals(FitChecks.fitDepths),
  confidence: Schema.Int,
  stopCount: Schema.Int,
  qualificationCount: Schema.Int,
  missingRequiredCount: Schema.Int,
  ratedAt: Schema.String,
});

const jobSummary = Schema.Struct({
  id: Schema.String,
  company: Schema.String,
  companyId: Schema.String,
  title: Schema.String,
  place: Schema.String,
  url: Schema.String,
  source: Schema.Literals(['typed', 'pull', 'link']),
  foundBy: Schema.Literals(['', ...Sources.sourceIds]),
  stage: Schema.Literals(Applications.stages),
  listed: Schema.Boolean,
  readState: Schema.Literals(['done', 'reading', 'failed']),
  readProblem: Schema.Literals(Jobs.readProblems),
  pay: Schema.String,
  workplace: Schema.Literals(['', ...Applications.workplaces]),
  department: Schema.String,
  foundAt: Schema.String,
  updatedAt: Schema.String,
  postedAt: Schema.String,
  closesAt: Schema.String,
  appliedAt: Schema.String,
  appliedVia: Schema.Literals(['', ...Applications.howApplied]),
  followUpAt: Schema.String,
  promptAlertCount: Schema.Int,
  contactCount: Schema.Int,
  fit: Schema.NullOr(fit),
});
export type JobSummary = typeof jobSummary.Type;

const counts = Schema.Record(Schema.Literals(Applications.stages), Schema.Int);
const page = { total: Schema.Int, nextCursor: Schema.NullOr(Schema.String) };
export const jobsFacets = Schema.Struct({
  places: Schema.Array(Schema.String),
  roles: Schema.Array(Schema.String),
  skills: Schema.Array(Schema.String),
});
export type JobsFacets = typeof jobsFacets.Type;

export const jobsPage = Schema.Struct({
  ...page,
  jobs: Schema.Array(jobSummary),
  stageCounts: counts,
  alertCount: Schema.Int,
});
export type JobsPage = typeof jobsPage.Type;

const contacts = Schema.Array(recordSchema(Applications.contactRecord));
export const jobDetail = Schema.Struct({
  job: recordSchema(Jobs.jobRecord),
  fit: Schema.NullOr(recordSchema(Jobs.fitRecord)),
  resume: Schema.NullOr(recordSchema(Resume.resumeRecord)),
  interviewPrep: Schema.NullOr(recordSchema(InterviewPrep.interviewPrepRecord)),
  contacts,
  companyContacts: contacts,
  companyApplyGuide: Schema.NullOr(recordSchema(ApplyGuide.companyApplyGuideRecord)),
  applyGuide: Schema.Struct({
    companyKey: Schema.String,
    channel: Schema.Literals(ApplyGuide.applyChannels),
    email: Schema.String,
    subjectHint: Schema.String,
    externalUrl: Schema.String,
    artifacts: Schema.Array(Schema.Literals(ApplyGuide.applyArtifacts)),
    snippet: Schema.String,
    sourceUrl: Schema.String,
    source: Schema.Literals(['careers-page', 'posting', 'none']),
    overridesAts: Schema.Boolean,
    lastCheckedAt: Schema.String,
    lastProblem: Schema.String,
    mailtoHref: Schema.optionalKey(Schema.String),
  }),
});

export const applicationFilters = [
  'active',
  'applied',
  'interviewing',
  'offer',
  'archived',
  'all',
] as const;
export type ApplicationFilter = (typeof applicationFilters)[number];

export const applicationsPage = Schema.Struct({
  ...page,
  applications: Schema.Array(
    Schema.Struct({ ...jobSummary.fields, notes: Schema.String, contacts }),
  ),
  counts: Schema.Record(Schema.Literals(applicationFilters), Schema.Int),
});
export type ApplicationsPage = typeof applicationsPage.Type;

const company = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  domain: Schema.String,
  careers: Schema.String,
  board: Schema.NullOr(Schema.Struct({ provider: Schema.String, url: Schema.String })),
  watched: Schema.Boolean,
  watch: Schema.NullOr(recordSchema(Jobs.watchedCompanyRecord)),
  metadata: Schema.NullOr(
    Schema.Struct({
      domain: Schema.String,
      sizeBand: Schema.Literals(Metadata.sizeBands),
      employees: Schema.NullOr(Schema.Int),
      headquarters: Schema.String,
      sector: Schema.String,
      source: Schema.String,
      year: Schema.NullOr(Schema.Int),
    }),
  ),
  summary: Schema.NullOr(recordSchema(BoardSummaries.boardSummaryRecord)),
  jobCount: Schema.Int,
  fitCount: Schema.Int,
  bestFit: Schema.NullOr(Schema.Struct({ id: Schema.String, ...fit.fields })),
});
export type CompanySummary = typeof company.Type;

export const companiesPage = Schema.Struct({ ...page, companies: Schema.Array(company) });
export const companyDetail = Schema.Struct({
  company,
  companyApplyGuide: Schema.NullOr(recordSchema(ApplyGuide.companyApplyGuideRecord)),
  jobs: Schema.Array(jobSummary),
  ...page,
  contacts,
});

export const generalResume = Schema.Struct({
  resume: Schema.NullOr(recordSchema(Resume.resumeRecord)),
  bank: Schema.Struct({
    roles: Schema.Int,
    projects: Schema.Int,
    facts: Schema.Int,
    technologies: Schema.Int,
    education: Schema.Int,
    certifications: Schema.Int,
  }),
});

export const jobSorts = [
  'newest',
  'oldest',
  'updated',
  'score',
  'fit',
  'title',
  'company',
  'followUp',
] as const;
export const companySorts = ['name', 'openings', 'jobs', 'fit', 'recent', 'size'] as const;

export type PageQuery = {
  readonly limit?: number | undefined;
  readonly cursor?: string | undefined;
};

/** Workplace filter of the jobs page: a board workplace, or `remote-us`, a remote job whose place evidences the US. */
export const workplaceFilters = ['Remote', 'Hybrid', 'On-site', 'remote-us'] as const;
type WorkplaceFilter = (typeof workplaceFilters)[number];

/** Recency filter of the jobs page: matches `posted_at`, falling back to `found_at`. */
export const postedFilters = ['24h', '3d', '7d'] as const;
export type PostedFilter = (typeof postedFilters)[number];

export type JobsQuery = PageQuery & {
  readonly q?: string | undefined;
  readonly stage?: Applications.Stage | undefined;
  readonly excludeClosed?: boolean | undefined;
  readonly recommendation?: Jobs.Recommendation | undefined;
  readonly companyId?: string | undefined;
  readonly hasAlerts?: boolean | undefined;
  readonly sort?: (typeof jobSorts)[number] | undefined;
  /** City or metro to find, such as "Austin" or "New York, NY". */
  readonly place?: string | undefined;
  readonly workplace?: WorkplaceFilter | undefined;
  readonly posted?: PostedFilter | undefined;
  /** Title or department text, such as "Backend" or "Platform". */
  readonly role?: string | undefined;
  /** A skill a posting asks for, or a technology a fit rating matched. */
  readonly skill?: string | undefined;
  /** Yearly USD salary bounds on the top of the pay range; unparseable pay is excluded. */
  readonly payMin?: number | undefined;
  readonly payMax?: number | undefined;
  /** Fit score bounds, 1–10; unrated jobs are excluded. */
  readonly scoreMin?: number | undefined;
  readonly scoreMax?: number | undefined;
};

export type ApplicationsQuery = PageQuery & {
  readonly status?: ApplicationFilter | undefined;
  readonly sort?: JobsQuery['sort'] | undefined;
};

export type CompaniesQuery = PageQuery & {
  readonly q?: string | undefined;
  readonly watched?: boolean | undefined;
  readonly sector?: string | undefined;
  readonly size?: Metadata.CompanySizeBand | undefined;
  readonly hasOpenings?: boolean | undefined;
  readonly sort?: (typeof companySorts)[number] | undefined;
  readonly dir?: 'asc' | 'desc' | undefined;
};
