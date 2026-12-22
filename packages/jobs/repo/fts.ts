/** Turns user-entered text into literal FTS5 prefix tokens, without exposing its query grammar. */
export function ftsTokens(query: string): string[] {
  const terms =
    query
      .slice(0, 500)
      .toLowerCase()
      .match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  return [...new Set(terms)].slice(0, 8).map((term) => `"${term}"*`);
}
