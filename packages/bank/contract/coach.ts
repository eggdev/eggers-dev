import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as ImportDuplicates from '@repo/bank/contract/import-duplicates';
import * as RoleKind from '@repo/bank/contract/role-kind';
import type {
  SuggestionPart,
  SuggestionProblem,
  WordingSuggestion,
} from '@repo/bank/contract/suggestions';

/**
 * The writing coach: plain checks of a role, a project and its facts, which
 * need no model. Each check names what a large employer's recruiter or
 * parser looks for and does not find, with a plain fix. The studio shows them
 * as a short list on the role and the project screens, and the owner fixes
 * the words themselves. Nothing here changes a record.
 *
 * The rules come from the hiring pages of large employers (see the
 * `big-org-recruiter` skill): Google's X-Y-Z formula, "accomplished [X] as
 * measured by [Y], by doing [Z]"; Amazon's "'I' is better than 'we'"; the
 * team size and scope that Google asks of a leadership claim; the reflection
 * that ends a story at Amazon and Microsoft; and Microsoft's parser, which
 * matches on industry-standard titles.
 */

/** One thing to fix: what is missing, and how to fix it. */
export type CoachCheck = {
  /** A stable key, such as `result-measure` or `vague-verb:fact:f1`. */
  readonly key: string;
  /** What is missing, in a few words. */
  readonly problem: string;
  /** How to fix it, in one sentence. */
  readonly fix: string;
};

/** The phrases that hide what the owner did. The first one found names the check. */
const vaguePhrases = [
  'helped',
  'helping',
  'worked on',
  'responsible for',
  'assisted',
  'involved in',
  'participated in',
] as const;

/** The first phrase from a list found on word boundaries in a text, in lower case, or undefined. */
function firstPhraseOf(text: string, phrases: ReadonlyArray<string>): string | undefined {
  const lower = ` ${text.toLowerCase().replaceAll(/\s+/gu, ' ')} `;
  return phrases.find((phrase) => new RegExp(`\\b${phrase}\\b`, 'u').test(lower));
}

/** The first vague phrase of a text, in lower case, or undefined. */
export function vaguePhraseOf(text: string): string | undefined {
  return firstPhraseOf(text, vaguePhrases);
}

/** Defensive prototype or MVP qualifiers that undersell the work instead of stating what it proved. */
const defensivePhrases = [
  'technically challenging mvp',
  'just a prototype',
  'only a prototype',
  'just an mvp',
  'only an mvp',
  'small side experiment',
  'unpolished mvp',
  'humble attempt',
] as const;

/** The first defensive prototype qualifier in a text, in lower case, or undefined. */
export function defensivePhraseOf(text: string): string | undefined {
  return firstPhraseOf(text, defensivePhrases);
}

const aiRolloutCue =
  /\b(?:ai|llm|llms|claude|copilot|chatgpt|openai|anthropic|gemini|mcp|agent|agents|agentic)\b/iu;
const seatAdminPhrases = [
  'administered',
  'administering',
  'managed seats for',
  'provisioned seats for',
  'seat administration',
  'license administration',
  'license management',
] as const;

/** The first IT seat-admin phrase in an AI rollout text, in lower case, or undefined. */
export function adminFramingOf(text: string): string | undefined {
  return aiRolloutCue.test(text) ? firstPhraseOf(text, seatAdminPhrases) : undefined;
}

const scopedOverlapTitle =
  /\b(?:contract(?:or)?|consult(?:ant|ing)|advis(?:or|er|ory)|freelance|fractional|part[- ]time)\b/iu;

const compareEmployer = (name: string) => name.toLowerCase().replaceAll(/\s+/gu, '');

const isScopedOverlapRole = (role: Role) =>
  RoleKind.isSideRole(role) ||
  role.resumeRole === 'omit' ||
  role.resumeRole === 'concurrent' ||
  role.start === '' ||
  scopedOverlapTitle.test(`${role.title} ${role.standardTitle ?? ''}`);

