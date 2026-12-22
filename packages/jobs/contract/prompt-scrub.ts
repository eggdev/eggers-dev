import { stripControlBlocks } from '@repo/jobs/contract/prompt-blocks';
import * as PromptFollowup from '@repo/jobs/contract/prompt-followup';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert, PromptAlertKind } from '@repo/jobs/contract/prompt-rules';

/** Scans and scrubs single-line and multiline prompt injections while preserving clean lines. */

const sentenceEndRe = /(?<=[.!?]["'”’)\]}*_~`|]{0,6})\s+/u;
const sentenceCloseRe = /[.!?]["'”’)\]}*_~`|]*$/u;
const mdSuffixRe = /[*_~`]{1,3}\s*$/u;
const danglingTailRe = /\b(?:and|or|but|to|of|in|at|on|for|with|your|the|a|an|my|our)\s*$/iu;
const standaloneMarkerRe =
  /^\s*(?:[-*+•◦▪▫‣–—·→]|->|=>|\(\d{1,4}\)[.):]?|\[\d{1,4}\][.):]?|\([a-z]{1,4}\)[.):]?|\[[a-z]{1,4}\][.):]?|\d{1,4}(?:\.\d{1,4}){0,5}[.):]|[a-z][.)]|step\s+\d{1,4}(?:\s*[:.)-])?)\s*$/iu;
const trailingInlineMarkerRe =
  /(?<!\s)\s+((?:[*_~`]{1,3})?\d{1,4}(?:\.\d{1,4}){0,5}[.):](?:[*_~`]{1,3})?)$/u;
const bulletStartRe = PromptFollowup.leadingMarkerRe;
const isBulletStart = (trimmed: string): boolean =>
  bulletStartRe.test(trimmed) || bulletStartRe.test(trimmed.replace(PromptFollowup.mdPrefixRe, ''));

const allTerms = Number.POSITIVE_INFINITY;
const alertFor = (
  kind: PromptAlertKind,
  quote: string,
  reason: string,
  extraTerms: ReadonlyArray<string> = [],
  termSource: string = quote,
): PromptAlert =>
  PromptRules.clampPromptAlert(
    {
      kind,
      quote,
      reason,
      avoidTerms: [...PromptRules.extractAvoidTerms(termSource), ...extraTerms],
    },
    allTerms,
  );

const matchesExtraQuote = (seg: string, quotes: ReadonlyArray<string>): boolean => {
  const norm = PromptRules.normalizeForMatch(seg);
  return quotes.some(
    (quote) =>
      quote.length >= 12 && (norm.includes(quote) || (norm.length >= 12 && quote.includes(norm))),
  );
};

function scanSpanText(text: string, extraMatchedQuotes: ReadonlyArray<string>): PromptAlert | null {
  const hit = PromptRules.matchPromptRule(text);
  if (hit) {
    const quoted = PromptRules.extractAvoidTerms(text, allTerms, false);
    return alertFor(hit.kind, text, hit.reason, quoted, PromptFollowup.followUpAvoidText(text));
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
  const found = new Set(PromptRules.extractAvoidTerms(candidate).map((term) => term.toLowerCase()));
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
  const hit = PromptRules.matchPromptRule(candidateText);
  if (hit !== null) {
    return hit.kind === fullAlert.kind;
  }
  if (fullAlert.kind !== 'model-detected') {
    return false;
  }
  const norm = PromptRules.normalizeForMatch(candidateText);
  return extraMatchedQuotes.some((quote) => quote.length >= 12 && norm.includes(quote));
}

const trailingBlockEndRe = /[>\]:.]\s*$/u;
const standaloneStartRe = /^\s*(?:[-*•]\s+|\p{Lu})/u;

const joinPieces = (items: ReadonlyArray<SegPiece>): string => items.map((p) => p.text).join(' ');

function trimMatchedPieces(
  pieces: ReadonlyArray<SegPiece>,
  fullAlert: PromptAlert,
  extraMatchedQuotes: ReadonlyArray<string>,
) {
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
    const isAfterDelimiter =
      standaloneStartRe.test(candidate) &&
      trailingBlockEndRe.test(prev) &&
      PromptRules.matchPromptRule(prev) !== null;
    const prefix = joinPieces(pieces.slice(start, end - 1));
    if (
      !(bulletStartRe.test(candidate) || isAfterDelimiter) ||
      !stillMatchesWithoutPiece(prefix, fullAlert, extraMatchedQuotes)
    ) {
      break;
    }
    end -= 1;
  }
  return { keptBefore: pieces.slice(0, start), keptAfter: pieces.slice(end) };
}

function splitLineSentences(trimmed: string): ReadonlyArray<string> {
  const markerMatch = PromptFollowup.leadingMarkerRe.exec(trimmed);
  const rawMarker = markerMatch ? markerMatch[0] : '';
  const prefix = rawMarker.trimEnd();
  const sep = /\s$/u.test(rawMarker) ? ' ' : '';
  const body = markerMatch ? trimmed.slice(rawMarker.length).trimStart() : trimmed;
  if (prefix !== '' && body === '') {
    return [prefix];
  }
  const rawSegs = body.split(sentenceEndRe).filter((s) => s.length > 0);
  const segs: string[] = [];
  const pushSeg = (s: string) =>
    segs.push(segs.length === 0 && prefix !== '' ? `${prefix}${sep}${s}` : s);
  for (let i = 0; i < rawSegs.length; i += 1) {
    const seg = rawSegs[i] ?? '';
    const unwrapped = seg.replace(PromptFollowup.mdPrefixRe, '').replace(mdSuffixRe, '');
    if (standaloneMarkerRe.test(unwrapped) && i + 1 < rawSegs.length) {
      rawSegs[i + 1] = `${seg} ${rawSegs[i + 1] ?? ''}`;
      continue;
    }
    const trail = i + 1 < rawSegs.length ? trailingInlineMarkerRe.exec(seg) : null;
    if (trail && trail.index > 0) {
      pushSeg(seg.slice(0, trail.index));
      rawSegs[i + 1] = `${trail[1] ?? ''} ${rawSegs[i + 1] ?? ''}`;
      continue;
    }
    pushSeg(seg);
  }
  return segs;
}

function shouldSplitCleanLine(
  current: ReadonlyArray<SegPiece>,
  trimmed: string,
  extraMatchedQuotes: ReadonlyArray<string>,
): boolean {
  if (current.length === 0 || PromptFollowup.isFollowUpDirective(trimmed)) {
    return false;
  }
  const currentText = joinPieces(current);
  return (
    scanSpanText(currentText, extraMatchedQuotes) !== null ||
    PromptFollowup.isFollowUpDirective(currentText) ||
    !danglingTailRe.test(current.at(-1)?.text ?? '')
  );
}

function buildSentenceSpans(
  cleaned: string,
  extraMatchedQuotes: ReadonlyArray<string>,
): ReadonlyArray<ReadonlyArray<SegPiece>> {
  const rawLines = cleaned.split('\n');
  const spans: SegPiece[][] = [];
  let current: SegPiece[] = [];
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
    if (isBulletStart(trimmed) || shouldSplitCleanLine(current, trimmed, extraMatchedQuotes)) {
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
  const out: string[] = [];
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
) {
  let lastAbsorbed = startIndex;
  let combined = currentCollapsed;
  let termSource = PromptFollowup.followUpAvoidText(currentCollapsed);
  let pendingMarkers = '';
  const extraTerms = [...PromptRules.extractAvoidTerms(currentCollapsed, allTerms, false)];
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
      !PromptFollowup.isFollowUpDirective(nextCollapsed)
    ) {
      break;
    }
    const avoidPart = PromptFollowup.followUpAvoidText(nextCollapsed);
    extraTerms.push(
      ...PromptRules.extractAvoidTerms(nextCollapsed, allTerms, false),
      ...PromptFollowup.followUpPayloadTerms(avoidPart),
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
    .filter((line) => !unique.some((term) => PromptRules.containsTrapTerm(line, term)))
    .join('\n');
}

const cleanScrub = (text: string): string =>
  text
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim();

const lineRuleRe = /(?:system|developer)\s+prompt\s*:|###\s*(?:system|instruction|assistant)\b/iu;

/** Scans and scrubs single-line and multiline prompt injections while preserving clean lines. */
export function scanAndScrubText(
  raw: string,
  extraMatchedQuotes: ReadonlyArray<string> = [],
): {
  readonly scrubbed: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly hadTrap: boolean;
} {
  const stealth = PromptRules.extractUnicodeStealth(raw);
  const alerts: PromptAlert[] = [...stealth.alerts];
  let hadTrap = stealth.alerts.length > 0;
  const blocked = stripControlBlocks(stealth.cleaned);
  for (const whole of blocked.blocks) {
    hadTrap = true;
    alerts.push(alertFor('override-attempt', whole, 'Used model control delimiters in listing.'));
  }
  const kept: SegPiece[] = [];
  const collapsedAll = blocked.cleaned.replaceAll(/\s+/gu, ' ').trim();
  const maybeTrap =
    hadTrap ||
    extraMatchedQuotes.length > 0 ||
    (collapsedAll !== '' &&
      (PromptRules.matchPromptRule(collapsedAll) !== null || lineRuleRe.test(blocked.cleaned)));
  if (!maybeTrap) {
    return { scrubbed: cleanScrub(blocked.cleaned), alerts, hadTrap: false };
  }
  const spans = buildSentenceSpans(blocked.cleaned, extraMatchedQuotes);
  for (let idx = 0; idx < spans.length; idx += 1) {
    const span = spans[idx] ?? [];
    const nonBlank = span.filter((p) => p.text !== '');
    if (nonBlank.length === 0) {
      kept.push(...span);
      continue;
    }
    const collapsed = joinPieces(nonBlank);
    const alert = scanSpanText(collapsed, extraMatchedQuotes);
    if (!alert) {
      kept.push(...span);
      continue;
    }
    hadTrap = true;
    const { keptBefore, keptAfter } = trimMatchedPieces(span, alert, extraMatchedQuotes);
    kept.push(...keptBefore, ...keptAfter);
    if (
      matchesExtraQuote(collapsed, extraMatchedQuotes) &&
      PromptRules.matchPromptRule(collapsed) === null
    ) {
      continue;
    }
    if (keptAfter.length === 0 && PromptRules.matchPromptRule(collapsed) !== null) {
      const abs = absorbFollowUpSpans(spans, idx, collapsed, extraMatchedQuotes);
      idx = abs.lastIndex;
      alerts.push(
        alertFor(alert.kind, abs.combinedQuote, alert.reason, abs.extraTerms, abs.termSource),
      );
    } else {
      alerts.push(alert);
    }
  }
  const compact = joinPieces(kept.filter((p) => p.text !== ''));
  const fallbackAlert = compact === '' ? null : scanSpanText(compact, extraMatchedQuotes);
  if (fallbackAlert) {
    hadTrap = true;
    if (
      !matchesExtraQuote(compact, extraMatchedQuotes) ||
      PromptRules.matchPromptRule(compact) !== null
    ) {
      alerts.push(fallbackAlert);
    }
    return { scrubbed: '', alerts, hadTrap };
  }
  return { scrubbed: rebuildFromPieces(kept), alerts, hadTrap };
}
