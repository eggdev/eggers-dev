import * as HardStops from '@repo/jobs/contract/hard-stops';
import type { FitStop } from '@repo/jobs/contract/hard-stops';
import * as Fields from '@repo/sync/contract/fields';

/**
 * The checks of a fit rating past its score, modeled on how recruiters and
 * applicant tracking systems screen:
 *
 * - `stops`: the hard stops the job fails. Any stop makes the rating Skip,
 *   and no model reads the job.
 * - `qualifications`: each required and preferred qualification of the
 *   posting, found, unclear or missing in the bank, with the facts behind it.
 *   `grade` grades them as Workday HiredScore does: A has every required one
 *   and most preferred ones, B every required one, C most required ones and D
 *   fewer (ats-systems: `workday/hs-reference-candidate-grades`).
 * - `duties`: each responsibility of the posting (its "What you'll do"
 *   lines), found, unclear or missing in the bank like a qualification. They
 *   came after the qualifications, in their own field, so an installed build
 *   that knows only required and preferred ones still reads the rating. They
 *   change neither the grade nor the score cap.
 * - `skills`: each skill and technology the posting names, found (1),
 *   unclear (0.5) or missing (0), as Lever's Talent Fit counts the skills
 *   with evidence (ats-systems: `lever/talent-fit-in-lever`).
 * - `level`: whether the posting's level matches the bank's, or the owner is
 *   under or over it (big-org-recruiter: `amazon/transcript-bar-raiser-florian`,
 *   "use level appropriate examples").
 * - `gapTypes`: the type of each gap, by its place in `gaps`, as Microsoft's
 *   recruiters see Missing Titles, Missing Skills and Mismatched Experience
 *   (big-org-recruiter: `microsoft/transparency`).
 *
 * `contract/jobs.ts` adds these fields to the fit record. They came after the
 * first release, so a client reads a missing one as none.
 */

/** How well the bank shows one qualification or skill. */
export const evidenceStatuses = ['found', 'unclear', 'missing'] as const;
export type EvidenceStatus = (typeof evidenceStatuses)[number];

export const qualificationKinds = ['required', 'preferred'] as const;
export type QualificationKind = (typeof qualificationKinds)[number];

/** The kinds of a point of the posting: its qualifications and its duties. */
export const pointKinds = [...qualificationKinds, 'duty'] as const;
export type PointKind = (typeof pointKinds)[number];

export const fitGrades = ['A', 'B', 'C', 'D'] as const;
export type FitGrade = (typeof fitGrades)[number];

export const levelVerdicts = ['match', 'under', 'over'] as const;
export type LevelVerdict = (typeof levelVerdicts)[number];

export const gapTypes = ['title', 'skill', 'experience', 'other'] as const;
export type GapType = (typeof gapTypes)[number];

/** Whether a fit record came from rapid Laya career triage or deep bank analysis. */
export const fitDepths = ['quick', 'deep'] as const;
export type FitDepth = (typeof fitDepths)[number];

/** The longest values of the checks. */
export const fitCheckLimits = {
  qualifications: 18,
  duties: 12,
  skills: 24,
  skillName: 80,
  roleProblem: 300,
  hiringContext: 500,
} as const;

export type FitQualification = {
  readonly kind: QualificationKind;
  readonly text: string;
  readonly status: EvidenceStatus;
  readonly factIds: ReadonlyArray<string>;
};

/** One duty of the posting: a line of what the job does, with the facts that show it. */
export type FitDuty = {
  readonly text: string;
  readonly status: EvidenceStatus;
  readonly factIds: ReadonlyArray<string>;
};

/** One point of the posting: a qualification or a duty. */
export type FitPoint = {
  readonly kind: PointKind;
  readonly text: string;
  readonly status: EvidenceStatus;
  readonly factIds: ReadonlyArray<string>;
};

/** One skill of the posting. `projectIds` are the latest projects of a confirmed technology. */
export type FitSkill = {
  readonly name: string;
  readonly status: EvidenceStatus;
  readonly factIds: ReadonlyArray<string>;
  readonly projectIds: ReadonlyArray<string>;
};

