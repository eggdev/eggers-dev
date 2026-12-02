import { stopKinds } from '@repo/jobs/contract/hard-stops';
import type { FitStop } from '@repo/jobs/contract/hard-stops';
import { list, oneOf, optional, shape, text } from '@repo/sync/contract/fields';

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

/** What each status counts toward the skill evidence. */
export const evidenceWeights: Record<EvidenceStatus, number> = {
  found: 1,
  unclear: 0.5,
  missing: 0,
};

export const qualificationKinds = ['required', 'preferred'] as const;
export type QualificationKind = (typeof qualificationKinds)[number];

export const fitGrades = ['A', 'B', 'C', 'D'] as const;
export type FitGrade = (typeof fitGrades)[number];

export const levelVerdicts = ['match', 'under', 'over'] as const;
export type LevelVerdict = (typeof levelVerdicts)[number];

export const gapTypes = ['title', 'skill', 'experience', 'other'] as const;
export type GapType = (typeof gapTypes)[number];

/** The longest values of the checks. */
export const fitCheckLimits = {
  qualifications: 14,
  skills: 24,
  skillName: 80,
} as const;

export type FitQualification = {
  readonly kind: QualificationKind;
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
  readonly skills: ReadonlyArray<FitSkill>;
  readonly level: LevelVerdict | '';
  readonly gapTypes: ReadonlyArray<GapType>;
};

/** A rating with no checks: one from before them, or one still running. */
export const noChecks: FitChecks = {
  stops: [],
  grade: '',
  qualifications: [],
  skills: [],
  level: '',
  gapTypes: [],
};

const status = oneOf(...evidenceStatuses);

export const fitCheckFields = {
  stops: optional(list(shape({ kind: oneOf(...stopKinds), text: 'string' }))),
  grade: optional(oneOf('', ...fitGrades)),
  qualifications: optional(
    list(
      shape({
        kind: oneOf(...qualificationKinds),
        text: 'string',
        status,
        factIds: list('string'),
      }),
    ),
  ),
  skills: optional(
    list(
      shape({
        name: text({ max: fitCheckLimits.skillName }),
        status,
        factIds: list('string'),
        projectIds: list('string'),
      }),
    ),
  ),
  level: optional(oneOf('', ...levelVerdicts)),
  gapTypes: optional(list(oneOf(...gapTypes))),
} as const;

/** The skill evidence as a share from 0 to 1, or undefined with no skill. */
export function skillShareOf(skills: ReadonlyArray<FitSkill>): number | undefined {
  if (skills.length === 0) {
    return undefined;
  }
  const sum = skills.reduce((total, skill) => total + evidenceWeights[skill.status], 0);
  return sum / skills.length;
}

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
