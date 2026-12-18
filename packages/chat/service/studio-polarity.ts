/**
 * Clause-level polarity analysis and coordinated-list splitting for guided
 * studio interview grounding across turns and preference reversals.
 */

export const chatStopwords = new Set(
  'a an and are as at be been but by can could did do does for from had has have he her his how in into is it its like looking may me might my of on or our per prefer she should that the their them these they this those to want was we were will with would you your'.split(
    ' ',
  ),
);

export function stemChatWord(word: string): string {
  const lower = word.toLowerCase();
  if (lower.length >= 6 && lower.endsWith('ing')) {
    return lower.slice(0, -3);
  }
  if (lower.length >= 5 && lower.endsWith('ed')) {
    return lower.slice(0, -2);
  }
  if (lower.length >= 5 && lower.endsWith('ies')) {
    return `${lower.slice(0, -3)}y`;
  }
  if (lower.length >= 5 && lower.endsWith('es')) {
    return lower.slice(0, -2);
  }
  if (lower.length >= 4 && lower.endsWith('s')) {
    return lower.slice(0, -1);
  }
  return lower;
}

const hardSplitNoCommaRe =
  /[.!?;–—\n]+|\b(?:but|however|though|although|while|whereas|yet)\b|\band\s+(?=(?:i|we|my|our|also|still|instead|only|not|no|never)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|don['’]t|do\s+not|never)\b)|\bor\s+(?=(?:i|we|my|our|not|no|never)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|don['’]t|do\s+not)\b)/iu;

const clauseBreakStartRe =
  /^(?:not|no|never|neither|nor|without|except|rather|instead|i|we|my|our|it|that|this|they|there|actually|only|still|also|want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|oppose\w*|don['’]t|do\s+not)\b/iu;

const coordConjStartRe = /^(?:and|or|nor)\b/iu;

const negListVerbRe =
  /\b(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d)?|dislike(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?)\b|\b(?:don['’]t|do\s+not|never|not)\s+(?:want\w*|prefer\w*|like\w*|love\w*|seek\w*|need\w*|target\w*)\b/iu;

const finiteClauseVerbRe =
  /\b(?:is|are|was|were|will|would|can|could|may|might|should|has|have|had|am|prefer\w*|want\w*|like\w*|love\w*|need\w*|seek\w*|valu\w*)\b/iu;

const negationCueRe =
  /\b(?:no|not|never|neither|nor|without|zero|avoid(?:s|ed|ing)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed)?|skip(?:s|ped)?|oppose(?:s|d)?|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\b/iu;

const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

const trailingCopulaNegRe =
  /\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|should|does|do|did)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:not|never|rarely|hardly|no\s+longer)|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|doesn['’]t|don['’]t|didn['’]t)\b/iu;

const subordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;

const positivePrefVerbRe =
  /\b(?:prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|prioriti[sz](?:e|es|ed|ing)|focus(?:es|ed|ing)?|valu(?:e|es|ed|ing)|target(?:s|ed|ing)?)\b/iu;

function commaGroupEnd(parts: ReadonlyArray<string>, start: number): number {
  const first = parts[start] ?? '';
  const hasNegVerb = negListVerbRe.test(first);
  let groupEnd = start;
  for (let j = start + 1; j < parts.length; j += 1) {
    const next = parts[j] ?? '';
    if (coordConjStartRe.test(next)) {
      const rest = next.replace(coordConjStartRe, '').trim();
      if (!clauseBreakStartRe.test(rest)) {
        return j;
      }
      return groupEnd;
    }
    if (clauseBreakStartRe.test(next)) {
      return groupEnd;
    }
    if (hasNegVerb && !finiteClauseVerbRe.test(next)) {
      groupEnd = j;
    }
  }
  return groupEnd;
}

function splitCommaClauses(hardSeg: string): ReadonlyArray<string> {
  const parts = hardSeg
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length <= 1) {
    return parts;
  }
  const out: Array<string> = [];
  let i = 0;
  while (i < parts.length) {
    const end = commaGroupEnd(parts, i);
    out.push(end > i ? parts.slice(i, end + 1).join(', ') : (parts[i] ?? ''));
    i = end + 1;
  }
  return out;
}

function splitClauses(text: string): ReadonlyArray<string> {
  return text.split(hardSplitNoCommaRe).flatMap((seg) => splitCommaClauses(seg));
}

function hasTrailingNegation(before: string, after: string): boolean {
  const hit = trailingCopulaNegRe.exec(after);
  if (!hit) {
    return false;
  }
  const between = after.slice(0, hit.index);
  if (subordinatorRe.test(between)) {
    return false;
  }
  const words = between.trim().split(/\s+/u).filter(Boolean);
  if (words.length > 8) {
    return false;
  }
  const tailBefore = before.split(/\b(?:and|or)\b/iu).at(-1) ?? before;
  if (positivePrefVerbRe.test(tailBefore) && /\b(?:and|or)\b/iu.test(between)) {
    return false;
  }
  return true;
}

function isNegatedInSegment(seg: string, start: number, end: number): boolean {
  const before = seg.slice(0, start);
  if (negationCueRe.test(before)) {
    return true;
  }
  return hasTrailingNegation(before, seg.slice(end));
}

/** Tracks final positive vs negated stem polarity across chronologically ordered owner turns. */
export function polarityStemsOf(texts: ReadonlyArray<string>): {
  readonly positive: ReadonlySet<string>;
  readonly negated: ReadonlySet<string>;
} {
  const positive = new Set<string>();
  const negated = new Set<string>();
  for (const text of texts) {
    for (const seg of splitClauses(text.toLowerCase())) {
      for (const match of seg.matchAll(/[\p{L}\p{N}]{2,}/gu)) {
        const token = match[0];
        if (chatStopwords.has(token) || negationWordRe.test(token)) {
          continue;
        }
        const stemmed = stemChatWord(token);
        if (isNegatedInSegment(seg, match.index, match.index + token.length)) {
          negated.add(stemmed);
          positive.delete(stemmed);
        } else {
          positive.add(stemmed);
          negated.delete(stemmed);
        }
      }
    }
  }
  return { positive, negated };
}

/** Returns whether `pattern` ends in a non-negated state across chronologically ordered turns. */
export function hasActivePositiveMatch(
  texts: ReadonlyArray<string>,
  pattern: RegExp,
  alsoPositive?: (text: string) => boolean,
): boolean {
  let active = false;
  for (const text of texts) {
    for (const seg of splitClauses(text)) {
      for (const match of seg.matchAll(new RegExp(pattern.source, 'giu'))) {
        active = !isNegatedInSegment(seg, match.index, match.index + match[0].length);
      }
    }
    if (alsoPositive?.(text)) {
      active = true;
    }
  }
  return active;
}
