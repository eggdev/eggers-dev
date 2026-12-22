import * as Preferences from '@repo/jobs/contract/preferences';

/**
 * The countries that the hard stops know, and how a posting and the owner
 * name them. `hard-stops.ts` reads them for the right to work and for the
 * countries a remote job is open in.
 */

/**
 * The countries the rules know, each with the names a posting uses for it.
 * A short name in capitals, such as US or UK, matches only in capitals, so
 * "work with us" is no country.
 */
const countries: ReadonlyArray<{
  readonly name: string;
  readonly names: ReadonlyArray<string>;
  readonly capitals?: ReadonlyArray<string>;
  readonly eu?: boolean;
}> = [
  {
    name: 'United States',
    names: ['united states', 'united states of america'],
    capitals: ['US', 'U.S.', 'USA', 'U.S.A.'],
  },
  {
    name: 'United Kingdom',
    names: ['united kingdom', 'great britain', 'britain', 'england', 'scotland', 'wales'],
    capitals: ['UK', 'U.K.'],
  },
  { name: 'Canada', names: ['canada'] },
  { name: 'Mexico', names: ['mexico'] },
  { name: 'Brazil', names: ['brazil'] },
  { name: 'Ireland', names: ['ireland'], eu: true },
  { name: 'Germany', names: ['germany'], eu: true },
  { name: 'France', names: ['france'], eu: true },
  { name: 'Netherlands', names: ['netherlands', 'the netherlands', 'holland'], eu: true },
  { name: 'Belgium', names: ['belgium'], eu: true },
  { name: 'Spain', names: ['spain'], eu: true },
  { name: 'Portugal', names: ['portugal'], eu: true },
  { name: 'Italy', names: ['italy'], eu: true },
  { name: 'Austria', names: ['austria'], eu: true },
  { name: 'Sweden', names: ['sweden'], eu: true },
  { name: 'Denmark', names: ['denmark'], eu: true },
  { name: 'Finland', names: ['finland'], eu: true },
  { name: 'Poland', names: ['poland'], eu: true },
  { name: 'Czechia', names: ['czechia', 'czech republic'], eu: true },
  { name: 'Norway', names: ['norway'] },
  { name: 'Switzerland', names: ['switzerland'] },
  { name: 'Israel', names: ['israel'] },
  { name: 'India', names: ['india'] },
  { name: 'Singapore', names: ['singapore'] },
  { name: 'Japan', names: ['japan'] },
  { name: 'Australia', names: ['australia'] },
  { name: 'New Zealand', names: ['new zealand'] },
];

/** The European Union, which a posting may name instead of a country. */
const europeanUnion = { name: 'the European Union', names: ['european union'], capitals: ['EU'] };

export const escape = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Whether a text holds a name in capitals as a whole word, such as "US" but not "us". */
function holdsCapitals(text: string, name: string): boolean {
  return new RegExp(`(?:^|[^\\p{L}\\p{N}.])${escape(name)}(?:$|[^\\p{L}\\p{N}])`, 'u').test(text);
}

const names =
  (place: { readonly names: ReadonlyArray<string>; readonly capitals?: ReadonlyArray<string> }) =>
  (text: string) =>
    place.names.some((name) => Preferences.holdsPhrase(text, name)) ||
    (place.capitals ?? []).some((name) => holdsCapitals(text, name));

/** The countries that a text names, by their own names, with the EU as one. */
export function countriesIn(text: string): ReadonlyArray<string> {
  const found = countries.filter((country) => names(country)(text)).map((country) => country.name);
  return names(europeanUnion)(text) ? [...found, europeanUnion.name] : found;
}

/** Whether the owner's countries cover a country a posting names. */
export function covers(owned: ReadonlyArray<string>, country: string): boolean {
  if (country === europeanUnion.name) {
    return owned.some(
      (name) =>
        name === europeanUnion.name ||
        countries.some((known) => known.name === name && known.eu === true),
    );
  }
  return owned.includes(country);
}

/** The owner's countries by their own names. A name the rules do not know is kept as typed. */
export function ownedCountries(authorizedIn: ReadonlyArray<string>): ReadonlyArray<string> {
  return authorizedIn.flatMap((typed) => {
    const known = countriesIn(typed.toUpperCase() === typed ? typed : typed.toLowerCase());
    return known.length > 0 ? known : [typed.trim()];
  });
}