/** The checks as the server keeps them. */
export type FitChecks = {
  readonly stops: ReadonlyArray<FitStop>;
  readonly grade: FitGrade | '';
  readonly qualifications: ReadonlyArray<FitQualification>;
  readonly duties: ReadonlyArray<FitDuty>;
  readonly skills: ReadonlyArray<FitSkill>;
  readonly level: LevelVerdict | '';
  readonly gapTypes: ReadonlyArray<GapType>;
  readonly roleProblem: string;
  readonly hiringContext: string;
};

/** A rating with no checks: one from before them, or one still running. */
export const noChecks: FitChecks = {
  stops: [],
  grade: '',
  qualifications: [],
  duties: [],
  skills: [],
  level: '',
  gapTypes: [],
  roleProblem: '',
  hiringContext: '',
};

const status = Fields.oneOf(...evidenceStatuses);

export const fitCheckFields = {
  stops: Fields.optional(
    Fields.list(Fields.shape({ kind: Fields.oneOf(...HardStops.stopKinds), text: 'string' })),
  ),
  grade: Fields.optional(Fields.oneOf('', ...fitGrades)),
  qualifications: Fields.optional(
    Fields.list(
      Fields.shape({
        kind: Fields.oneOf(...qualificationKinds),
        text: 'string',
        status,
        factIds: Fields.list('string'),
      }),
    ),
  ),
  duties: Fields.optional(
    Fields.list(Fields.shape({ text: 'string', status, factIds: Fields.list('string') })),
  ),
  skills: Fields.optional(
    Fields.list(
      Fields.shape({
        name: Fields.text({ max: fitCheckLimits.skillName }),
        status,
        factIds: Fields.list('string'),
        projectIds: Fields.list('string'),
      }),
    ),
  ),
  level: Fields.optional(Fields.oneOf('', ...levelVerdicts)),
  gapTypes: Fields.optional(Fields.list(Fields.oneOf(...gapTypes))),
  depth: Fields.optional(Fields.oneOf(...fitDepths)),
  confidence: Fields.optional('integer'),
  roleProblem: Fields.optional(Fields.text({ max: fitCheckLimits.roleProblem })),
  hiringContext: Fields.optional(Fields.text({ max: fitCheckLimits.hiringContext })),
} as const;

/**
 * The grade of the qualifications, as HiredScore grades: A has every
 * required one found and more than half the preferred ones (or none
 * preferred), B every required one, C more than half the required ones, D
 * fewer. Only "found" counts as met. '' when the posting named none.
 */
export function gradeOf(qualifications: ReadonlyArray<FitQualification>): FitGrade | '' {
  if (qualifications.length === 0) {
    return '';
  }
  const required = qualifications.filter((item) => item.kind === 'required');
  const preferred = qualifications.filter((item) => item.kind === 'preferred');
  const met = (items: ReadonlyArray<FitQualification>) =>
    items.filter((item) => item.status === 'found').length;
  if (met(required) === required.length) {
    return preferred.length === 0 || met(preferred) > preferred.length / 2 ? 'A' : 'B';
  }
  return met(required) > required.length / 2 ? 'C' : 'D';
}

/**
 * Every point of a rating: the required and preferred qualifications, then
 * the duties. A rating from before the duties, or before the checks, has
 * fewer or none.
 */
export function pointsOf(fit: {
  readonly qualifications?: ReadonlyArray<FitQualification> | null;
  readonly duties?: ReadonlyArray<FitDuty> | null;
}): ReadonlyArray<FitPoint> {
  return [
    ...(fit.qualifications ?? []),
    ...(fit.duties ?? []).map((duty): FitPoint => ({ ...duty, kind: 'duty' })),
  ];
}

/**
 * The facts of a point, strongest first: a fact that holds a number, such as
 * a measured outcome, before one that does not (big-org-recruiter:
 * `google/how-we-hire`, "accomplished X as measured by Y"). Otherwise the
 * rating's order stands. Only facts that `textOf` holds stay.
 */
export function strongestFirst(
  factIds: ReadonlyArray<string>,
  textOf: (id: string) => string | undefined,
): ReadonlyArray<string> {
  const held = factIds.filter((id) => (textOf(id) ?? '').trim() !== '');
  const measured = (id: string) => /\p{N}/u.test(textOf(id) ?? '');
  return [...held.filter(measured), ...held.filter((id) => !measured(id))];
}

