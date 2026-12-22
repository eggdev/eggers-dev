import * as Catalog from '@repo/bank/contract/catalog';
import type { CatalogEntry, TechnologyKind } from '@repo/bank/contract/catalog';
import * as Limits from '@repo/bank/contract/limits';

/**
 * The technologies of a project: the key of a name, the catalog entry of a
 * name, the matcher that finds catalog technologies in the text of a
 * project, and the check of the names that a model gives. Nothing here
 * invents a technology: each match quotes the passage of the text it stands
 * in. The studio and the server both read this module.
 */

/** A technology found in the text of a project, with the passage that names it. */
export type TechnologyMatch = {
  readonly key: string;
  readonly name: string;
  /** The kind of a catalog technology, or null for a name the catalog lacks. */
  readonly kind: TechnologyKind | null;
  /** The sentence of the text that names it, cut to `bankLimits.evidence`. */
  readonly evidence: string;
};

/**
 * The key of a technology's name: lower case, with `+` as `p`, `#` as
 * `sharp` and a leading dot as `dot`, and no other mark, so "Next.js",
 * "NextJS" and "next js" share the key `nextjs`, and "C++" is `cpp`. A name
 * with no letter or digit has the key ''.
 */
export function technologyKeyOf(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replaceAll('+', 'p')
    .replaceAll('#', 'sharp')
    .replace(/^\./u, 'dot')
    .replaceAll(/[^\p{L}\p{N}]/gu, '')
    .slice(0, Limits.bankLimits.technology);
}

const terms = (entry: CatalogEntry) => [
  ...(entry.nameMatch === 'none' ? [] : [entry.name]),
  ...Catalog.matchAliasesOf(entry).map((alias) => alias.replace(/^=/u, '')),
];

let index: Map<string, CatalogEntry> | undefined;

/** The catalog by the key of its key, its name and each alias. */
function catalogIndex(): Map<string, CatalogEntry> {
  if (!index) {
    index = new Map();
    for (const entry of Catalog.catalog) {
      for (const term of [entry.key, entry.name, ...terms(entry)]) {
        const key = technologyKeyOf(term);
        if (key !== '' && !index.has(key)) {
          index.set(key, entry);
        }
      }
    }
  }
  return index;
}

/** The catalog entry that a typed name names, by its key, its name or an alias, in any case. */
export function catalogEntryOf(name: string): CatalogEntry | undefined {
  const key = technologyKeyOf(name);
  return key === '' ? undefined : catalogIndex().get(key);
}

/**
 * The key that a stored technology matches by: the catalog key of its name,
 * or of its stored key, else its stored key. A technology typed before the
 * catalog knew it, such as "Model Context Protocol" before MCP, keeps its
 * stored key and ID, and still matches as the catalog entry. The roll-up and
 * the fit rating count by this key, so the old entry and a new one on one
 * project count once.
 */
export const matchKeyOf = (technology: { readonly key: string; readonly name: string }) =>
  catalogEntryOf(technology.name)?.key ?? catalogEntryOf(technology.key)?.key ?? technology.key;

/**
 * The technology that the owner typed: the catalog entry it names, or the
 * name as typed with its own key. Undefined for a name with no letter or
 * digit.
 */
export function technologyOf(
  typed: string,
):
  | { readonly key: string; readonly name: string; readonly kind: TechnologyKind | null }
  | undefined {
  const entry = catalogEntryOf(typed);
  if (entry) {
    return { key: entry.key, name: entry.name, kind: entry.kind };
  }
  const name = typed.trim().replaceAll(/\s+/gu, ' ').slice(0, Limits.bankLimits.technology).trim();
  const key = technologyKeyOf(name);
  return key === '' ? undefined : { key, name, kind: null };
}

/** The kind of a technology by its key, or null when the catalog lacks it. */
export function kindOf(key: string): TechnologyKind | null {
  return Catalog.catalog.find((entry) => entry.key === key)?.kind ?? null;
}

/**
 * The catalog entries that start with what the owner typed, the best first:
 * a name that starts with it, then an alias that does, then a name or an
 * alias that holds it. `taken` holds the keys that the project has already.
 */
export function catalogMatches(
  typed: string,
  taken: ReadonlySet<string> = new Set(),
  limit = 6,
): ReadonlyArray<CatalogEntry> {
  const query = typed.trim().toLowerCase();
  if (query === '') {
    return [];
  }
  const rank = (entry: CatalogEntry) => {
    const name = entry.name.toLowerCase();
    const aliases = Catalog.matchAliasesOf(entry).map((alias) =>
      alias.replace(/^=/u, '').toLowerCase(),
    );
    if (name.startsWith(query)) {
      return 0;
    }
    if (aliases.some((alias) => alias.startsWith(query))) {
      return 1;
    }
    return name.includes(query) || aliases.some((alias) => alias.includes(query)) ? 2 : 3;
  };
  return Catalog.catalog
    .filter((entry) => !taken.has(entry.key))
    .map((entry) => ({ entry, rank: rank(entry) }))
    .filter((item) => item.rank < 3)
    .toSorted((a, b) => a.rank - b.rank || a.entry.name.localeCompare(b.entry.name))
    .slice(0, limit)
    .map((item) => item.entry);
}

