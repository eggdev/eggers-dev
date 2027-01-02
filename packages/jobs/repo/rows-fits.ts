import * as Checks from '@repo/jobs/contract/fit-checks';
import type {
  FitDepth,
  FitGrade,
  FitPoint,
  FitSkill,
  GapType,
  LevelVerdict,
} from '@repo/jobs/contract/fit-checks';
import type { FitStop } from '@repo/jobs/contract/hard-stops';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as LinkedIn from '@repo/jobs/contract/linkedin';
import type { LinkedInEntry } from '@repo/jobs/contract/linkedin';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLine, ResumeLineEdit, ResumeSnapshot } from '@repo/jobs/contract/resume';
import type { FitStrength, FitTechnology } from '@repo/jobs/repo/rows-jobs';
import type * as Query from '@repo/jobs/types/studio-query';
import * as Fields from '@repo/sync/contract/fields';
import * as SyncDb from '@repo/sync/service/database';

export type FitRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly state: string;
  readonly problem: string;
  readonly score: number;
  readonly recommendation: string;
  readonly summary: string;
  readonly strengths: ReadonlyArray<FitStrength>;
  readonly gaps: ReadonlyArray<string>;
  readonly technologies: ReadonlyArray<FitTechnology>;
  readonly stops: ReadonlyArray<FitStop>;
  readonly grade: FitGrade | '';
  readonly qualifications: ReadonlyArray<FitPoint>;
  readonly skills: ReadonlyArray<FitSkill>;
  readonly level: LevelVerdict | '';
  readonly gapTypes: ReadonlyArray<GapType>;
  readonly roleProblem: string;
  readonly hiringContext: string;
  readonly depth: FitDepth;
  readonly confidence: number;
  readonly bankVersion: string;
  readonly requestedAt: Date;
  readonly deepRequestedAt: Date | null;
  readonly ratedAt: Date | null;
};

type RawFitRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly state: string;
  readonly problem: string;
  readonly score: number;
  readonly recommendation: string;
  readonly summary: string;
  readonly strengths: string;
  readonly gaps: string;
  readonly technologies: string;
  readonly stops: string;
  readonly grade: FitGrade | '';
  readonly qualifications: string;
  readonly skills: string;
  readonly level: LevelVerdict | '';
  readonly gap_types: string;
  readonly role_problem: string;
  readonly hiring_context: string;
  readonly depth: FitDepth;
  readonly confidence: number;
  readonly bank_version: string;
  readonly requested_at: number;
  readonly deep_requested_at: number | null;
  readonly rated_at: number | null;
};

export function decodeFitRow(row: RawFitRow): FitRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    state: row.state,
    problem: row.problem,
    score: row.score,
    recommendation: row.recommendation,
    summary: row.summary,
    strengths: SyncDb.fromJson(row.strengths, Jobs.fitRecord.fields.strengths),
    gaps: SyncDb.fromJson(row.gaps, Fields.list('string')),
    technologies: SyncDb.fromJson(row.technologies, Jobs.fitRecord.fields.technologies.of),
    stops: SyncDb.fromJson(row.stops, Checks.fitCheckFields.stops.of),
    grade: row.grade,
    qualifications: SyncDb.fromJson(
      row.qualifications,
      Fields.list(
        Fields.shape({
          ...Checks.fitCheckFields.qualifications.of.of.fields,
          kind: Fields.oneOf(...Checks.pointKinds),
        }),
      ),
    ),
    skills: SyncDb.fromJson(row.skills, Checks.fitCheckFields.skills.of),
    level: row.level,
    gapTypes: SyncDb.fromJson(row.gap_types, Checks.fitCheckFields.gapTypes.of),
    roleProblem: row.role_problem,
    hiringContext: row.hiring_context,
    depth: row.depth,
    confidence: row.confidence,
    bankVersion: row.bank_version,
    requestedAt: SyncDb.fromMs(row.requested_at),
    deepRequestedAt: SyncDb.fromNullableMs(row.deep_requested_at),
    ratedAt: SyncDb.fromNullableMs(row.rated_at),
  };
}

