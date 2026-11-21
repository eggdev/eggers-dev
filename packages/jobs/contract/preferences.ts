import type { Preferences } from '@repo/jobs/contract/jobs';

/**
 * Whether a posting suits the preferences. The match is plain text: a word
 * matches in any case, and only as a whole word or phrase, so "engineer"
 * does not match "engineering" and "Java" does not match "JavaScript". The
 * server runs it for each posting of a pull. With empty lists, every posting
 * suits.
 */

/** The lists of the preferences that the match reads. */
export type PreferenceLists = Pick<
  Preferences,
  'titleWords' | 'excludedWords' | 'places' | 'remote' | 'leftOut'
>;

/** The preferences before the owner sets any: every posting suits. */
export const noPreferences: PreferenceLists = {
  titleWords: [],
  excludedWords: [],
  places: [],
  remote: false,
  leftOut: [],
};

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
  return (preferences.remote && remote) || holdsAny(candidate.place, preferences.places);
}

/** A list as the owner typed it: each item trimmed, empty and repeated items left out. */
export function cleanList(items: ReadonlyArray<string>): Array<string> {
  const seen = new Set<string>();
  const kept: Array<string> = [];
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