/** How thoroughly qualifications were checked for a fit rating. */
export const qualificationCheckLevels = ['full', 'preliminary', 'none'] as const;
export type QualificationCheckLevel = (typeof qualificationCheckLevels)[number];

/** Machine-readable summary of what a fit rating actually checked, shared by MCP and Studio UI. */
export type FitCheckedSummary = {
  readonly depth: FitDepth;
  readonly confidence: number;
  readonly qualificationChecks: QualificationCheckLevel;
  readonly qualificationsChecked: number;
  readonly requiredFound: number;
  readonly requiredUnclear: number;
  readonly requiredMissing: number;
  readonly skillsChecked: number;
  readonly strengthsCited: number;
  readonly levelChecked: boolean;
  readonly capped: boolean;
  readonly basis: ReadonlyArray<string>;
};

function basisOf(params: {
  readonly depth: FitDepth;
  readonly hasStops: boolean;
  readonly qualificationChecks: QualificationCheckLevel;
  readonly qualificationsChecked: number;
  readonly skillsChecked: number;
  readonly strengthsCited: number;
  readonly levelChecked: boolean;
}): ReadonlyArray<string> {
  if (params.hasStops) {
    return ['hard-stops'];
  }
  if (params.depth === 'quick') {
    return [
      'job-family',
      ...(params.skillsChecked > 0 ? ['technology-evidence'] : []),
      ...(params.qualificationsChecked > 0 ? ['preliminary-qualifications'] : []),
      ...(params.levelChecked ? ['level'] : []),
    ];
  }
  return [
    ...(params.qualificationChecks === 'full' ? ['full-qualifications'] : []),
    ...(params.strengthsCited > 0 ? ['cited-strengths'] : []),
    ...(params.skillsChecked > 0 ? ['skills'] : []),
    ...(params.levelChecked ? ['level'] : []),
  ];
}

/** Summarizes depth, confidence, and which checks actually ran on a stored fit record. */
export function checkedSummaryOf(fit: {
  readonly depth?: FitDepth | null;
  readonly confidence?: number | null;
  readonly stops?: ReadonlyArray<FitStop> | null;
  readonly grade?: FitGrade | '' | null;
  readonly qualifications?: ReadonlyArray<FitPoint> | null;
  readonly skills?: ReadonlyArray<FitSkill> | null;
  readonly strengths?: ReadonlyArray<unknown> | null;
  readonly level?: LevelVerdict | '' | null;
  readonly recommendation?: string | null;
}): FitCheckedSummary {
  const depth: FitDepth = fit.depth === 'quick' ? 'quick' : 'deep';
  const confidence = typeof fit.confidence === 'number' ? fit.confidence : 0;
  const hasStops = (fit.stops ?? []).length > 0;
  const qualifications = (fit.qualifications ?? []).filter((item) => item.kind !== 'duty');
  const required = qualifications.filter((item) => item.kind === 'required');
  const requiredFound = required.filter((item) => item.status === 'found').length;
  const requiredUnclear = required.filter((item) => item.status === 'unclear').length;
  const requiredMissing = required.filter((item) => item.status === 'missing').length;
  const skillsChecked = (fit.skills ?? []).length;
  const strengthsCited = (fit.strengths ?? []).length;
  const levelChecked = Boolean(fit.level);

  let qualificationChecks: QualificationCheckLevel = 'none';
  if (qualifications.length > 0) {
    qualificationChecks = depth === 'deep' ? 'full' : 'preliminary';
  } else if (depth === 'deep' && Boolean(fit.grade)) {
    qualificationChecks = 'full';
  }

  return {
    depth,
    confidence,
    qualificationChecks,
    qualificationsChecked: qualifications.length,
    requiredFound,
    requiredUnclear,
    requiredMissing,
    skillsChecked,
    strengthsCited,
    levelChecked,
    capped:
      !hasStops && (requiredMissing > 0 || (depth === 'quick' && fit.recommendation !== 'Apply')),
    basis: basisOf({
      depth,
      hasStops,
      qualificationChecks,
      qualificationsChecked: qualifications.length,
      skillsChecked,
      strengthsCited,
      levelChecked,
    }),
  };
}
