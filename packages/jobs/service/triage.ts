import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Technologies from '@repo/bank/contract/technologies';
import * as TechnologyRollup from '@repo/bank/contract/technology-rollup';
import * as CareerDirection from '@repo/jobs/contract/career-direction';
import type { GapType, LevelVerdict } from '@repo/jobs/contract/fit-checks';
import * as Jobs from '@repo/jobs/contract/jobs';
import type { Recommendation } from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { FitTechnology, JobRow } from '@repo/jobs/repo/rows-jobs';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as FitTechnologies from '@repo/jobs/service/fit-technologies';
import * as Level from '@repo/jobs/service/level';
import * as TriageScoring from '@repo/jobs/service/triage-scoring';
import type { TriagePreferences } from '@repo/jobs/service/triage-scoring';
import type { DecisionQuestion, DecisionResult } from '@repo/model/service/decision-model';
import type { Profile } from '@repo/profile/contract/profile';
import { Array } from 'effect';

/**
 * Pure career-direction representation and verdict scoring for Laya rapid triage.
 * Candidate and posting states are classified separately (never concatenated)
 * to avoid encoder self-attention bleed across `job_family` distributions.
 */

const triageSchemaVersion = 'triage-v1';

export const jobFamilies = [
  'software_engineering',
  'data_ml_ai',
  'product_design',
  'hardware_embedded_physical',
  'sales_marketing_recruiting',
  'admin_support_operations',
  'other',
] as const;

export type JobFamily = (typeof jobFamilies)[number];

const familySet = new Set<string>(jobFamilies);

const familyLabels: globalThis.Record<JobFamily, string> = {
  software_engineering: 'software engineering',
  data_ml_ai: 'data, ML, or AI engineering',
  product_design: 'product or design',
  hardware_embedded_physical: 'hardware, embedded, or physical engineering',
  sales_marketing_recruiting: 'sales, marketing, or recruiting',
  admin_support_operations: 'administrative, support, or operations',
  other: 'other specialties',
};

const profileFamilyThreshold = 0.2;
const keepAlignmentThreshold = 0.25;
const maxProfileRoles = 8;
const maxTargetTitles = 12;
const maxProfileTechnologies = 20;
const maxDescriptionChars = 700;
export const triageMaxLen = 384;
export const triageChunkSize = 8;

export const triageQuestions: Readonly<globalThis.Record<string, DecisionQuestion>> = {
  job_family: {
    type: 'choice',
    instructions:
      'Classify the primary occupation from title and core coding vs non-coding responsibilities.',
    criteria: {
      software_engineering:
        'Software engineer or programmer writing code: frontend, web, React/TypeScript, backend, full stack, mobile, platform, cloud infrastructure, DevOps, SRE, or security engineering',
      data_ml_ai:
        'Data engineer, data scientist, machine learning engineer, or AI research scientist',
      product_design:
        'Non-coding product manager, UX designer, UI/visual designer, brand designer, or user researcher',
      hardware_embedded_physical:
        'Mechanical engineer, electrical engineer, manufacturing engineer, robotics/firmware/FPGA engineer, or physical hardware test engineer',
      sales_marketing_recruiting:
        'Account executive, sales rep, customer success manager, marketer, recruiter, or talent acquisition specialist',
      admin_support_operations:
        'Office assistant, executive assistant, receptionist, facilities coordinator, customer support rep, IT helpdesk, or clerical office administration',
      other:
        'Finance, accounting, legal, HR general, medical/clinical, or another unrelated occupation',
    },
  },
};

export type CareerProfile = {
  readonly state: Readonly<globalThis.Record<string, string>>;
  readonly version: string;
};

export type TriageVerdict = {
  readonly keep: boolean;
  readonly score: number;
  readonly confidence: number;
  readonly recommendation: Recommendation;
  readonly family: JobFamily;
  readonly alignment: number;
  readonly summary: string;
  readonly technologies: ReadonlyArray<FitTechnology>;
  readonly level: LevelVerdict | '';
  readonly gaps: ReadonlyArray<string>;
  readonly gapTypes: ReadonlyArray<GapType>;
};

const clip = TriageScoring.clipText;

