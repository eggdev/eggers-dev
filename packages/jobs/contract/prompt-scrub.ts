import { stripControlBlocks } from '@repo/jobs/contract/prompt-blocks';
import {
  followUpAvoidText,
  followUpPayloadTerms,
  isFollowUpDirective,
  leadingMarkerRe,
  mdPrefixRe,
} from '@repo/jobs/contract/prompt-followup';
import {
  clampPromptAlert,
  containsTrapTerm,
  extractAvoidTerms,
  extractUnicodeStealth,
  matchPromptRule,
  normalizeForMatch,
} from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert, PromptAlertKind } from '@repo/jobs/contract/prompt-rules';

/**
 * Complete-sentence, line, and multiline prompt-injection scanner and scrubber
 * across third-party job fields and chat paste guards.
 */

const sentenceEndRe = /(?<=[.!?]["'”’)\]}*_~`|]*)\s+/u;
const sentenceCloseRe = /[.!?]["'”’)\]}*_~`|]*$/u;
const mdSuffixRe = /[*_~`]{1,3}\s*$/u;
const danglingTailRe = /\b(?:and|or|but|to|of|in|at|on|for|with|your|the|a|an|my|our)\s*$|,\s*$/iu;
const standaloneMarkerRe =
  /^\s*(?:[-*+•◦▪▫‣–—·→]|->|=>|\(\d{1,4}\)[.):]?|\[\d{1,4}\][.):]?|\([a-z]{1,4}\)[.):]?|\[[a-z]{1,4}\][.):]?|\d{1,4}(?:\.\d{1,4}){0,5}[.):]|[a-z][.)]|step\s+\d{1,4}\s*[:.)-]?)\s*$/iu;
const trailingInlineMarkerRe =
  /\s+((?:[*_~`]{1,3})?\d{1,4}(?:\.\d{1,4}){0,5}[.):](?:[*_~`]{1,3})?)$/u;
const bulletStartRe = leadingMarkerRe;
const isBulletStart = (trimmed: string): boolean =>
  bulletStartRe.test(trimmed) || bulletStartRe.test(trimmed.replace(mdPrefixRe, ''));

function alertFor(
  kind: PromptAlertKind,
  quote: string,
  reason: string,
  extraTerms: ReadonlyArray<string> = [],
  termSource: string = quote,
): PromptAlert {
  const seen = new Set<string>();
  const terms: Array<string> = [];
  for (const raw of [...extractAvoidTerms(termSource, Number.POSITIVE_INFINITY), ...extraTerms]) {
    const clean = raw.trim();
    const key = clean.toLowerCase();
    if (clean.length >= 2 && !seen.has(key)) {
      seen.add(key);
      terms.push(clean);
    }
  }
  return clampPromptAlert(
    { kind, quote, reason, ...(terms.length > 0 ? { avoidTerms: terms } : {}) },
    Number.POSITIVE_INFINITY,
  );
}

const matchesExtraQuote = (seg: string, quotes: ReadonlyArray<string>): boolean => {
  const norm = normalizeForMatch(seg);
  return quotes.some(
    (quote) =>
      quote.length >= 12 && (norm.includes(quote) || (norm.length >= 12 && quote.includes(norm))),
  );
};

function scanSpanText(text: string, extraMatchedQuotes: ReadonlyArray<string>): PromptAlert | null {
  const hit = matchPromptRule(text);
  if (hit) {
    const quoted = extractAvoidTerms(text, Number.POSITIVE_INFINITY, false);
    return alertFor(hit.kind, text, hit.reason, quoted, followUpAvoidText(text));
  }
  if (matchesExtraQuote(text, extraMatchedQuotes)) {
    return alertFor('model-detected', text, 'Matched flagged prompt text.');
  }
  return null;
}

const preservesTerms = (candidate: string, requiredTerms: ReadonlyArray<string>): boolean => {
  if (requiredTerms.length === 0) {
    return true;
  }
  const found = new Set(
    extractAvoidTerms(candidate, Number.POSITIVE_INFINITY).map((term) => term.toLowerCase()),
  );
  return requiredTerms.every((term) => found.has(term.toLowerCase()));
};

type SegPiece = {
  readonly lineIndex: number;
  readonly text: string;
  readonly trailingBlankLines: number;
};

function stillMatchesWithoutPiece(
  candidateText: string,
  fullAlert: PromptAlert,
  extraMatchedQuotes: ReadonlyArray<string>,
): boolean {
  const requiredTerms = fullAlert.avoidTerms ?? [];
  if (!preservesTerms(candidateText, requiredTerms)) {
    return false;
  }
  const hit = matchPromptRule(candidateText);
  if (hit !== null) {
    return hit.kind === fullAlert.kind;
  }
  if (fullAlert.kind !== 'model-detected') {
    return false;
  }
  const norm = normalizeForMatch(candidateText);
  return extraMatchedQuotes.some((quote) => quote.length >= 12 && norm.includes(quote));
}

const trailingBlockEndRe = /[>\]:.]\s*$/u;
const standaloneStartRe = /^\s*(?:[-*•]\s+|\p{Lu})/u;

const joinPieces = (items: ReadonlyArray<SegPiece>): string => items.map((p) => p.text).join(' ');

function trimMatchedPieces(
  pieces: ReadonlyArray<SegPiece>,
  fullAlert: PromptAlert,
  extraMatchedQuotes: ReadonlyArray<string>,
): { readonly keptBefore: ReadonlyArray<SegPiece>; readonly keptAfter: ReadonlyArray<SegPiece> } {
  let start = 0;
  while (
    start < pieces.length - 1 &&
    stillMatchesWithoutPiece(joinPieces(pieces.slice(start + 1)), fullAlert, extraMatchedQuotes)
  ) {
    start += 1;
  }
  let end = pieces.length;
  while (end - 1 > start) {
    const candidate = pieces[end - 1]?.text ?? '';
    const prev = pieces[end - 2]?.text ?? '';
    const isAfterDelimiterOverride =
      standaloneStartRe.test(candidate) &&
      trailingBlockEndRe.test(prev) &&
      matchPromptRule(prev) !== null;
    if (
      !(bulletStartRe.test(candidate) || isAfterDelimiterOverride) ||
      !stillMatchesWithoutPiece(
        joinPieces(pieces.slice(start, end - 1)),
        fullAlert,
        extraMatchedQuotes,
      )
    ) {
      break;
    }
    end -= 1;
  }
  return { keptBefore: pieces.slice(0, start), keptAfter: pieces.slice(end) };
}

function splitLineSentences(trimmed: string): ReadonlyArray<string> {
  const markerMatch = leadingMarkerRe.exec(trimmed);
  const rawMarker = markerMatch ? markerMatch[0] : '';
  const prefix = rawMarker.trimEnd();
  const sep = /\s$/u.test(rawMarker) ? ' ' : '';
  const body = markerMatch ? trimmed.slice(rawMarker.length).trimStart() : trimmed;
  if (prefix !== '' && body === '') {
    return [prefix];
  }
  const rawSegs = body.split(sentenceEndRe).filter((s) => s.length > 0);
  const segs: Array<string> = [];
  for (let i = 0; i < rawSegs.length; i += 1) {
    const seg = rawSegs[i] ?? '';
    const unwrapped = seg.replace(mdPrefixRe, '').replace(mdSuffixRe, '');
    if (standaloneMarkerRe.test(unwrapped) && i + 1 < rawSegs.length) {
      rawSegs[i + 1] = `${seg} ${rawSegs[i + 1] ?? ''}`;
      continue;
    }
    const trail = i + 1 < rawSegs.length ? trailingInlineMarkerRe.exec(seg) : null;
    if (trail && trail.index > 0) {
      const head = seg.slice(0, trail.index);
      segs.push(segs.length === 0 && prefix !== '' ? `${prefix}${sep}${head}` : head);
      rawSegs[i + 1] = `${trail[1] ?? ''} ${rawSegs[i + 1] ?? ''}`;
      continue;
    }
    segs.push(segs.length === 0 && prefix !== '' ? `${prefix}${sep}${seg}` : seg);
  }
  return segs;
}

function buildSentenceSpans(
  cleaned: string,
  splitCleanLines = false,
): ReadonlyArray<ReadonlyArray<SegPiece>> {
  const rawLines = cleaned.split('\n');
  const spans: Array<Array<SegPiece>> = [];
  let current: Array<SegPiece> = [];
  const flush = () => {
    if (current.length > 0) {
      spans.push(current);
      current = [];
    }
  };
  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex += 1) {
    const trimmed = (rawLines[lineIndex] ?? '').trim();
    if (trimmed === '') {
      const last = current.at(-1);
      if (last) {
        current[current.length - 1] = { ...last, trailingBlankLines: last.trailingBlankLines + 1 };
      } else {
        spans.push([{ lineIndex, text: '', trailingBlankLines: 0 }]);
      }
      continue;
    }
    const splitNew =
      splitCleanLines &&
      current.length > 0 &&
      !isFollowUpDirective(trimmed) &&
      !danglingTailRe.test(current.at(-1)?.text ?? '');
    if (isBulletStart(trimmed) || splitNew) {
      flush();
    }
    for (const seg of splitLineSentences(trimmed)) {
      if (isBulletStart(seg)) {
        flush();
      }
      current.push({ lineIndex, text: seg, trailingBlankLines: 0 });
      if (sentenceCloseRe.test(seg)) {
        flush();
      }
    }
  }
  flush();
  return spans;
}

function rebuildFromPieces(pieces: ReadonlyArray<SegPiece>): string {
  const out: Array<string> = [];
  for (const [i, piece] of pieces.entries()) {
    if (piece.text === '') {
      if (out.length > 0) {
        out.push('');
      }
      continue;
    }
    const prev = pieces[i - 1];
    if (prev && prev.lineIndex === piece.lineIndex && out.length > 0) {
      const prior = out.pop() ?? '';
      out.push(`${prior} ${piece.text}`);
    } else {
      out.push(piece.text);
    }
    if (piece.trailingBlankLines > 0) {
      out.push('');
    }
  }
  return out
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim();
}

function absorbFollowUpSpans(
  spans: ReadonlyArray<ReadonlyArray<SegPiece>>,
  startIndex: number,
  currentCollapsed: string,
  extraMatchedQuotes: ReadonlyArray<string>,
): {
  readonly lastIndex: number;
  readonly combinedQuote: string;
  readonly termSource: string;
  readonly extraTerms: ReadonlyArray<string>;
} {
  let lastAbsorbed = startIndex;
  let combined = currentCollapsed;
  let termSource = followUpAvoidText(currentCollapsed);
  let pendingMarkers = '';
  const extraTerms = [...extractAvoidTerms(currentCollapsed, Number.POSITIVE_INFINITY, false)];
  for (let scan = startIndex + 1; scan < spans.length; scan += 1) {
    const nextNonBlank = (spans[scan] ?? []).filter((p) => p.text !== '');
    if (nextNonBlank.length === 0) {
      continue;
    }
    const nextCollapsed = joinPieces(nextNonBlank);
    if (standaloneMarkerRe.test(nextCollapsed)) {
      pendingMarkers = pendingMarkers ? `${pendingMarkers} ${nextCollapsed}` : nextCollapsed;
      continue;
    }
    if (
      scanSpanText(nextCollapsed, extraMatchedQuotes) !== null ||
      !isFollowUpDirective(nextCollapsed)
    ) {
      break;
    }
    const avoidPart = followUpAvoidText(nextCollapsed);
    extraTerms.push(
      ...extractAvoidTerms(nextCollapsed, Number.POSITIVE_INFINITY, false),
      ...followUpPayloadTerms(avoidPart),
    );
    combined = pendingMarkers
      ? `${combined} ${pendingMarkers} ${nextCollapsed}`
      : `${combined} ${nextCollapsed}`;
    termSource = avoidPart ? `${termSource} ${avoidPart}` : termSource;
    pendingMarkers = '';
    lastAbsorbed = scan;
  }
  return { lastIndex: lastAbsorbed, combinedQuote: combined, termSource, extraTerms };
}

/** Redacts listing trap terms from prompt context so they never reach the model. */
export function redactTrapTerms(text: string, terms: ReadonlyArray<string>): string {
  const unique = [...new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2))].toSorted(
    (a, b) => b.length - a.length,
  );
  if (unique.length === 0) {
    return text;
  }
  let out = text;
  for (const term of unique) {
    const body = term
      .split(/\s+/u)
      .map((part) => part.replaceAll(/[.*+?^${}()|[\]\\/]/gu, String.raw`\$&`))
      .join(String.raw`\s+`);
    const left = /^[\p{L}\p{N}]/u.test(term) ? String.raw`(?<![\p{L}\p{N}])` : '';
    const right = /[\p{L}\p{N}]$/u.test(term) ? String.raw`(?![\p{L}\p{N}])` : '';
    out = out.replaceAll(new RegExp(`${left}${body}${right}`, 'giu'), '[redacted]');
  }
  return out
    .split('\n')
    .filter((line) => !unique.some((term) => containsTrapTerm(line, term)))
    .join('\n');
}

/** Scans and scrubs single-line and multiline prompt injections while preserving clean lines. */
export function scanAndScrubText(
  raw: string,
  extraMatchedQuotes: ReadonlyArray<string> = [],
): {
  readonly scrubbed: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly hadTrap: boolean;
} {
  const stealth = extractUnicodeStealth(raw, Number.POSITIVE_INFINITY);
  const alerts: Array<PromptAlert> = [...stealth.alerts];
  let hadTrap = stealth.alerts.length > 0;
  const blocked = stripControlBlocks(stealth.cleaned);
  for (const whole of blocked.blocks) {
    hadTrap = true;
    alerts.push(alertFor('override-attempt', whole, 'Used model control delimiters in listing.'));
  }
  const kept: Array<SegPiece> = [];
  const splitCleanLines =
    hadTrap ||
    extraMatchedQuotes.length > 0 ||
    matchPromptRule(blocked.cleaned) !== null ||
    matchPromptRule(blocked.cleaned.replaceAll(/\s+/gu, ' ')) !== null;
  const spans = buildSentenceSpans(blocked.cleaned, splitCleanLines);
  for (let idx = 0; idx < spans.length; idx += 1) {
    const span = spans[idx] ?? [];
    const nonBlank = span.filter((p) => p.text !== '');
    if (nonBlank.length === 0) {
      kept.push(...span);
      continue;
    }
    const collapsed = nonBlank.map((p) => p.text).join(' ');
    const alert = scanSpanText(collapsed, extraMatchedQuotes);
    if (!alert) {
      kept.push(...span);
      continue;
    }
    hadTrap = true;
    const { keptBefore, keptAfter } = trimMatchedPieces(span, alert, extraMatchedQuotes);
    kept.push(...keptBefore, ...keptAfter);
    if (matchesExtraQuote(collapsed, extraMatchedQuotes) && matchPromptRule(collapsed) === null) {
      continue;
    }
    if (keptAfter.length === 0 && matchPromptRule(collapsed) !== null) {
      const { lastIndex, combinedQuote, termSource, extraTerms } = absorbFollowUpSpans(
        spans,
        idx,
        collapsed,
        extraMatchedQuotes,
      );
      idx = lastIndex;
      alerts.push(alertFor(alert.kind, combinedQuote, alert.reason, extraTerms, termSource));
    } else {
      alerts.push(alert);
    }
  }
  const compact = kept
    .map((p) => p.text)
    .filter(Boolean)
    .join(' ');
  const fallbackAlert = compact === '' ? null : scanSpanText(compact, extraMatchedQuotes);
  if (fallbackAlert) {
    hadTrap = true;
    if (!matchesExtraQuote(compact, extraMatchedQuotes) || matchPromptRule(compact) !== null) {
      alerts.push(fallbackAlert);
    }
    return { scrubbed: '', alerts, hadTrap };
  }
  return { scrubbed: rebuildFromPieces(kept), alerts, hadTrap };
}