const escape = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

/**
 * A term on word boundaries: no letter, digit or `_` touches it, and no dot
 * that joins it to a word, so "js" does not match in "Node.js" and "Java"
 * does not match in "JavaScript".
 */
function termPattern(term: string, exactCase: boolean): RegExp {
  return new RegExp(
    String.raw`(?<![\p{L}\p{N}_]|[\p{L}\p{N}]\.)${escape(term)}(?![\p{L}\p{N}_]|\.[\p{L}\p{N}])`,
    exactCase ? 'gu' : 'giu',
  );
}

type TermMatcher = {
  readonly term: string;
  readonly lower: string;
  readonly exact: boolean;
  pattern: RegExp | undefined;
};

type Matcher = { readonly entry: CatalogEntry; readonly terms: ReadonlyArray<TermMatcher> };

function toTermMatcher(alias: string, context?: RegExp): TermMatcher {
  const exact = alias.startsWith('=');
  const term = alias.replace(/^=/u, '');
  return {
    term,
    lower: term.toLowerCase(),
    exact,
    pattern: exact && context ? context : undefined,
  };
}

let matchers: ReadonlyArray<Matcher> | undefined;

/** The lazy matchers of each entry: an exact term keeps its case, and stands in its context if it has one. */
function catalogMatchers(): ReadonlyArray<Matcher> {
  matchers ??= Catalog.catalog.map((entry) => {
    const name = entry.nameMatch === 'none' ? [] : [(entry.nameMatch ? '=' : '') + entry.name];
    const termMatchers = [...name, ...Catalog.matchAliasesOf(entry)].map((alias) =>
      toTermMatcher(alias, entry.context),
    );
    return { entry, terms: termMatchers };
  });
  return matchers;
}

/** Where a sentence ends: a stop with a space or the end after it, or a new line. */
const sentenceEnd = /[.!?](?=\s|$)|\n/gu;

/**
 * The sentence of a text around one match, cut to `bankLimits.evidence`
 * with an ellipsis on a cut side.
 */
export function passageAround(text: string, start: number, end: number): string {
  let from = 0;
  let to = text.length;
  for (const stop of text.matchAll(sentenceEnd)) {
    if (stop.index < start) {
      from = stop.index + 1;
    } else if (stop.index >= end) {
      to = stop.index + (stop[0] === '\n' ? 0 : 1);
      break;
    }
  }
  const room = Limits.bankLimits.evidence - 2;
  if (to - from > room) {
    const middle = Math.round((start + end) / 2);
    from = Math.max(from, Math.min(middle - Math.floor(room / 2), to - room));
    to = Math.min(to, from + room);
  }
  const cutBefore = from > 0 && !/[.!?\n]\s*$/u.test(text.slice(0, from));
  const cutAfter = to < text.length && !/^[\s.!?]*(\n|$)/u.test(text.slice(to, to + 2));
  const body = text.slice(from, to).trim();
  return `${cutBefore ? '…' : ''}${body}${cutAfter && !/[.!?]$/u.test(body) ? '…' : ''}`;
}

/** One place where a pattern matched: the text, and the span in it. */
type Hit = {
  readonly key: string;
  readonly text: number;
  readonly start: number;
  readonly end: number;
};

type HitWithMatch = Hit & { readonly found: string };

/** Each place where any of the terms matches in the texts, skipping terms absent as substrings. */
function hitsOfTerms(
  key: string,
  texts: ReadonlyArray<string>,
  lowers: ReadonlyArray<string>,
  termMatchers: ReadonlyArray<TermMatcher>,
): HitWithMatch[] {
  const hits: HitWithMatch[] = [];
  for (let text = 0; text < texts.length; text += 1) {
    const value = texts[text] ?? '';
    const lower = lowers[text] ?? '';
    for (const spec of termMatchers) {
      if (spec.exact ? !value.includes(spec.term) : !lower.includes(spec.lower)) {
        continue;
      }
      spec.pattern ??= termPattern(spec.term, spec.exact);
      for (const found of value.matchAll(spec.pattern)) {
        hits.push({
          key,
          text,
          start: found.index,
          end: found.index + found[0].length,
          found: found[0],
        });
      }
    }
  }
  return hits;
}

/**
 * Whether a hit stands inside a longer name of another technology, after
 * its first word, as "JS" stands in "Next JS" and "TS" in "Effect TS". A
 * name at the start of a longer one still counts, as "AWS" does in "AWS
 * Lambda".
 */
const insideAnother = (hit: Hit, byText: ReadonlyMap<number, ReadonlyArray<Hit>>) =>
  (byText.get(hit.text) ?? []).some(
    (other) => other.key !== hit.key && other.start < hit.start && hit.end <= other.end,
  );