/** Other distinct job roles whose dates overlap this role without concurrent, omit, or contract/consulting scope. */
export function overlappingRolesOf(role: Role, others: ReadonlyArray<Role>): Role[] {
  if (isScopedOverlapRole(role)) {
    return [];
  }
  const employer = compareEmployer(role.employer);
  return others.filter(
    (other) =>
      other.id !== role.id &&
      !isScopedOverlapRole(other) &&
      (role.employer.trim() === '' || compareEmployer(other.employer) !== employer) &&
      ImportDuplicates.overlaps(role, other),
  );
}

const digits = /\p{N}/u;
const measureWords =
  /\b(?:percent|half|halved|double|doubled|triple|tripled|twice|tenfold|hundreds?|thousands?|millions?|billions?|dozens?|one|two|three|four|five|six|seven|eight|nine|ten)\b/iu;

/** Whether a text holds a number or a word of measure, such as "doubled". */
export function hasMeasure(text: string): boolean {
  return digits.test(text) || measureWords.test(text);
}

const we = /\b(?:we|our|us)\b/iu;
const singular = /\b(?:i|i'm|i've|i'd|me|my|myself)\b/iu;

/** Whether a text says "we" and never "I": the owner's own part does not show. */
export function hidesTheOwner(text: string): boolean {
  return we.test(text) && !singular.test(text);
}

const change =
  /\b(?:learn(?:ed|t)?|realis(?:ed|e)|realiz(?:ed|e)|now|since|changed?|start(?:ed)?|stopp?(?:ed)?|began|begin|next time|would|will|instead|no longer|taught|became|better at|always|never)\b/iu;

/** Whether a Learning tells a change in the owner: it speaks as "I" and names what changed. */
export function isPersonalChange(text: string): boolean {
  return singular.test(text) && change.test(text);
}

/** The scope of a project, as `teamSize`, `partners` and `reach` hold it. */
export function hasScope(project: Project): boolean {
  return [project.teamSize, project.partners, project.reach].some(
    (value) => (value ?? '').trim() !== '',
  );
}

/** The name of each text that a suggestion rewrites, as the studio says it. */
export const partLabels: globalThis.Record<SuggestionPart, string> = {
  context: 'Context',
  action: 'Action',
  result: 'Result',
  learning: 'Learning',
  fact: 'fact',
};

const vagueFix = (phrase: string) =>
  `Replace "${phrase}" with the verb of what you did yourself, such as built, designed or wrote.`;

const defensiveFix =
  'Describe the system plainly by what it built and proved, such as "workflow prototype" or "production service", without apologizing for its scope.';

const adminFramingFix =
  'Frame org-wide AI rollouts around AI engineering, workflow enablement, and governance—such as enabling teams, setting guardrails, and building workflows—when your work included them.';

function wordingChecks(text: string, label: string, keySuffix: string): CoachCheck[] {
  const checks: CoachCheck[] = [];
  const phrase = vaguePhraseOf(text);
  if (phrase) {
    checks.push({
      key: `vague-verb:${keySuffix}`,
      problem: `${label} says "${phrase}"`,
      fix: vagueFix(phrase),
    });
  }
  const defensive = defensivePhraseOf(text);
  if (defensive) {
    checks.push({
      key: `defensive-phrasing:${keySuffix}`,
      problem: `${label} uses defensive wording "${defensive}"`,
      fix: defensiveFix,
    });
  }
  const admin = adminFramingOf(text);
  if (admin) {
    checks.push({
      key: `admin-framing:${keySuffix}`,
      problem: `${label} reads like IT seat administration ("${admin}")`,
      fix: adminFramingFix,
    });
  }
  return checks;
}

/** The checks of one project and its facts, in the order of the parts. */
export function projectChecks(project: Project, facts: ReadonlyArray<Fact>): CoachCheck[] {
  const checks: CoachCheck[] = [];
  if (!hasMeasure(project.result)) {
    checks.push({
      key: 'result-measure',
      problem: 'The Result has no number or measure',
      fix: 'Say what changed and by how much: accomplished X, as measured by Y, by doing Z.',
    });
  }
  if (project.action.trim() !== '' && hidesTheOwner(project.action)) {
    checks.push({
      key: 'action-we',
      problem: 'The Action says "we" but never "I"',
      fix: 'Say what you did yourself. Keep "we" for the team, and "I" for your part.',
    });
  }
  for (const part of ['context', 'action', 'result', 'learning'] as const) {
    checks.push(...wordingChecks(project[part], `The ${partLabels[part]}`, part));
  }
  if (!isPersonalChange(project.learning)) {
    checks.push({
      key: 'learning-personal',
      problem: 'The Learning does not say what changed for you',
      fix: 'Say what you learned and what you do differently now, as "I".',
    });
  }
  if (!hasScope(project)) {
    checks.push({
      key: 'scope',
      problem: 'No scope yet',
      fix: 'Add the team size, the partner teams, or the users and scale the work reached.',
    });
  }
  for (const [index, fact] of facts.entries()) {
    checks.push(...wordingChecks(fact.text, `Fact ${index + 1}`, `fact:${fact.id}`));
  }
  return checks;
}

/**
 * The checks of one role. A side role has no standard title to match: its
 * title is the owner's part, and a resume lists it under Projects.
 */
export function roleChecks(role: Role, others: ReadonlyArray<Role> = []): CoachCheck[] {
  const checks: CoachCheck[] = [];
  if (!RoleKind.isSideRole(role) && (role.standardTitle ?? '').trim() === '') {
    checks.push({
      key: 'standard-title',
      problem: 'No industry-standard title',
      fix: 'Add the title other companies use for this work, such as Senior Software Engineer. Parsers match on it.',
    });
  }
  const overlapped = overlappingRolesOf(role, others);
  if (overlapped.length > 0) {
    const names = [...new Set(overlapped.map((other) => other.employer.trim() || 'another role'))];
    const shown =
      names.length <= 2
        ? names.join(', ')
        : `${names.slice(0, 2).join(', ')} and ${String(names.length - 2)} more`;
    checks.push({
      key: 'date-overlap',
      problem: `Dates overlap with ${shown}`,
      fix: 'Clarify overlapping dates so a quick recruiter scan does not flag divided attention: note incubated, contract, or consulting scope in your title or facts, set On resumes to Concurrent, or choose Leave off resumes for focused one-page applications.',
    });
  }
  return checks;
}

const unreadableSuggestion = 'The studio could not suggest wording this time. Try again.';
const suggestionProblems: globalThis.Record<SuggestionProblem, string> = {
  'not-connected': "The studio's model is not connected, so it cannot suggest wording.",
  ungrounded:
    'The suggestion added something your project does not say, so the studio left it out. Try again, or edit the text yourself.',
  unchanged: 'The studio found no stronger wording from what this project says.',
  unreadable: unreadableSuggestion,
  '': unreadableSuggestion,
};

/** Why the studio shows no suggestion, as a sentence for the owner. */
export const suggestionProblem = (problem: SuggestionProblem): string =>
  suggestionProblems[problem];

/** How long a suggestion may stay `writing` before it counts as stopped and may start again. */
export const suggestionStoppedAfterMs = 2 * 60 * 1000;

/**
 * The suggestion that the studio shows for a text, or undefined: one that
 * the owner has not dismissed, asked for on the text as it is now. A text
 * that the owner changed since makes it stale, so it goes, even while it
 * is writing.
 */
export function currentSuggestion(
  suggestion: WordingSuggestion | undefined,
  text: string,
): WordingSuggestion | undefined {
  return suggestion?.original === text ? suggestion : undefined;
}
