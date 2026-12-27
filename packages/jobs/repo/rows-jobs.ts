import * as Applications from '@repo/jobs/contract/applications';
import type { Stage, Workplace } from '@repo/jobs/contract/applications';
import * as Direction from '@repo/jobs/contract/career-direction';
import type { CareerPriority, CompanyStage } from '@repo/jobs/contract/career-direction';
import type { PayCurrency } from '@repo/jobs/contract/hard-stops';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import * as Fields from '@repo/sync/contract/fields';
import * as SyncDb from '@repo/sync/service/database';

export type StageStep = { readonly stage: Stage; readonly at: string };

export type FitStrength = { readonly text: string; readonly factIds: ReadonlyArray<string> };

export type FitTechnology = {
  readonly key: string;
  readonly name: string;
  readonly count: number;
  readonly projectIds: ReadonlyArray<string>;
};

export type CompanyRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly boardUrl: string;
  readonly lastReadAt: Date | null;
  readonly lastPostingCount: number;
  readonly lastKeptCount: number;
  readonly lastProblem: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type RawCompanyRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly name: string;
  readonly board_url: string;
  readonly last_read_at: number | null;
  readonly last_posting_count: number;
  readonly last_kept_count: number;
  readonly last_problem: string;
  readonly created_at: number;
  readonly updated_at: number;
};

export function decodeCompanyRow(row: RawCompanyRow): CompanyRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    boardUrl: row.board_url,
    lastReadAt: SyncDb.fromNullableMs(row.last_read_at),
    lastPostingCount: row.last_posting_count,
    lastKeptCount: row.last_kept_count,
    lastProblem: row.last_problem,
    createdAt: SyncDb.fromMs(row.created_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodeCompanyRow(row: CompanyRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    name: row.name,
    board_url: row.boardUrl,
    last_read_at: SyncDb.toNullableMs(row.lastReadAt),
    last_posting_count: row.lastPostingCount,
    last_kept_count: row.lastKeptCount,
    last_problem: row.lastProblem,
    created_at: SyncDb.toMs(row.createdAt),
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}

export type PreferencesRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly titleWords: ReadonlyArray<string>;
  readonly excludedWords: ReadonlyArray<string>;
  readonly places: ReadonlyArray<string>;
  readonly remote: boolean;
  readonly leftOut: ReadonlyArray<string>;
  readonly authorizedIn: ReadonlyArray<string>;
  readonly needsSponsorship: boolean;
  readonly payFloor: number;
  readonly payCurrency: PayCurrency;
  readonly workplaces: ReadonlyArray<Workplace>;
  readonly targetProblems: string;
  readonly careerDirection: string;
  readonly workPace: string;
  readonly targetStages: ReadonlyArray<CompanyStage>;
  readonly priorities: ReadonlyArray<CareerPriority>;
  readonly updatedAt: Date;
};

type RawPreferencesRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly title_words: string;
  readonly excluded_words: string;
  readonly places: string;
  readonly remote: number;
  readonly left_out: string;
  readonly authorized_in: string;
  readonly needs_sponsorship: number;
  readonly pay_floor: number;
  readonly pay_currency: PayCurrency;
  readonly workplaces: string;
  readonly target_problems: string;
  readonly career_direction: string;
  readonly work_pace: string;
  readonly target_stages: string;
  readonly priorities: string;
  readonly updated_at: number;
};