type CatalogHits = {
  readonly lowers: ReadonlyArray<string>;
  readonly byKey: ReadonlyMap<string, ReadonlyArray<HitWithMatch>>;
  readonly byText: ReadonlyMap<number, ReadonlyArray<Hit>>;
};

let catalogHitsMemo:
  | { readonly texts: ReadonlyArray<string>; readonly result: CatalogHits }
  | undefined;

/** The hits of every catalog technology in the texts, kept for the last texts read. */
function catalogHits(texts: ReadonlyArray<string>): CatalogHits {
  if (catalogHitsMemo?.texts !== texts) {
    const lowers = texts.map((text) => text.toLowerCase());
    const byKey = new Map<string, HitWithMatch[]>();
    const byText = new Map<number, Hit[]>();
    for (const { entry, terms: termMatchers } of catalogMatchers()) {
      const hits = hitsOfTerms(entry.key, texts, lowers, termMatchers);
      if (hits.length === 0) {
        continue;
      }
      byKey.set(entry.key, hits);
      for (const hit of hits) {
        const list = byText.get(hit.text);
        if (list) {
          list.push(hit);
        } else {
          byText.set(hit.text, [hit]);
        }
      }
    }
    catalogHitsMemo = { texts, result: { lowers, byKey, byText } };
  }
  return catalogHitsMemo.result;
}

/** The first hit of these matches that stands on its own, with its passage. */
function firstPassageFromHits(
  texts: ReadonlyArray<string>,
  hits: ReadonlyArray<HitWithMatch>,
  byText: ReadonlyMap<number, ReadonlyArray<Hit>>,
) {
  const first = hits
    .filter((hit) => !insideAnother(hit, byText))
    .toSorted((a, b) => a.text - b.text || a.start - b.start)[0];
  if (!first) {
    return null;
  }
  const passage = passageAround(texts[first.text] ?? '', first.start, first.end);
  return { passage, found: first.found, at: first.text * 1_000_000 + first.start };
}

/**
 * Pass 1: each catalog technology that the texts name, in the order the
 * texts name them first, with the passage of its first mention. The texts
 * are the parts of one project and its facts, each one apart, so no passage
 * runs from one part into the next.
 */
export function findTechnologies(texts: ReadonlyArray<string>): ReadonlyArray<TechnologyMatch> {
  const { byKey, byText } = catalogHits(texts);
  const found: (TechnologyMatch & { readonly at: number })[] = [];
  for (const { entry } of catalogMatchers()) {
    const hits = byKey.get(entry.key);
    if (!hits) {
      continue;
    }
    const first = firstPassageFromHits(texts, hits, byText);
    if (first) {
      found.push({
        key: entry.key,
        name: entry.name,
        kind: entry.kind,
        evidence: first.passage,
        at: first.at,
      });
    }
  }
  return found.toSorted((a, b) => a.at - b.at).map(({ at: _at, ...match }) => match);
}

/**
 * Pass 2: the names that a model gave, kept only where the texts hold them.
 * A catalog name counts when the name or an alias of its entry stands in the
 * texts, in any case, or in its case for an exact alias. The context of a
 * word such as "Go" is left to the model. A name the catalog lacks counts
 * when it stands in the texts as written, in any case, on word boundaries,
 * and it keeps the spelling of the texts. A name inside a longer catalog
 * name counts in neither case. Each kept name quotes its passage.
 */
export function checkedNames(
  names: ReadonlyArray<string>,
  texts: ReadonlyArray<string>,
): ReadonlyArray<TechnologyMatch> {
  const { lowers, byText } = catalogHits(texts);
  const kept = new Map<string, TechnologyMatch>();
  for (const said of names) {
    const name = said.trim();
    if (name.length < 2 || name.length > Limits.bankLimits.technology) {
      continue;
    }
    const entry = catalogEntryOf(name);
    if (entry) {
      const named = entry.nameMatch === 'none' ? [] : [(entry.nameMatch ? '=' : '') + entry.name];
      const termMatchers = [...named, ...Catalog.matchAliasesOf(entry)].map((alias) =>
        toTermMatcher(alias),
      );
      const first = firstPassageFromHits(
        texts,
        hitsOfTerms(entry.key, texts, lowers, termMatchers),
        byText,
      );
      if (first && !kept.has(entry.key)) {
        const match = { key: entry.key, name: entry.name, kind: entry.kind };
        kept.set(entry.key, { ...match, evidence: first.passage });
      }
      continue;
    }
    const key = technologyKeyOf(name);
    const hits = hitsOfTerms(key, texts, lowers, [
      { term: name, lower: name.toLowerCase(), exact: false, pattern: undefined },
    ]);
    const first = firstPassageFromHits(texts, hits, byText);
    if (first && key !== '' && !kept.has(key)) {
      kept.set(key, { key, name: first.found, kind: null, evidence: first.passage });
    }
  }
  return [...kept.values()];
}
