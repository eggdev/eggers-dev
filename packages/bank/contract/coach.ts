import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { isSideRole } from '@repo/bank/contract/role-kind';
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

/** The first vague phrase of a text, in lower case, or undefined. */
export function vaguePhraseOf(text: string): string | undefined {
  const lower = ` ${text.toLowerCase().replaceAll(/\s+/gu, ' ')} `;
  return vaguePhrases.find((phrase) => new RegExp(`\\b${phrase}\\b`, 'u').test(lower));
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
export const partLabels: Record<SuggestionPart, string> = {
  context: 'Context',
  action: 'Action',
  result: 'Result',
  learning: 'Learning',
  fact: 'fact',
};

const vagueFix = (phrase: string) =>
  `Replace "${phrase}" with the verb of what you did yourself, such as built, designed or wrote.`;

/** The checks of one project and its facts, in the order of the parts. */
export function projectChecks(project: Project, facts: ReadonlyArray<Fact>): Array<CoachCheck> {
  const checks: Array<CoachCheck> = [];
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
    const phrase = vaguePhraseOf(project[part]);
    if (phrase) {
      checks.push({
        key: `vague-verb:${part}`,
        problem: `The ${partLabels[part]} says "${phrase}"`,
        fix: vagueFix(phrase),
      });
    }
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
    const phrase = vaguePhraseOf(fact.text);
    if (phrase) {
      checks.push({
        key: `vague-verb:fact:${fact.id}`,
        problem: `Fact ${index + 1} says "${phrase}"`,
        fix: vagueFix(phrase),
      });
    }
  }
  return checks;
}

/**
 * The checks of one role. A side role has no standard title to match: its
 * title is the owner's part, and a resume lists it under Projects.
 */
export function roleChecks(role: Role): Array<CoachCheck> {
  return !isSideRole(role) && (role.standardTitle ?? '').trim() === ''
    ? [
        {
          key: 'standard-title',
          problem: 'No industry-standard title',
          fix: 'Add the title other companies use for this work, such as Senior Software Engineer. Parsers match on it.',
        },
      ]
    : [];
}

/** Why the studio shows no suggestion, as a sentence for the owner. */
export function suggestionProblem(problem: SuggestionProblem): string {
  switch (problem) {
    case 'not-connected': {
      return "The studio's model is not connected, so it cannot suggest wording.";
    }
    case 'ungrounded': {
      return 'The suggestion added something your project does not say, so the studio left it out. Try again, or edit the text yourself.';
    }
    case 'unchanged': {
      return 'The studio found no stronger wording from what this project says.';
    }
    case 'unreadable':
    case '': {
      return 'The studio could not suggest wording this time. Try again.';
    }
  }
}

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
