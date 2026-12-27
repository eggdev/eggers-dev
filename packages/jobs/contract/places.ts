/**
 * Location matching for job preferences and hard stops. Understands US state
 * abbreviations and full names, common metro/city aliases (such as "New York
 * City" / "NYC" for "New York, NY"), parenthetical attendance notes like
 * "(3 days on-site)", and multi-location lists separated by `;`, `|`, `/`, or
 * `·`, while refusing explicit state conflicts (such as "Austin, MN" for
 * "Austin, TX").
 */

const escapeRegExp = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&');

export function containsPhrase(text: string, phrase: string): boolean {
  const words = phrase.trim().split(/\s+/u).filter(Boolean);
  if (words.length === 0) {
    return false;
  }
  const body = words.map(escapeRegExp).join('\\s+');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${body}(?:$|[^\\p{L}\\p{N}])`, 'iu').test(text);
}

const usStates: Readonly<globalThis.Record<string, string>> = {
  alabama: 'al',
  alaska: 'ak',
  arizona: 'az',
  arkansas: 'ar',
  california: 'ca',
  colorado: 'co',
  connecticut: 'ct',
  delaware: 'de',
  'district of columbia': 'dc',
  florida: 'fl',
  georgia: 'ga',
  hawaii: 'hi',
  idaho: 'id',
  illinois: 'il',
  indiana: 'in',
  iowa: 'ia',
  kansas: 'ks',
  kentucky: 'ky',
  louisiana: 'la',
  maine: 'me',
  maryland: 'md',
  massachusetts: 'ma',
  michigan: 'mi',
  minnesota: 'mn',
  mississippi: 'ms',
  missouri: 'mo',
  montana: 'mt',
  nebraska: 'ne',
  nevada: 'nv',
  'new hampshire': 'nh',
  'new jersey': 'nj',
  'new mexico': 'nm',
  'new york': 'ny',
  'north carolina': 'nc',
  'north dakota': 'nd',
  ohio: 'oh',
  oklahoma: 'ok',
  oregon: 'or',
  pennsylvania: 'pa',
  'rhode island': 'ri',
  'south carolina': 'sc',
  'south dakota': 'sd',
  tennessee: 'tn',
  texas: 'tx',
  utah: 'ut',
  vermont: 'vt',
  virginia: 'va',
  washington: 'wa',
  'west virginia': 'wv',
  wisconsin: 'wi',
  wyoming: 'wy',
};

const stateCodes = new Set(Object.values(usStates));

const countryNoise = new Set(['us', 'usa', 'united states', 'united states of america', 'u.s.']);

/** Canonical `"city, st"` metro keys mapped to common employer phrasings. */
const metroAliases: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
  [
    'new york, ny',
    [
      'new york',
      'new york city',
      'nyc',
      'ny city',
      'manhattan',
      'brooklyn',
      'queens',
      'bronx',
      'staten island',
      'new york metro',
      'new york metro area',
      'greater new york',
      'greater new york area',
      'new york metropolitan',
      'new york metropolitan area',
      'new york city metropolitan',
      'new york city metropolitan area',
      'ny metro',
    ],
  ],
  [
    'san francisco, ca',
    ['san francisco', 'sf', 'sf bay area', 'san francisco bay area', 'bay area'],
  ],
  ['los angeles, ca', ['los angeles', 'la', 'greater los angeles', 'la metro']],
  [
    'washington, dc',
    ['washington dc', 'washington d.c.', 'dc', 'd.c.', 'district of columbia', 'dmv'],
  ],
  ['austin, tx', ['austin', 'atx', 'austin metro', 'greater austin']],
  ['chicago, il', ['chicago', 'chicagoland', 'greater chicago']],
  ['boston, ma', ['boston', 'greater boston', 'cambridge, ma']],
  ['seattle, wa', ['seattle', 'greater seattle']],
  ['atlanta, ga', ['atlanta', 'atl', 'greater atlanta']],
  ['philadelphia, pa', ['philadelphia', 'philly', 'greater philadelphia']],
  ['dallas, tx', ['dallas', 'dfw', 'dallas-fort worth', 'dallas fort worth']],
  ['white plains, ny', ['white plains', 'westchester', 'westchester county']],
];

const aliasToCanonical = new Map<string, string>();
for (const [canonical, aliases] of metroAliases) {
  aliasToCanonical.set(canonical, canonical);
  for (const alias of aliases) {
    aliasToCanonical.set(alias, canonical);
  }
}

type ParsedPlace = {
  readonly city: string;
  readonly state: string;
  readonly canonical: string;
};

function cleanToken(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(/\([^)]*\)/gu, ' ')
    .replaceAll(
      /\b(?:hybrid|remote|on[- ]?site|in[- ]?office|in[- ]?person|hq|headquarters|offices?|hub|campus|studio)\b/gu,
      ' ',
    )
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/^[,.;:\-–—/\s]+|[,.;:\-–—/\s]+$/gu, '')
    .trim();
}

function stateCodeOf(raw: string): string {
  const value = raw.toLowerCase().replaceAll('.', '').trim();
  if (stateCodes.has(value)) {
    return value;
  }
  return usStates[value] ?? '';
}

function parsePlace(raw: string): ParsedPlace | undefined {
  const cleaned = cleanToken(raw);
  if (cleaned === '') {
    return undefined;
  }
  const direct = aliasToCanonical.get(cleaned);
  if (direct) {
    const [city = '', state = ''] = direct.split(',').map((part) => part.trim());
    return { city, state, canonical: direct };
  }
  const parts = cleaned
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '' && !countryNoise.has(part));
  if (parts.length === 0) {
    return undefined;
  }
  const cityRaw = parts[0] ?? '';
  const second = parts[1] ?? '';
  const state = second ? stateCodeOf(second) : '';
  const cityAlias = aliasToCanonical.get(cityRaw);
  if (cityAlias) {
    const [aliasCity = '', aliasState = ''] = cityAlias.split(',').map((part) => part.trim());
    if (state !== '' && state !== aliasState) {
      return { city: cityRaw, state, canonical: `${cityRaw}, ${state}` };
    }
    return { city: aliasCity, state: aliasState, canonical: cityAlias };
  }
  if (state !== '') {
    const withState = `${cityRaw}, ${state}`;
    return { city: cityRaw, state, canonical: aliasToCanonical.get(withState) ?? withState };
  }
  return { city: cityRaw, state: '', canonical: cityRaw };
}

function splitLocations(place: string): ReadonlyArray<string> {
  return place
    .replaceAll(/\([^)]*\)/gu, ' ')
    .split(/\s*(?:;|\||·|\/|\bor\b)\s*/iu)
    .map((part) => part.trim())
    .filter(Boolean);
}

function segmentsMatch(posting: ParsedPlace, preferred: ParsedPlace): boolean {
  if (posting.canonical === preferred.canonical) {
    return true;
  }
  if (posting.city !== preferred.city) {
    return false;
  }
  if (posting.state !== '' && preferred.state !== '') {
    return posting.state === preferred.state;
  }
  return true;
}

/**
 * Whether a posting's place text matches one preferred place (exact phrase,
 * US state name/code normalization, or known metro/city alias), without
 * accepting a conflicting US state.
 */
export function matchesPlace(postingPlace: string, preferredPlace: string): boolean {
  const pref = parsePlace(preferredPlace);
  if (!pref) {
    return false;
  }
  for (const segment of splitLocations(postingPlace)) {
    const parsed = parsePlace(segment);
    if (parsed && segmentsMatch(parsed, pref)) {
      return true;
    }
    const stripped = cleanToken(segment);
    if (
      stripped !== '' &&
      !(parsed && parsed.state !== '' && pref.state !== '' && parsed.state !== pref.state) &&
      containsPhrase(stripped, preferredPlace)
    ) {
      return true;
    }
  }
  return containsPhrase(postingPlace, preferredPlace);
}

/** Whether a posting's place text matches any of the owner's preferred places. */
export function matchesAnyPlace(postingPlace: string, places: ReadonlyArray<string>): boolean {
  return places.some((place) => matchesPlace(postingPlace, place));
}

const aliasesByCanonical = new Map<string, ReadonlyArray<string>>();
for (const [canonical, aliases] of metroAliases) {
  aliasesByCanonical.set(canonical, aliases);
}

/** Whether the place as typed names a state after a comma, rather than resolving one through an alias. */
function hasExplicitState(place: string): boolean {
  const cleaned = cleanToken(place);
  const parts = cleaned.split(',').map((part) => part.trim());
  return parts.length > 1 && stateCodeOf(parts[1] ?? '') !== '';
}

/**
 * The lowercased phrases a SQL `LIKE` search should accept for a city the
 * owner picked, so "NYC" also finds "Brooklyn, NY" and "New York, NY"
 * finds "New York City". A place with a state only accepts phrases of its
 * own canonical metro, so "Austin, TX" never matches "Austin, MN"; a place
 * with no state accepts the bare city and its aliases. Unknown places fall
 * back to the phrase as typed.
 */
export function placeSearchTerms(place: string): ReadonlyArray<string> {
  const parsed = parsePlace(place);
  if (!parsed) {
    return [place.trim().toLowerCase()];
  }
  const aliases = aliasesByCanonical.get(parsed.canonical) ?? [];
  // A state the owner typed ("Austin, TX") pins the metro, so the bare city
  // name is dropped: it may name a different state ("Austin, MN"). A bare
  // city ("Austin") resolves through the alias table to a stateful
  // canonical, but the owner did not pin it, so every alias still matches.
  if (hasExplicitState(place)) {
    const terms = new Set<string>([parsed.canonical]);
    for (const alias of aliases) {
      // The bare city name does not pin the state ("Austin" may be MN), so
      // only metro-specific aliases (NYC, ATX, Brooklyn) are kept.
      if (alias !== parsed.city) {
        terms.add(alias);
      }
    }
    const stateName = Object.keys(usStates).find((name) => usStates[name] === parsed.state);
    if (stateName) {
      terms.add(`${parsed.city}, ${stateName}`);
    }
    return [...terms];
  }
  // The bare city matches postings that name no state ("Austin",
  // "Seattle, USA"); state conflicts are excluded separately by
  // placeStateExclusions, since the canonical alone misses those.
  return [...new Set([parsed.city, parsed.canonical, ...aliases])];
}

/**
 * Place phrases a bare-city search must reject: the city name qualified
 * by any other state ("Austin, MN" when the owner typed bare "Austin",
 * resolving to Texas). Empty for explicit-state searches, whose terms
 * already pin the state.
 */
export function placeStateExclusions(place: string): ReadonlyArray<string> {
  const parsed = parsePlace(place);
  if (!parsed || hasExplicitState(place)) {
    return [];
  }
  const exclusions: string[] = [];
  for (const [name, code] of Object.entries(usStates)) {
    if (code === parsed.state) {
      continue;
    }
    exclusions.push(`${parsed.city}, ${code}`, `${parsed.city}, ${name}`);
  }
  return exclusions;
}

/**
 * Lowercased whole-word tokens that evidence a US place in free text: the
 * country, and each state by name or code. Callers match these against a
 * place whose punctuation has been normalized to spaces, padded, so a code
 * is a whole word: "Remote, Canada" does not evidence the US ("ca" is a
 * prefix of "canada"), while "US - Remote" and "Remote (US)" do.
 */
export function usPlacePatterns(): ReadonlyArray<string> {
  const patterns = ['united states', 'usa', 'us'];
  for (const [name, code] of Object.entries(usStates)) {
    patterns.push(name, code);
  }
  return patterns;
}