export function encodeFitRow(row: FitRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    state: row.state,
    problem: row.problem,
    score: row.score,
    recommendation: row.recommendation,
    summary: row.summary,
    strengths: SyncDb.toJson(row.strengths),
    gaps: SyncDb.toJson(row.gaps),
    technologies: SyncDb.toJson(row.technologies),
    stops: SyncDb.toJson(row.stops),
    grade: row.grade,
    qualifications: SyncDb.toJson(row.qualifications),
    skills: SyncDb.toJson(row.skills),
    level: row.level,
    gap_types: SyncDb.toJson(row.gapTypes),
    role_problem: row.roleProblem,
    hiring_context: row.hiringContext,
    depth: row.depth,
    confidence: row.confidence,
    bank_version: row.bankVersion,
    requested_at: SyncDb.toMs(row.requestedAt),
    deep_requested_at: SyncDb.toNullableMs(row.deepRequestedAt),
    rated_at: SyncDb.toNullableMs(row.ratedAt),
  };
}

export type FitStatusRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly connected: boolean;
  readonly checkedAt: Date;
};

type RawFitStatusRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly connected: number;
  readonly checked_at: number;
};

export function decodeFitStatusRow(row: RawFitStatusRow): FitStatusRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    connected: SyncDb.fromIntBool(row.connected),
    checkedAt: SyncDb.fromMs(row.checked_at),
  };
}

export function encodeFitStatusRow(row: FitStatusRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    connected: SyncDb.toIntBool(row.connected),
    checked_at: SyncDb.toMs(row.checkedAt),
  };
}

export type ResumeRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly state: 'writing' | 'ready' | 'failed';
  readonly problem: FitProblem;
  readonly lines: ReadonlyArray<ResumeLine>;
  readonly lineEdit?: ResumeLineEdit | null;
  readonly bankVersion: string;
  readonly snapshots: ReadonlyArray<ResumeSnapshot>;
  readonly updatedAt: Date;
};

type RawResumeRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly state: 'writing' | 'ready' | 'failed';
  readonly problem: FitProblem;
  readonly lines: string;
  readonly line_edit: string | null;
  readonly bank_version: string;
  readonly snapshots: string;
  readonly updated_at: number;
};

export function decodeResumeRow(row: RawResumeRow): ResumeRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    state: row.state,
    problem: row.problem,
    lines: SyncDb.fromJson(row.lines, Resume.resumeRecord.fields.lines),
    ...(row.line_edit === null
      ? {}
      : { lineEdit: SyncDb.fromJson(row.line_edit, Resume.resumeRecord.fields.lineEdit.of) }),
    bankVersion: row.bank_version,
    snapshots: SyncDb.fromJson(row.snapshots, Resume.resumeRecord.fields.snapshots.of),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodeResumeRow(row: ResumeRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    state: row.state,
    problem: row.problem,
    lines: SyncDb.toJson(row.lines),
    line_edit: row.lineEdit ? SyncDb.toJson(row.lineEdit) : null,
    bank_version: row.bankVersion,
    snapshots: SyncDb.toJson(row.snapshots),
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}

export type LinkedInRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly state: 'writing' | 'ready' | 'failed';
  readonly problem: FitProblem;
  readonly headline: string;
  readonly about: string;
  readonly entries: ReadonlyArray<LinkedInEntry>;
  readonly bankVersion: string;
  readonly updatedAt: Date;
};

type RawLinkedInRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly state: 'writing' | 'ready' | 'failed';
  readonly problem: FitProblem;
  readonly headline: string;
  readonly about: string;
  readonly entries: string;
  readonly bank_version: string;
  readonly updated_at: number;
};

