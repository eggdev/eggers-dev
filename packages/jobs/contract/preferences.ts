import type { Workplace } from '@repo/jobs/contract/applications';
import * as CareerDirection from '@repo/jobs/contract/career-direction';
import type { CareerPriority, CompanyStage } from '@repo/jobs/contract/career-direction';
import type { PayCurrency } from '@repo/jobs/contract/hard-stops';
import type { Preferences } from '@repo/jobs/contract/jobs';
import * as Places from '@repo/jobs/contract/places';

/**
 * Whether a posting suits the preferences. The match is plain text: a word
 * matches in any case, and only as a whole word or phrase, so "engineer"
 * does not match "engineering" and "Java" does not match "JavaScript". The
 * server runs it for each posting of a pull. With empty lists, every posting
 * suits.
 */

/**
 * The preferences that the match and the fit rating read: the lists of the
 * match, and the hard stops of `hard-stops.ts`, each set.
 */
export type PreferenceLists = Pick<
  Preferences,
  'titleWords' | 'excludedWords' | 'places' | 'remote' | 'leftOut'
> & {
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
};

/** The preferences before the owner sets any: every posting suits, and nothing is a stop. */
export const noPreferences: PreferenceLists = {
  titleWords: [],
  excludedWords: [],
  places: [],
  remote: false,
  leftOut: [],
  authorizedIn: [],
  needsSponsorship: false,
  payFloor: 0,
  payCurrency: 'USD',
  workplaces: [],
  ...CareerDirection.emptyCareerDirection,
};

/** The preferences of a record or a row, with each hard stop that is not set read as none. */
export function preferenceListsOf(
  stored:
    | (Pick<PreferenceLists, 'titleWords' | 'excludedWords' | 'places' | 'remote' | 'leftOut'> & {
        readonly authorizedIn?: ReadonlyArray<string> | null;
        readonly needsSponsorship?: boolean | null;
        readonly payFloor?: number | null;
        readonly payCurrency?: PayCurrency | null;
        readonly workplaces?: ReadonlyArray<Workplace> | null;
        readonly targetProblems?: string | null;
        readonly careerDirection?: string | null;
        readonly workPace?: string | null;
        readonly targetStages?: ReadonlyArray<CompanyStage> | null;
        readonly priorities?: ReadonlyArray<CareerPriority> | null;
      })
    | null
    | undefined,
): PreferenceLists {
  if (!stored) {
    return noPreferences;
  }
  return {
    titleWords: stored.titleWords,
    excludedWords: stored.excludedWords,
    places: stored.places,
    remote: stored.remote,
    leftOut: stored.leftOut,
    authorizedIn: stored.authorizedIn ?? [],
    needsSponsorship: stored.needsSponsorship ?? false,
    payFloor: stored.payFloor ?? 0,
    payCurrency: stored.payCurrency ?? 'USD',
    workplaces: stored.workplaces ?? [],
    targetProblems: stored.targetProblems ?? '',
    careerDirection: stored.careerDirection ?? '',
    workPace: stored.workPace ?? '',
    targetStages: CareerDirection.cleanStages(stored.targetStages ?? []),
    priorities: CareerDirection.cleanPriorities(stored.priorities ?? []),
  };
}

/** What the match reads of a posting. `remote` is the board's own remote mark. */
export type Candidate = {
  readonly title: string;
  readonly place: string;
  readonly company: string;
  readonly remote: boolean;
};

const escape = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** The words of a phrase, so "senior  engineer" matches "Senior engineer". */
const wordsOf = (phrase: string) => phrase.trim().split(/\s+/u).filter(Boolean);

/**
 * Whether a text holds a phrase as whole words, in any case. A word starts
 * and ends at a character that is not a letter or a digit, so "C++" and
 * ".NET" match as written.
 */
export function holdsPhrase(text: string, phrase: string): boolean {
  const words = wordsOf(phrase);
  if (words.length === 0) {
    return false;
  }
  const body = words.map(escape).join('\\s+');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${body}(?:$|[^\\p{L}\\p{N}])`, 'iu').test(text);
}

const holdsAny = (text: string, phrases: ReadonlyArray<string>) =>
  phrases.some((phrase) => holdsPhrase(text, phrase));

/** The same company name, in any case and with any spaces around it. */
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const blank = (phrases: ReadonlyArray<string>) => phrases.every((phrase) => phrase.trim() === '');

/**
 * Whether a posting suits the preferences:
 *
 * - its company is not one to leave out;
 * - its title holds no word that rules it out;
 * - its title holds one of the title words, when there are any;
 * - its place holds one of the places, or it is remote and remote counts,
 *   when there is any place or remote counts.
 */
export function suits(candidate: Candidate, preferences: PreferenceLists): boolean {
  if (preferences.leftOut.some((name) => name.trim() !== '' && sameName(name, candidate.company))) {
    return false;
  }
  if (holdsAny(candidate.title, preferences.excludedWords)) {
    return false;
  }
  if (!blank(preferences.titleWords) && !holdsAny(candidate.title, preferences.titleWords)) {
    return false;
  }
  if (blank(preferences.places) && !preferences.remote) {
    return true;
  }
  const remote = candidate.remote || holdsPhrase(candidate.place, 'remote');
  return (
    (preferences.remote && remote) || Places.matchesAnyPlace(candidate.place, preferences.places)
  );
}

/** A list as the owner typed it: each item trimmed, empty and repeated items left out. */
export function cleanList(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const item of items) {
    const trimmed = item.trim().replaceAll(/\s+/gu, ' ');
    const key = trimmed.toLowerCase();
    if (trimmed !== '' && !seen.has(key)) {
      seen.add(key);
      kept.push(trimmed);
    }
  }
  return kept;
}

/**
 * The preferences with each field that an edit names, and the stored value
 * of each field it leaves out. The local change and the server both run it.
 */
export function editedPreferences(
  current: PreferenceLists,
  edit: { readonly [Key in keyof PreferenceLists]?: PreferenceLists[Key] | null },
): PreferenceLists {
  const pick = <Key extends keyof PreferenceLists>(key: Key): PreferenceLists[Key] =>
    edit[key] ?? current[key];
  return {
    titleWords: pick('titleWords'),
    excludedWords: pick('excludedWords'),
    places: pick('places'),
    remote: pick('remote'),
    leftOut: pick('leftOut'),
    authorizedIn: pick('authorizedIn'),
    needsSponsorship: pick('needsSponsorship'),
    payFloor: pick('payFloor'),
    payCurrency: pick('payCurrency'),
    workplaces: pick('workplaces'),
    targetProblems: pick('targetProblems'),
    careerDirection: pick('careerDirection'),
    workPace: pick('workPace'),
    targetStages: CareerDirection.cleanStages(pick('targetStages')),
    priorities: CareerDirection.cleanPriorities(pick('priorities')),
  };
}
