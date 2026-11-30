/**
 * What the public page says to search engines when the owner leaves a search
 * field empty, and how much of each text a search result shows. The head of
 * the public page and the preview in the studio form both read this file, so
 * the preview shows what the head sends.
 */

/** The longest description, in characters, that search results usually show. */
export const descriptionLength = 155;

/** The longest title, in characters, that search results usually show in full. */
export const titleLength = 60;

/** The text on one line: each run of white space as one space. */
export const oneLine = (text: string) => text.replaceAll(/\s+/gu, ' ').trim();

/**
 * The text on one line, cut at the end of a word to at most `max`
 * characters, with an ellipsis when it was cut.
 */
export function clipped(text: string, max = descriptionLength): string {
  const line = oneLine(text);
  if (line.length <= max) {
    return line;
  }
  const head = line.slice(0, max);
  const wordEnd = head.lastIndexOf(' ');
  const cut = wordEnd > 0 ? head.slice(0, wordEnd) : head.slice(0, max - 1);
  return `${cut.replace(/[\s,.;:!?-]+$/u, '')}…`;
}

/** The title that the page builds when the owner sets none: "Name · Headline", or the name. */
export function fallbackTitle(profile: { readonly name: string; readonly headline: string }) {
  const name = oneLine(profile.name);
  const headline = oneLine(profile.headline);
  return headline ? `${name} · ${headline}` : name;
}

/**
 * The description that the page builds when the owner sets none: the pitch,
 * or else the headline, on one line and cut to 155 characters. '' when both
 * are empty.
 */
export function fallbackDescription(profile: {
  readonly pitch: string;
  readonly headline: string;
}) {
  return clipped(profile.pitch.trim() || profile.headline);
}