function uniqueNonEmpty(values: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    const key = trimmed.toLowerCase();
    if (trimmed !== '' && !seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function validFamily(value: string): JobFamily | null {
  return familySet.has(value) ? (jobFamilies.find((item) => item === value) ?? null) : null;
}

function careerStateOf(params: {
  readonly targetTitles: ReadonlyArray<string>;
  readonly roleTitles: ReadonlyArray<string>;
  readonly headline: string;
  readonly pitch: string;
  readonly targetProblems: string;
  readonly direction: string;
  readonly pace: string;
  readonly stages: ReadonlyArray<keyof typeof CareerDirection.companyStageLabels>;
  readonly priorities: ReadonlyArray<keyof typeof CareerDirection.careerPriorityLabels>;
  readonly techNames: ReadonlyArray<string>;
}): Readonly<globalThis.Record<string, string>> {
  return {
    ...(params.targetTitles.length > 0 ? { target_titles: params.targetTitles.join(', ') } : {}),
    ...(params.roleTitles.length > 0 ? { roles: params.roleTitles.join(', ') } : {}),
    ...(params.headline ? { headline: params.headline } : {}),
    ...(params.pitch && params.pitch !== params.headline ? { pitch: params.pitch } : {}),
    ...(params.targetProblems ? { target_problems: params.targetProblems } : {}),
    ...(params.direction ? { direction: params.direction } : {}),
    ...(params.pace ? { pace: params.pace } : {}),
    ...(params.stages.length > 0
      ? { stages: params.stages.map((s) => CareerDirection.companyStageLabels[s]).join(', ') }
      : {}),
    ...(params.priorities.length > 0
      ? {
          priorities: params.priorities
            .map((p) => CareerDirection.careerPriorityLabels[p])
            .join(', '),
        }
      : {}),
    ...(params.techNames.length > 0 ? { technologies: params.techNames.join(', ') } : {}),
  };
}

/**
 * Extracts the owner's concise structured career profile for Laya triage.
 * Returns `null` when neither preferences nor bank/profile express any direction,
 * so the gate fails open cleanly without rejecting candidates.
 */
export function careerProfileOf(
  bank: BankRecords,
  preferences: PreferenceLists,
  profile: Pick<Profile, 'headline' | 'pitch'> | null | undefined,
): CareerProfile | null {
  const careerRoles = bank.roles.filter((role) => !RoleKind.isSideRole(role));
  const roleSource = careerRoles.length > 0 ? careerRoles : bank.roles;
  const headline = clip(profile?.headline ?? '', 160);
  const pitch = clip(profile?.pitch ?? '', 300);
  const state = careerStateOf({
    targetTitles: uniqueNonEmpty(preferences.titleWords).slice(0, maxTargetTitles),
    roleTitles: uniqueNonEmpty(roleSource.map((role) => role.title)).slice(0, maxProfileRoles),
    headline,
    pitch,
    targetProblems: clip(preferences.targetProblems, 200),
    direction: clip(preferences.careerDirection, 160),
    pace: clip(preferences.workPace, 160),
    stages: preferences.targetStages,
    priorities: preferences.priorities,
    techNames: TechnologyRollup.technologiesOf(bank.projects, bank.roles, bank.technologies)
      .slice(0, maxProfileTechnologies)
      .map((tech) => tech.name),
  });
  if (Array.isReadonlyArrayEmpty(Object.keys(state))) {
    return null;
  }
  const version = TriageScoring.fnv1aHex(
    JSON.stringify({
      schema: triageSchemaVersion,
      state,
      headline,
      pitch,
      preferences: Preferences.preferenceListsOf(preferences),
    }),
  );
  return { state, version };
}

/** Structured job-only Laya state; intentionally excludes candidate data. */
export function postingStateOf(posting: {
  readonly title: string;
  readonly department?: string;
  readonly posting: string;
}): Readonly<globalThis.Record<string, string>> {
  const title = clip(posting.title, 200) || 'Untitled role';
  const department = clip(posting.department ?? '', 120);
  const description = clip(posting.posting, maxDescriptionChars);
  return {
    title,
    ...(description === '' && department !== '' ? { department } : {}),
    ...(description === '' ? {} : { description }),
  };
}

/** Content hash for `jobs_screened` cache invalidation when a scrubbed posting changes. */
export function postingContentHash(posting: {
  readonly title: string;
  readonly department?: string;
  readonly place?: string;
  readonly posting: string;
}): string {
  return TriageScoring.fnv1aHex(
    JSON.stringify([
      posting.title.trim(),
      (posting.department ?? '').trim(),
      (posting.place ?? '').trim(),
      posting.posting.trim(),
    ]),
  );
}

/** Derives target career families from the owner's profile classification result. */
export function targetFamiliesOf(result: DecisionResult): ReadonlySet<JobFamily> | null {
  const answer = result.answers['job_family'];
  if (!answer || answer.type !== 'choice') {
    return null;
  }
  const families = new Set<JobFamily>();
  for (const family of jobFamilies) {
    if (family === 'other') {
      continue;
    }
    if ((answer.probabilities[family] ?? 0) >= profileFamilyThreshold || answer.choice === family) {
      families.add(family);
    }
  }
  return families.size > 0 ? families : null;
}

function highestFamily(
  probabilities: Readonly<globalThis.Record<string, number>>,
  families: Iterable<JobFamily>,
  fallbackChoice: string,
  minProb: number,
): JobFamily {
  let best: JobFamily | null = null;
  let bestProb = minProb;
  for (const family of families) {
    const prob = probabilities[family] ?? 0;
    if (prob > bestProb) {
      bestProb = prob;
      best = family;
    }
  }
  return best ?? validFamily(fallbackChoice) ?? 'other';
}

function offTargetFamilyOf(
  probabilities: Readonly<globalThis.Record<string, number>>,
  targetFamilies: ReadonlySet<JobFamily>,
  choice: string,
): JobFamily {
  const nonTarget = jobFamilies.filter((item) => !targetFamilies.has(item));
  const parsed = validFamily(choice);
  const fallback = parsed && !targetFamilies.has(parsed) ? parsed : 'other';
  return highestFamily(probabilities, nonTarget, fallback, 0);
}

/** Evaluates one scrubbed posting's Laya result against target families, career direction, and the bank. */
export function evaluateTriage(
  result: DecisionResult,
  targetFamilies: ReadonlySet<JobFamily>,
  scrubbedPosting: Pick<JobRow, 'title' | 'posting'>,
  bank: BankRecords,
  at: Date,
  preferences?: TriagePreferences,
): TriageVerdict {
  const answer = result.answers['job_family'];
  const technologies = FitTechnologies.technologyMatchOf(
    Technologies.findTechnologies(FitTechnologies.postingTextsOf(scrubbedPosting)),
    bank,
  );
  const studio = Level.studioGapsOf(scrubbedPosting, bank.roles, at);
  const direction = TriageScoring.directionAdjustmentsOf(scrubbedPosting, preferences);
  const gaps = [...studio.gaps.map((gap) => gap.text), ...direction.gaps].map((gap) =>
    clip(gap, Jobs.jobsLimits.fitLine),
  );
  const gapTypes = [...studio.gaps.map((gap) => gap.type), ...direction.gapTypes];
  const totalMass =
    answer?.type === 'choice'
      ? jobFamilies.reduce((sum, family) => sum + Math.max(0, answer.probabilities[family] ?? 0), 0)
      : 0;
  if (!answer || answer.type !== 'choice' || totalMass <= 0) {
    return {
      keep: true,
      score: 5,
      confidence: 50,
      recommendation: 'Maybe',
      family: 'other',
      alignment: 0.5,
      summary: clip(
        'Quick screen kept this role because classifier output was incomplete; run deep analysis for qualification checks.',
        Jobs.jobsLimits.fitSummary,
      ),
      technologies,
      level: studio.level,
      gaps,
      gapTypes,
    };
  }
  const alignment = TriageScoring.clamp(
    [...targetFamilies].reduce((sum, item) => sum + (answer.probabilities[item] ?? 0), 0),
    0,
    1,
  );
  const confidence = TriageScoring.clampInt(
    TriageScoring.clamp(answer.answerConfidence, 0, 1) * 100,
    0,
    100,
  );
  const keep = alignment >= keepAlignmentThreshold;
  const family = keep
    ? highestFamily(answer.probabilities, targetFamilies, answer.choice, -1)
    : offTargetFamilyOf(answer.probabilities, targetFamilies, answer.choice);
  const score = TriageScoring.clampInt(
    TriageScoring.scoreOf(alignment, technologies, studio.level, direction.delta),
    1,
    9,
  );
  return {
    keep,
    score,
    confidence,
    recommendation: TriageScoring.recommendationOf(
      score,
      alignment,
      studio.level,
      direction.conflict,
    ),
    family,
    alignment,
    summary: TriageScoring.triageSummaryOf(
      keep,
      confidence,
      alignment,
      familyLabels[family],
      answer.probabilities[family] ?? 0,
      technologies,
      direction.note,
    ),
    technologies,
    level: studio.level,
    gaps,
    gapTypes,
  };
}

/** Converts a `TriageVerdict` into an immediate `depth: 'quick'` `FitRow`. */
export function quickFitRowOf(
  organizationId: string,
  jobId: string,
  verdict: TriageVerdict,
  bankVersion: string,
  at: Date,
): FitRow {
  return {
    id: jobId,
    organizationId,
    state: 'rated',
    problem: '',
    score: verdict.score,
    recommendation: verdict.recommendation,
    summary: verdict.summary,
    strengths: [],
    gaps: verdict.gaps,
    technologies: verdict.technologies,
    stops: [],
    grade: '',
    qualifications: [],
    skills: [],
    level: verdict.level,
    gapTypes: verdict.gapTypes,
    roleProblem: '',
    hiringContext: '',
    depth: 'quick',
    confidence: verdict.confidence,
    bankVersion,
    requestedAt: at,
    deepRequestedAt: null,
    ratedAt: at,
  };
}
