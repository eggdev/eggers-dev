import * as Applications from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import * as Apply from '@repo/jobs/contract/apply-guide';
import type { ApplyArtifact, ApplyChannel } from '@repo/jobs/contract/apply-guide';
import type { BoardIndexProblem } from '@repo/jobs/contract/board-index';
import * as Prep from '@repo/jobs/contract/interview-prep';
import type {
  InterviewPrepProblem,
  InterviewPrepQuestion,
  InterviewPrepQuestionToAsk,
} from '@repo/jobs/contract/interview-prep';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as Digest from '@repo/jobs/contract/triage-digest';
import type { ClosestRejected } from '@repo/jobs/contract/triage-digest';
import * as Fields from '@repo/sync/contract/fields';
import * as SyncDb from '@repo/sync/service/database';

export type BoardSummaryRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly boardUrl: string;
  readonly totalOpenings: number;
  readonly sweOpenings: number;
  readonly newestPostedAt: Date | null;
  readonly newestSweAt: Date | null;
  readonly workplaces: ReadonlyArray<Workplace>;
  readonly paySummary: string;
  readonly checkedAt: Date;
};

type RawBoardSummaryRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly board_url: string;
  readonly total_openings: number;
  readonly swe_openings: number;
  readonly newest_posted_at: number | null;
  readonly newest_swe_at: number | null;
  readonly workplaces: string;
  readonly pay_summary: string;
  readonly checked_at: number;
};

export function decodeBoardSummaryRow(row: RawBoardSummaryRow): BoardSummaryRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    boardUrl: row.board_url,
    totalOpenings: row.total_openings,
    sweOpenings: row.swe_openings,
    newestPostedAt: SyncDb.fromNullableMs(row.newest_posted_at),
    newestSweAt: SyncDb.fromNullableMs(row.newest_swe_at),
    workplaces: SyncDb.fromJson(
      row.workplaces,
      Fields.list(Fields.oneOf(...Applications.workplaces)),
    ),
    paySummary: row.pay_summary,
    checkedAt: SyncDb.fromMs(row.checked_at),
  };
}

export function encodeBoardSummaryRow(row: BoardSummaryRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    board_url: row.boardUrl,
    total_openings: row.totalOpenings,
    swe_openings: row.sweOpenings,
    newest_posted_at: SyncDb.toNullableMs(row.newestPostedAt),
    newest_swe_at: SyncDb.toNullableMs(row.newestSweAt),
    workplaces: SyncDb.toJson(row.workplaces),
    pay_summary: row.paySummary,
    checked_at: SyncDb.toMs(row.checkedAt),
  };
}

export type InterviewPrepRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly state: 'writing' | 'ready' | 'failed';
  readonly problem: FitProblem;
  readonly roleProblems: ReadonlyArray<InterviewPrepProblem>;
  readonly questions: ReadonlyArray<InterviewPrepQuestion>;
  readonly questionsToAsk: ReadonlyArray<InterviewPrepQuestionToAsk>;
  readonly hiringManagerNote: string;
  readonly hiringManagerFactIds: ReadonlyArray<string>;
  readonly bankVersion: string;
  readonly updatedAt: Date;
};

type RawInterviewPrepRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly state: 'writing' | 'ready' | 'failed';
  readonly problem: FitProblem;
  readonly role_problems: string;
  readonly questions: string;
  readonly questions_to_ask: string;
  readonly hiring_manager_note: string;
  readonly hiring_manager_fact_ids: string;
  readonly bank_version: string;
  readonly updated_at: number;
};

export function decodeInterviewPrepRow(row: RawInterviewPrepRow): InterviewPrepRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    state: row.state,
    problem: row.problem,
    roleProblems: SyncDb.fromJson(row.role_problems, Prep.interviewPrepRecord.fields.roleProblems),
    questions: SyncDb.fromJson(row.questions, Prep.interviewPrepRecord.fields.questions),
    questionsToAsk: SyncDb.fromJson(
      row.questions_to_ask,
      Fields.list(Prep.interviewPrepQuestionToAskField),
    ),
    hiringManagerNote: row.hiring_manager_note,
    hiringManagerFactIds: SyncDb.fromJson(row.hiring_manager_fact_ids, Fields.list('string')),
    bankVersion: row.bank_version,
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodeInterviewPrepRow(row: InterviewPrepRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    state: row.state,
    problem: row.problem,
    role_problems: SyncDb.toJson(row.roleProblems),
    questions: SyncDb.toJson(row.questions),
    questions_to_ask: SyncDb.toJson(row.questionsToAsk),
    hiring_manager_note: row.hiringManagerNote,
    hiring_manager_fact_ids: SyncDb.toJson(row.hiringManagerFactIds),
    bank_version: row.bankVersion,
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}

