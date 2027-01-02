export const articleWords = new Set(['a', 'an', 'the']);

export const negatedVerbClausePattern =
  /\b(?:instead\s+of|rather\s+than|without|no\s+longer|no|none|not|never|neither|nor|stop|stopped|stopping|avoid|avoided|avoiding|prevent|prevented|preventing|[a-z]+n['’]t)\b/iu;

export const segmentCoordSplit = /,\s*(?:and|or)\b|(?<!\d),(?!\d)|\b(?:and|or)\b/iu;
export const subjectModifierBoundary =
  /(?<!-)\b(?:with|without|across|into|from|for|by|on|in|at|to|as|of|under|below|within|over|above|during|instead|via|through|between|among)\b(?!-)/iu;

export const actionVerbSource =
  'added|architected|architecting|architects|automate|automated|automates|automating|built|builds|building|cover|covering|covers|cut|deliver|delivered|delivering|delivers|designed|developed|directed|drove|eliminate|eliminated|eliminates|eliminating|enabled|enforced|engineered|improved|include|includes|including|index|indexed|indexes|indexing|keep|keeping|keeps|led|made|maintained|managed|notified|notify|notifying|owned|ran|reconcile|reconciled|reconciles|reconciling|reduced|replace|replaced|replaces|replacing|reviewed|rolled|run|running|runs|served|serving|shipped|ships|shipping|supported|unified|unifies|unify|unifying|used|uses|using|writes|writing|wrote';
export const clauseVerbSource = `are|is|${actionVerbSource}`;

export const comparatorNumberPattern =
  /(?:(?:sub-|under\s+|below\s+|within\s+|over\s+|above\s+|[<>]=?\s*))?\d+(?:,\d{3})*(?:\.\d+)?(?:%\+|%|\+|ms|[mMkK]\b)?/giu;
// Match compounds such as “monthly-permits” as well as standalone cadence words.
export const cadenceWordPattern =
  /\b(?:hourly|hour|daily|day|weekly|biweekly|week|monthly|month|quarterly|quarter|yearly|annual|annually|year)\b/giu;
export const actionVerbGlobalPattern = new RegExp(`(?<!-)\\b(${actionVerbSource})\\b(?!-)`, 'giu');

export const clauseVerbPattern = new RegExp(`\\b(?:${clauseVerbSource})\\b`, 'iu');
export const vpCoordSplitPattern = new RegExp(
  `\\b(?:and|or|but|so|while)\\s+(?=(?:${clauseVerbSource})\\b)|,\\s*(?=(?:${clauseVerbSource})\\b)`,
  'giu',
);

export const phraseBreakPattern = new RegExp(
  `[.,;()–—]|(?<!-)\\b(?:and|or|instead|so|of|for|from|into|with|across|by|on|in|at|to|that|which|where|while|during|under|below|within|over|above|was|were|be|been|being|has|have|had|backed|${clauseVerbSource})\\b(?!-)`,
  'iu',
);

export function canonicalizeNumber(raw: string): string {
  const compact = raw.trim().toLowerCase().replaceAll(',', '').replaceAll(/\s+/gu, ' ');
  if (/^(?:sub-|under |below |<(?!=\s*)\s*)/u.test(compact)) {
    return `<${compact.replace(/^(?:sub-|under |below |<\s*)/u, '')}`;
  }
  if (/^(?:within |<=\s*)/u.test(compact)) {
    return `<=${compact.replace(/^(?:within |<=\s*)/u, '')}`;
  }
  if (/^(?:over |above |>)/u.test(compact)) {
    return `${compact.replace(/^(?:over |above |>=\s*|>\s*)/u, '').replace(/\+$/u, '')}+`;
  }
  return compact;
}

export function isActionAt(text: string, position: number): boolean {
  const prev = (text.slice(0, position).match(/[A-Za-z]+(?=\s*$)/u)?.[0] ?? '').toLowerCase();
  return !articleWords.has(prev) && prev !== 'in' && prev !== 'monthly';
}