export function decodeLinkedInRow(row: RawLinkedInRow): LinkedInRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    state: row.state,
    problem: row.problem,
    headline: row.headline,
    about: row.about,
    entries: SyncDb.fromJson(row.entries, LinkedIn.linkedinRecord.fields.entries),
    bankVersion: row.bank_version,
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodeLinkedInRow(row: LinkedInRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    state: row.state,
    problem: row.problem,
    headline: row.headline,
    about: row.about,
    entries: SyncDb.toJson(row.entries),
    bank_version: row.bankVersion,
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}

export type ContactRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly jobId: string;
  readonly name: string;
  readonly kind: string;
  readonly email: string;
  readonly profileUrl: string;
  readonly notes: string;
  readonly lastContactedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type RawContactRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly job_id: string;
  readonly name: string;
  readonly kind: string;
  readonly email: string;
  readonly profile_url: string;
  readonly notes: string;
  readonly last_contacted_at: number | null;
  readonly created_at: number;
  readonly updated_at: number;
};

export function decodeContactRow(row: RawContactRow): ContactRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    jobId: row.job_id,
    name: row.name,
    kind: row.kind,
    email: row.email,
    profileUrl: row.profile_url,
    notes: row.notes,
    lastContactedAt: SyncDb.fromNullableMs(row.last_contacted_at),
    createdAt: SyncDb.fromMs(row.created_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

const stopLengthSql = 'coalesce(json_array_length(f.stops), 0)';

const validQualsSql = "json_valid(f.qualifications) AND json_type(f.qualifications) = 'array'";

const qualificationCountSql = `CASE WHEN ${validQualsSql} AND f.qualifications != '[]' THEN (SELECT count(*) FROM json_each(f.qualifications) WHERE json_extract(value, '$.kind') IN ('required', 'preferred')) ELSE 0 END`;

const missingRequiredCountSql = `CASE WHEN ${validQualsSql} AND f.qualifications != '[]' THEN (SELECT count(*) FROM json_each(f.qualifications) WHERE json_extract(value, '$.kind') = 'required' AND json_extract(value, '$.status') = 'missing') ELSE 0 END`;

export const fitSummarySelectSql = `f.state AS fit_state, f.score, f.grade, f.recommendation, f.depth, f.confidence, ${stopLengthSql} AS stop_count, ${qualificationCountSql} AS qualification_count, ${missingRequiredCountSql} AS missing_required_count, f.rated_at`;

export type FitColumns = {
  readonly fit_state: string | null;
  readonly score: number | null;
  readonly grade: string | null;
  readonly recommendation: string | null;
  readonly depth: string | null;
  readonly confidence: number | null;
  readonly stop_count: number | null;
  readonly qualification_count: number | null;
  readonly missing_required_count: number | null;
  readonly rated_at: number | null;
};

export function fitSummaryOf(row: FitColumns): Query.JobSummary['fit'] {
  if (row.fit_state === null) {
    return null;
  }
  return {
    state: Jobs.fitStates.find((state) => state === row.fit_state) ?? 'rating',
    score: row.score ?? 0,
    grade: Checks.fitGrades.find((grade) => grade === row.grade) ?? '',
    recommendation: Jobs.recommendations.find((item) => item === row.recommendation) ?? '',
    depth: Checks.fitDepths.find((depth) => depth === row.depth) ?? 'deep',
    confidence: row.confidence ?? 0,
    stopCount: row.stop_count ?? 0,
    qualificationCount: row.qualification_count ?? 0,
    missingRequiredCount: row.missing_required_count ?? 0,
    ratedAt: SyncDb.fromNullableMs(row.rated_at)?.toISOString() ?? '',
  };
}

export function encodeContactRow(row: ContactRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    job_id: row.jobId,
    name: row.name,
    kind: row.kind,
    email: row.email,
    profile_url: row.profileUrl,
    notes: row.notes,
    last_contacted_at: SyncDb.toNullableMs(row.lastContactedAt),
    created_at: SyncDb.toMs(row.createdAt),
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}