export type TriageDigestRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly windowHours: number;
  readonly screenedCount: number;
  readonly keptCount: number;
  readonly rejectedCount: number;
  readonly spamCount: number;
  readonly closestRejected: ReadonlyArray<ClosestRejected>;
  readonly updatedAt: Date;
};

type RawTriageDigestRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly window_hours: number;
  readonly screened_count: number;
  readonly kept_count: number;
  readonly rejected_count: number;
  readonly spam_count: number;
  readonly closest_rejected: string;
  readonly updated_at: number;
};

export function decodeTriageDigestRow(row: RawTriageDigestRow): TriageDigestRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    windowHours: row.window_hours,
    screenedCount: row.screened_count,
    keptCount: row.kept_count,
    rejectedCount: row.rejected_count,
    spamCount: row.spam_count,
    closestRejected: SyncDb.fromJson(
      row.closest_rejected,
      Digest.triageDigestRecord.fields.closestRejected,
    ),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodeTriageDigestRow(row: TriageDigestRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    window_hours: row.windowHours,
    screened_count: row.screenedCount,
    kept_count: row.keptCount,
    rejected_count: row.rejectedCount,
    spam_count: row.spamCount,
    closest_rejected: SyncDb.toJson(row.closestRejected),
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}

export type BoardOpeningRow = {
  readonly organizationId: string;
  readonly boardId: string;
  readonly postingId: string;
  readonly boardUrl: string;
  readonly companyName: string;
  readonly title: string;
  readonly department: string;
  readonly place: string;
  readonly workplace: string;
  readonly postedAt: Date | null;
  readonly closesAt: Date | null;
  readonly pay: string;
  readonly url: string;
  readonly isSoftware: boolean;
  readonly checkedAt: Date;
};

type RawBoardOpeningRow = {
  readonly organization_id: string;
  readonly board_id: string;
  readonly posting_id: string;
  readonly board_url: string;
  readonly company_name: string;
  readonly title: string;
  readonly department: string;
  readonly place: string;
  readonly workplace: string;
  readonly posted_at: number | null;
  readonly closes_at: number | null;
  readonly pay: string;
  readonly url: string;
  readonly is_software: number;
  readonly checked_at: number;
};

export function decodeBoardOpeningRow(row: RawBoardOpeningRow): BoardOpeningRow {
  return {
    organizationId: row.organization_id,
    boardId: row.board_id,
    postingId: row.posting_id,
    boardUrl: row.board_url,
    companyName: row.company_name,
    title: row.title,
    department: row.department,
    place: row.place,
    workplace: row.workplace,
    postedAt: SyncDb.fromNullableMs(row.posted_at),
    closesAt: SyncDb.fromNullableMs(row.closes_at),
    pay: row.pay,
    url: row.url,
    isSoftware: SyncDb.fromIntBool(row.is_software),
    checkedAt: SyncDb.fromMs(row.checked_at),
  };
}

export function encodeBoardOpeningRow(row: BoardOpeningRow) {
  return {
    organization_id: row.organizationId,
    board_id: row.boardId,
    posting_id: row.postingId,
    board_url: row.boardUrl,
    company_name: row.companyName,
    title: row.title,
    department: row.department,
    place: row.place,
    workplace: row.workplace,
    posted_at: SyncDb.toNullableMs(row.postedAt),
    closes_at: SyncDb.toNullableMs(row.closesAt),
    pay: row.pay,
    url: row.url,
    is_software: SyncDb.toIntBool(row.isSoftware),
    checked_at: SyncDb.toMs(row.checkedAt),
  };
}

export type BoardIndexRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly enabled: boolean;
  readonly running: boolean;
  readonly cursor: string;
  readonly indexedBoards: number;
  readonly totalBoards: number;
  readonly totalOpenings: number;
  readonly sweOpenings: number;
  readonly lastRunAt: Date | null;
  readonly cycleStartedAt: Date | null;
  readonly cycleFinishedAt: Date | null;
  readonly problem: BoardIndexProblem;
  readonly updatedAt: Date;
};

type RawBoardIndexRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly enabled: number;
  readonly running: number;
  readonly cursor: string;
  readonly indexed_boards: number;
  readonly total_boards: number;
  readonly total_openings: number;
  readonly swe_openings: number;
  readonly last_run_at: number | null;
  readonly cycle_started_at: number | null;
  readonly cycle_finished_at: number | null;
  readonly problem: BoardIndexProblem;
  readonly updated_at: number;
};