export function decodePreferencesRow(row: RawPreferencesRow): PreferencesRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    titleWords: SyncDb.fromJson(row.title_words, Fields.list('string')),
    excludedWords: SyncDb.fromJson(row.excluded_words, Fields.list('string')),
    places: SyncDb.fromJson(row.places, Fields.list('string')),
    remote: SyncDb.fromIntBool(row.remote),
    leftOut: SyncDb.fromJson(row.left_out, Fields.list('string')),
    authorizedIn: SyncDb.fromJson(row.authorized_in, Fields.list('string')),
    needsSponsorship: SyncDb.fromIntBool(row.needs_sponsorship),
    payFloor: row.pay_floor,
    payCurrency: row.pay_currency,
    workplaces: SyncDb.fromJson(
      row.workplaces,
      Fields.list(Fields.oneOf(...Applications.workplaces)),
    ),
    targetProblems: row.target_problems,
    careerDirection: row.career_direction,
    workPace: row.work_pace,
    targetStages: SyncDb.fromJson(
      row.target_stages,
      Fields.list(Fields.oneOf(...Direction.companyStages)),
    ),
    priorities: SyncDb.fromJson(
      row.priorities,
      Fields.list(Fields.oneOf(...Direction.careerPriorities)),
    ),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodePreferencesRow(row: PreferencesRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    title_words: SyncDb.toJson(row.titleWords),
    excluded_words: SyncDb.toJson(row.excludedWords),
    places: SyncDb.toJson(row.places),
    remote: SyncDb.toIntBool(row.remote),
    left_out: SyncDb.toJson(row.leftOut),
    authorized_in: SyncDb.toJson(row.authorizedIn),
    needs_sponsorship: SyncDb.toIntBool(row.needsSponsorship),
    pay_floor: row.payFloor,
    pay_currency: row.payCurrency,
    workplaces: SyncDb.toJson(row.workplaces),
    target_problems: row.targetProblems,
    career_direction: row.careerDirection,
    work_pace: row.workPace,
    target_stages: SyncDb.toJson(row.targetStages),
    priorities: SyncDb.toJson(row.priorities),
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}

export type JobRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly company: string;
  readonly title: string;
  readonly place: string;
  readonly posting: string;
  readonly url: string;
  readonly source: string;
  readonly postingKey: string;
  readonly companyId: string;
  readonly stage: string;
  readonly listed: boolean;
  readonly repostCount: number;
  readonly readState: string;
  readonly readProblem: string;
  readonly foundAt: Date;
  readonly updatedAt: Date;
  readonly postedAt: Date | null;
  readonly closesAt: Date | null;
  readonly workplace: string;
  readonly employment: string;
  readonly department: string;
  readonly pay: string;
  readonly stageHistory: ReadonlyArray<StageStep>;
  readonly appliedAt: Date | null;
  readonly appliedVia: string;
  readonly followUpAt: Date | null;
  readonly notes: string;
  readonly promptAlerts: ReadonlyArray<PromptAlert>;
};

type RawJobRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly company: string;
  readonly title: string;
  readonly place: string;
  readonly posting: string;
  readonly url: string;
  readonly source: string;
  readonly posting_key: string;
  readonly company_id: string;
  readonly stage: string;
  readonly listed: number;
  readonly repost_count: number;
  readonly read_state: string;
  readonly read_problem: string;
  readonly found_at: number;
  readonly updated_at: number;
  readonly posted_at: number | null;
  readonly closes_at: number | null;
  readonly workplace: string;
  readonly employment: string;
  readonly department: string;
  readonly pay: string;
  readonly stage_history: string;
  readonly applied_at: number | null;
  readonly applied_via: string;
  readonly follow_up_at: number | null;
  readonly notes: string;
  readonly prompt_alerts: string;
};

export function decodeJobRow(row: RawJobRow): JobRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    company: row.company,
    title: row.title,
    place: row.place,
    posting: row.posting,
    url: row.url,
    source: row.source,
    postingKey: row.posting_key,
    companyId: row.company_id,
    stage: row.stage,
    listed: SyncDb.fromIntBool(row.listed),
    repostCount: row.repost_count,
    readState: row.read_state,
    readProblem: row.read_problem,
    foundAt: SyncDb.fromMs(row.found_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
    postedAt: SyncDb.fromNullableMs(row.posted_at),
    closesAt: SyncDb.fromNullableMs(row.closes_at),
    workplace: row.workplace,
    employment: row.employment,
    department: row.department,
    pay: row.pay,
    stageHistory: SyncDb.fromJson(row.stage_history, Applications.applicationFields.history.of),
    appliedAt: SyncDb.fromNullableMs(row.applied_at),
    appliedVia: row.applied_via,
    followUpAt: SyncDb.fromNullableMs(row.follow_up_at),
    notes: row.notes,
    promptAlerts: SyncDb.fromJson(row.prompt_alerts, PromptGuard.promptAlertsField.promptAlerts.of),
  };
}

