import * as Fields from '@repo/sync/contract/fields';

/**
 * Career-direction preferences (two-sided fit): what problems the owner wants
 * to solve, 3-5 year trajectory, acceptable work pace/pressure, preferred
 * company stages, and ranked priorities (work, money, growth, balance).
 * Stored alongside `JobPreferences` so deep fit and quick triage rate both
 * experience match and whether a role aligns with what the owner wants.
 */

export const companyStages = ['seed', 'early', 'growth', 'public'] as const;
export type CompanyStage = (typeof companyStages)[number];

export const companyStageLabels: globalThis.Record<CompanyStage, string> = {
  seed: 'Seed / Pre-seed',
  early: 'Early stage (Series A–B)',
  growth: 'Growth stage (Series C+)',
  public: 'Public / Established',
};

export const careerPriorities = ['work', 'money', 'growth', 'balance'] as const;
export type CareerPriority = (typeof careerPriorities)[number];

export const careerPriorityLabels: globalThis.Record<CareerPriority, string> = {
  work: 'The work & problems',
  money: 'Compensation',
  growth: 'Skill growth',
  balance: 'Work-life balance & time',
};

export const careerDirectionLimits = {
  problems: 600,
  direction: 400,
  pace: 300,
  stages: companyStages.length,
  priorities: careerPriorities.length,
} as const;

export const careerDirectionFields = {
  targetProblems: Fields.optional(Fields.text({ max: careerDirectionLimits.problems })),
  careerDirection: Fields.optional(Fields.text({ max: careerDirectionLimits.direction })),
  workPace: Fields.optional(Fields.text({ max: careerDirectionLimits.pace })),
  targetStages: Fields.optional(Fields.list(Fields.oneOf(...companyStages))),
  priorities: Fields.optional(Fields.list(Fields.oneOf(...careerPriorities))),
} as const;

export type CareerDirection = {
  readonly targetProblems: string;
  readonly careerDirection: string;
  readonly workPace: string;
  readonly targetStages: ReadonlyArray<CompanyStage>;
  readonly priorities: ReadonlyArray<CareerPriority>;
};

export const emptyCareerDirection: CareerDirection = {
  targetProblems: '',
  careerDirection: '',
  workPace: '',
  targetStages: [],
  priorities: [],
};

const stageSet = new Set<string>(companyStages);
const prioritySet = new Set<string>(careerPriorities);

/** Keeps each valid company stage once, in canonical stage order. */
export function cleanStages(items: ReadonlyArray<string>): CompanyStage[] {
  const seen = new Set(
    items.map((item) => item.trim()).filter((item): item is CompanyStage => stageSet.has(item)),
  );
  return companyStages.filter((stage) => seen.has(stage));
}

/** Keeps each valid career priority once, preserving the owner's ranked order. */
export function cleanPriorities(items: ReadonlyArray<string>): CareerPriority[] {
  const seen = new Set<string>();
  const kept: CareerPriority[] = [];
  for (const raw of items) {
    const item = raw.trim();
    const matched = prioritySet.has(item)
      ? careerPriorities.find((priority) => priority === item)
      : undefined;
    if (matched && !seen.has(matched)) {
      seen.add(matched);
      kept.push(matched);
    }
  }
  return kept;
}

/** Formats non-empty career-direction fields as concise lines for prompts and triage state. */
export function careerDirectionLinesOf(direction: CareerDirection): string[] {
  const lines: string[] = [];
  if (direction.targetProblems.trim()) {
    lines.push(`Problems they want to work on: ${direction.targetProblems.trim()}`);
  }
  if (direction.careerDirection.trim()) {
    lines.push(`Career direction (3–5 years): ${direction.careerDirection.trim()}`);
  }
  if (direction.workPace.trim()) {
    lines.push(`Hours, pressure, and work pace: ${direction.workPace.trim()}`);
  }
  if (direction.targetStages.length > 0) {
    lines.push(
      `Preferred company stages: ${direction.targetStages.map((stage) => companyStageLabels[stage]).join(', ')}`,
    );
  }
  if (direction.priorities.length > 0) {
    lines.push(
      `Ranked priorities (highest first): ${direction.priorities.map((item, i) => `${i + 1}. ${careerPriorityLabels[item]}`).join(', ')}`,
    );
  }
  return lines;
}