export function decodeBoardIndexRow(row: RawBoardIndexRow): BoardIndexRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    enabled: SyncDb.fromIntBool(row.enabled),
    running: SyncDb.fromIntBool(row.running),
    cursor: row.cursor,
    indexedBoards: row.indexed_boards,
    totalBoards: row.total_boards,
    totalOpenings: row.total_openings,
    sweOpenings: row.swe_openings,
    lastRunAt: SyncDb.fromNullableMs(row.last_run_at),
    cycleStartedAt: SyncDb.fromNullableMs(row.cycle_started_at),
    cycleFinishedAt: SyncDb.fromNullableMs(row.cycle_finished_at),
    problem: row.problem,
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodeBoardIndexRow(row: BoardIndexRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    enabled: SyncDb.toIntBool(row.enabled),
    running: SyncDb.toIntBool(row.running),
    cursor: row.cursor,
    indexed_boards: row.indexedBoards,
    total_boards: row.totalBoards,
    total_openings: row.totalOpenings,
    swe_openings: row.sweOpenings,
    last_run_at: SyncDb.toNullableMs(row.lastRunAt),
    cycle_started_at: SyncDb.toNullableMs(row.cycleStartedAt),
    cycle_finished_at: SyncDb.toNullableMs(row.cycleFinishedAt),
    problem: row.problem,
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}

export type DeepAttemptRow = {
  readonly organizationId: string;
  readonly id: string;
  readonly jobId: string;
  readonly requestedAt: Date;
};

export type ScreenedRow = {
  readonly organizationId: string;
  readonly postingKey: string;
  readonly contentHash: string;
  readonly profileVersion: string;
  readonly decision: 'reject' | 'keep';
  readonly score: number;
  readonly confidence: number;
  readonly company: string;
  readonly title: string;
  readonly url: string;
  readonly screenedAt: Date;
};

type RawScreenedRow = {
  readonly organization_id: string;
  readonly posting_key: string;
  readonly content_hash: string;
  readonly profile_version: string;
  readonly decision: 'reject' | 'keep';
  readonly score: number;
  readonly confidence: number;
  readonly company: string;
  readonly title: string;
  readonly url: string;
  readonly screened_at: number;
};

export function decodeScreenedRow(row: RawScreenedRow): ScreenedRow {
  return {
    organizationId: row.organization_id,
    postingKey: row.posting_key,
    contentHash: row.content_hash,
    profileVersion: row.profile_version,
    decision: row.decision,
    score: row.score,
    confidence: row.confidence,
    company: row.company,
    title: row.title,
    url: row.url,
    screenedAt: SyncDb.fromMs(row.screened_at),
  };
}

export function encodeScreenedRow(row: ScreenedRow) {
  return {
    organization_id: row.organizationId,
    posting_key: row.postingKey,
    content_hash: row.contentHash,
    profile_version: row.profileVersion,
    decision: row.decision,
    score: row.score,
    confidence: row.confidence,
    company: row.company,
    title: row.title,
    url: row.url,
    screened_at: SyncDb.toMs(row.screenedAt),
  };
}

export type CompanyApplyGuideRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly company: string;
  readonly careersUrl: string;
  readonly channel: ApplyChannel;
  readonly email: string;
  readonly subjectHint: string;
  readonly externalUrl: string;
  readonly artifacts: ReadonlyArray<ApplyArtifact>;
  readonly snippet: string;
  readonly overridesAts: boolean;
  readonly lastCheckedAt: Date | null;
  readonly lastProblem: string;
  readonly updatedAt: Date;
};

type RawCompanyApplyGuideRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly company: string;
  readonly careers_url: string;
  readonly channel: ApplyChannel;
  readonly email: string;
  readonly subject_hint: string;
  readonly external_url: string;
  readonly artifacts: string;
  readonly snippet: string;
  readonly overrides_ats: number;
  readonly last_checked_at: number | null;
  readonly last_problem: string;
  readonly updated_at: number;
};

export function decodeCompanyApplyGuideRow(row: RawCompanyApplyGuideRow): CompanyApplyGuideRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    company: row.company,
    careersUrl: row.careers_url,
    channel: row.channel,
    email: row.email,
    subjectHint: row.subject_hint,
    externalUrl: row.external_url,
    artifacts: SyncDb.fromJson(row.artifacts, Apply.companyApplyGuideRecord.fields.artifacts),
    snippet: row.snippet,
    overridesAts: SyncDb.fromIntBool(row.overrides_ats),
    lastCheckedAt: SyncDb.fromNullableMs(row.last_checked_at),
    lastProblem: row.last_problem,
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodeCompanyApplyGuideRow(row: CompanyApplyGuideRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    company: row.company,
    careers_url: row.careersUrl,
    channel: row.channel,
    email: row.email,
    subject_hint: row.subjectHint,
    external_url: row.externalUrl,
    artifacts: SyncDb.toJson(row.artifacts),
    snippet: row.snippet,
    overrides_ats: SyncDb.toIntBool(row.overridesAts),
    last_checked_at: SyncDb.toNullableMs(row.lastCheckedAt),
    last_problem: row.lastProblem,
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}