export function encodeJobRow(row: JobRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    company: row.company,
    title: row.title,
    place: row.place,
    posting: row.posting,
    url: row.url,
    source: row.source,
    posting_key: row.postingKey,
    company_id: row.companyId,
    stage: row.stage,
    listed: SyncDb.toIntBool(row.listed),
    repost_count: row.repostCount,
    read_state: row.readState,
    read_problem: row.readProblem,
    found_at: SyncDb.toMs(row.foundAt),
    updated_at: SyncDb.toMs(row.updatedAt),
    posted_at: SyncDb.toNullableMs(row.postedAt),
    closes_at: SyncDb.toNullableMs(row.closesAt),
    workplace: row.workplace,
    employment: row.employment,
    department: row.department,
    pay: row.pay,
    stage_history: SyncDb.toJson(row.stageHistory),
    applied_at: SyncDb.toNullableMs(row.appliedAt),
    applied_via: row.appliedVia,
    follow_up_at: SyncDb.toNullableMs(row.followUpAt),
    notes: row.notes,
    prompt_alerts: SyncDb.toJson(row.promptAlerts),
  };
}

export type PullRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly running: boolean;
  readonly startedAt: Date | null;
  readonly finishedAt: Date | null;
};

type RawPullRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly running: number;
  readonly started_at: number | null;
  readonly finished_at: number | null;
};

export function decodePullRow(row: RawPullRow): PullRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    running: SyncDb.fromIntBool(row.running),
    startedAt: SyncDb.fromNullableMs(row.started_at),
    finishedAt: SyncDb.fromNullableMs(row.finished_at),
  };
}

export function encodePullRow(row: PullRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    running: SyncDb.toIntBool(row.running),
    started_at: SyncDb.toNullableMs(row.startedAt),
    finished_at: SyncDb.toNullableMs(row.finishedAt),
  };
}

export type SourceRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly enabled: boolean;
  readonly available: boolean;
  readonly lastReadAt: Date | null;
  readonly problem: string;
  readonly cursor: string;
  readonly cycleStartedAt: Date | null;
  readonly progress: number;
  readonly total: number;
  readonly day: string;
  readonly dayReads: number;
  readonly updatedAt: Date;
};

type RawSourceRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly enabled: number;
  readonly available: number;
  readonly last_read_at: number | null;
  readonly problem: string;
  readonly cursor: string;
  readonly cycle_started_at: number | null;
  readonly progress: number;
  readonly total: number;
  readonly day: string;
  readonly day_reads: number;
  readonly updated_at: number;
};

export function decodeSourceRow(row: RawSourceRow): SourceRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    enabled: SyncDb.fromIntBool(row.enabled),
    available: SyncDb.fromIntBool(row.available),
    lastReadAt: SyncDb.fromNullableMs(row.last_read_at),
    problem: row.problem,
    cursor: row.cursor,
    cycleStartedAt: SyncDb.fromNullableMs(row.cycle_started_at),
    progress: row.progress,
    total: row.total,
    day: row.day,
    dayReads: row.day_reads,
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export function encodeSourceRow(row: SourceRow) {
  return {
    id: row.id,
    organization_id: row.organizationId,
    enabled: SyncDb.toIntBool(row.enabled),
    available: SyncDb.toIntBool(row.available),
    last_read_at: SyncDb.toNullableMs(row.lastReadAt),
    problem: row.problem,
    cursor: row.cursor,
    cycle_started_at: SyncDb.toNullableMs(row.cycleStartedAt),
    progress: row.progress,
    total: row.total,
    day: row.day,
    day_reads: row.dayReads,
    updated_at: SyncDb.toMs(row.updatedAt),
  };
}
