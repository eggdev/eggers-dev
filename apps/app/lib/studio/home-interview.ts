import { projectChecks, roleChecks } from '@repo/bank/contract/coach';
import type { BankTree } from '@repo/bank/contract/tree';
import { studioChatLimits } from '@repo/chat/contract/chat';
import type { StudioAnswer, StudioProfileUpdates } from '@repo/chat/contract/studio-chat';
import {
  careerDirectionLinesOf,
  careerPriorityLabels,
  companyStageLabels,
} from '@repo/jobs/contract/career-direction';
import { jobsLimits } from '@repo/jobs/contract/jobs';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import type { Profile } from '@repo/profile/contract/profile';

/**
 * Pure helpers for Home's guided "Interview me" mode: diagnoses missing
 * bank coach checks alongside profile `"How I work"` and career-direction
 * criteria, and writes model-extracted updates cleanly back through sync.
 */

export const interviewOpeningPrompt =
  'Interview me to fill gaps in my knowledge bank and career direction.';

function directionGapLines(
  profile: Pick<Profile, 'howIWork'> | undefined,
  preferences: PreferenceLists,
): Array<string> {
  const gaps: Array<string> = [];
  if (!(profile?.howIWork ?? '').trim()) {
    gaps.push('Missing "How I work" statement (1–220 characters)');
  }
  if (!preferences.targetProblems.trim()) {
    gaps.push('Missing target problems you want to work on');
  }
  if (!preferences.careerDirection.trim()) {
    gaps.push('Missing 3–5 year career direction');
  }
  if (!preferences.workPace.trim()) {
    gaps.push('Missing preferred hours, pressure, and work pace');
  }
  if (preferences.targetStages.length === 0) {
    gaps.push('Missing preferred company stages (seed, early, growth, public)');
  }
  if (preferences.priorities.length === 0) {
    gaps.push('Missing ranked career priorities (work, money, growth, balance)');
  }
  return gaps;
}

/** Builds concise coach + direction gaps and current profile summary for Home interview prompts. */
export function buildInterviewContext(
  bank: BankTree,
  profile: Pick<Profile, 'headline' | 'howIWork'> | undefined,
  preferences: PreferenceLists,
): {
  readonly coachGaps: ReadonlyArray<string>;
  readonly profileContext: string;
} {
  const gaps: Array<string> = [...directionGapLines(profile, preferences)];
  const allRoles = bank.roles.map((item) => item.role);
  for (const node of bank.roles) {
    const label = [node.role.title, node.role.employer].filter(Boolean).join(' at ') || 'Role';
    for (const check of roleChecks(node.role, allRoles)) {
      gaps.push(`${label}: ${check.problem}`.slice(0, 240));
    }
    for (const project of node.projects) {
      const name = project.project.name.trim() || 'Untitled project';
      for (const check of projectChecks(project.project, project.facts)) {
        gaps.push(`${name}: ${check.problem}`.slice(0, 240));
      }
    }
  }
  for (const project of bank.outside) {
    const name = project.project.name.trim() || 'Side project';
    for (const check of projectChecks(project.project, project.facts)) {
      gaps.push(`${name}: ${check.problem}`.slice(0, 240));
    }
  }

  const profileLines = [
    ...(profile?.headline.trim() ? [`Headline: ${profile.headline.trim()}`] : []),
    `How I work: ${(profile?.howIWork ?? '').trim() || '(not set)'}`,
    ...careerDirectionLinesOf(preferences),
  ];
  return {
    coachGaps: gaps.slice(0, studioChatLimits.coachGaps),
    profileContext: profileLines.join('\n').slice(0, studioChatLimits.profileContext),
  };
}

export type ProfileUpdateWriters = {
  readonly editProfile: (input: { readonly howIWork: string }) => unknown;
  readonly editPreferences: (input: {
    readonly targetProblems?: string;
    readonly careerDirection?: string;
    readonly workPace?: string;
    readonly targetStages?: ReadonlyArray<'seed' | 'early' | 'growth' | 'public'>;
    readonly priorities?: ReadonlyArray<'work' | 'money' | 'growth' | 'balance'>;
  }) => unknown;
};

/** Persists grounded profile and career-direction updates from interview replies and reports saved lines. */
export function applyStudioUpdates(
  updates: StudioProfileUpdates | undefined,
  write: ProfileUpdateWriters,
): ReadonlyArray<string> {
  if (!updates) {
    return [];
  }
  const lines: Array<string> = [];
  if (updates.howIWork) {
    lines.push(
      write.editProfile({ howIWork: updates.howIWork }) === undefined
        ? `Could not update How I work: ${updates.howIWork}`
        : `Updated How I work: ${updates.howIWork}`,
    );
  }
  const prefPatch = {
    ...(updates.targetProblems ? { targetProblems: updates.targetProblems } : {}),
    ...(updates.careerDirection ? { careerDirection: updates.careerDirection } : {}),
    ...(updates.workPace ? { workPace: updates.workPace } : {}),
    ...(updates.targetStages ? { targetStages: updates.targetStages } : {}),
    ...(updates.priorities ? { priorities: updates.priorities } : {}),
  };
  if (Object.keys(prefPatch).length === 0) {
    return lines;
  }
  const ok = write.editPreferences(prefPatch) !== undefined;
  const prefix = ok ? 'Saved' : 'Could not save';
  if (updates.targetProblems) {
    lines.push(`${prefix} target problems: ${updates.targetProblems}`);
  }
  if (updates.careerDirection) {
    lines.push(`${prefix} career direction: ${updates.careerDirection}`);
  }
  if (updates.workPace) {
    lines.push(`${prefix} work pace: ${updates.workPace}`);
  }
  if (updates.targetStages) {
    lines.push(
      `${prefix} target stages: ${updates.targetStages.map((s) => companyStageLabels[s]).join(', ')}`,
    );
  }
  if (updates.priorities) {
    lines.push(
      `${prefix} ranked priorities: ${updates.priorities.map((p, i) => `${String(i + 1)}. ${careerPriorityLabels[p]}`).join(', ')}`,
    );
  }
  return lines;
}

/** Saves either a detected pasted posting as a job or bank/profile/direction updates. */
export function saveAnswerOutcome(params: {
  readonly answer: StudioAnswer;
  readonly text: string;
  readonly saveJob: (job: {
    readonly url: string;
    readonly read: boolean;
    readonly company: string;
    readonly title: string;
    readonly place: string;
    readonly posting: string;
  }) => unknown;
  readonly factPoints: ReadonlyArray<string>;
  readonly editProfile: ProfileUpdateWriters['editProfile'];
  readonly editPreferences: ProfileUpdateWriters['editPreferences'];
}): ReadonlyArray<string> {
  const { answer, text, saveJob, factPoints, editProfile, editPreferences } = params;
  if (answer.job) {
    const posted = saveJob({
      url: '',
      read: false,
      company: answer.job.company,
      title: answer.job.title,
      place: '',
      posting: text.slice(0, jobsLimits.posting),
    });
    return [
      posted
        ? `Added the job ${answer.job.title || 'with no title'} at ${answer.job.company || 'an unnamed company'} to Jobs, at Found.`
        : `Could not add the job ${answer.job.title}. Use the form in Jobs.`,
    ];
  }
  return [...factPoints, ...applyStudioUpdates(answer.updates, { editProfile, editPreferences })];
}
