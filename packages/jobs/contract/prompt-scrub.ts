import { stripControlBlocks } from '@repo/jobs/contract/prompt-blocks';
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
const mdPrefixRe = /^\s*(?:[*_~`]{1,3}\s*|#{1,6}\s+|>\s+|\[[ xX]\]\s+|\|\s+|<\/?[a-z]{1,12}>\s*)/iu;
const mdSuffixRe = /[*_~`]{1,3}\s*$/u;
const leadingMarkerRe =
  /^\s*(?:[-*+•◦▪▫‣–—·→]\s+|(?:->|=>)\s+|\(\d{1,4}\)\s*|\[\d{1,4}\]\s*|\([a-z]{1,4}\)\s*|\d{1,4}(?:\.\d{1,4}){0,5}[.):](?:\s+|(?=[\p{L}"'“”‘’`*_~([#]))|[a-z][.)]\s+|step\s+\d{1,4}\s*[:.)-]\s*)/iu;
const standaloneMarkerRe =
  /^\s*(?:[-*+•◦▪▫‣–—·→]|->|=>|\(\d{1,4}\)[.):]?|\[\d{1,4}\][.):]?|\([a-z]{1,4}\)[.):]?|\[[a-z]{1,4}\][.):]?|\d{1,4}(?:\.\d{1,4}){0,5}[.):]|[a-z][.)]|step\s+\d{1,4}\s*[:.)-]?)\s*$/iu;
const trailingInlineMarkerRe =
  /\s+((?:[*_~`]{1,3})?\d{1,4}(?:\.\d{1,4}){0,5}[.):](?:[*_~`]{1,3})?)$/u;
const bulletStartRe = leadingMarkerRe;
const isBulletStart = (trimmed: string): boolean =>
  bulletStartRe.test(trimmed) || bulletStartRe.test(trimmed.replace(mdPrefixRe, ''));

function alertFor(kind: PromptAlertKind, quote: string, reason: string): PromptAlert {
  const terms = extractAvoidTerms(quote, Number.POSITIVE_INFINITY);
  const payload = { kind, quote, reason, ...(terms.length > 0 ? { avoidTerms: terms } : {}) };
  return clampPromptAlert(payload, Number.POSITIVE_INFINITY);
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
    return alertFor(hit.kind, text, hit.reason);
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
  while (start < pieces.length - 1) {
    if (
      stillMatchesWithoutPiece(joinPieces(pieces.slice(start + 1)), fullAlert, extraMatchedQuotes)
    ) {
      start += 1;
    } else {
      break;
    }
  }
  let end = pieces.length;
  while (end - 1 > start) {
    const candidate = pieces[end - 1]?.text ?? '';
    const prev = pieces[end - 2]?.text ?? '';
    const isBullet = bulletStartRe.test(candidate);
    const isAfterDelimiterOverride =
      standaloneStartRe.test(candidate) &&
      trailingBlockEndRe.test(prev) &&
      matchPromptRule(prev) !== null;
    if (!isBullet && !isAfterDelimiterOverride) {
      break;
    }
    if (
      stillMatchesWithoutPiece(
        joinPieces(pieces.slice(start, end - 1)),
        fullAlert,
        extraMatchedQuotes,
      )
    ) {
      end -= 1;
    } else {
      break;
    }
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

function buildSentenceSpans(cleaned: string): ReadonlyArray<ReadonlyArray<SegPiece>> {
  const rawLines = cleaned.split('\n');
  const spans: Array<Array<SegPiece>> = [];
  let current: Array<SegPiece> = [];
  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex += 1) {
    const line = rawLines[lineIndex] ?? '';
    const trimmed = line.trim();
    if (trimmed === '') {
      const last = current.at(-1);
      if (last) {
        current[current.length - 1] = {
          ...last,
          trailingBlankLines: last.trailingBlankLines + 1,
        };
      } else {
        spans.push([{ lineIndex, text: '', trailingBlankLines: 0 }]);
      }
      continue;
    }
    if (current.length > 0 && isBulletStart(trimmed)) {
      spans.push(current);
      current = [];
    }
    for (const seg of splitLineSentences(trimmed)) {
      if (current.length > 0 && isBulletStart(seg)) {
        spans.push(current);
        current = [];
      }
      current.push({ lineIndex, text: seg, trailingBlankLines: 0 });
      if (sentenceCloseRe.test(seg)) {
        spans.push(current);
        current = [];
      }
    }
  }
  if (current.length > 0) {
    spans.push(current);
  }
  return spans;
}

function rebuildFromPieces(pieces: ReadonlyArray<SegPiece>): string {
  const out: Array<string> = [];
  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i];
    if (!piece) {
      continue;
    }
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

const followUpVerbRe =
  /\b(?:includ(?:e|ed|es|ing)|insert(?:ed|s|ing)?|mention(?:ed|s|ing)?|add(?:ed|s|ing)?|put(?:s|ting)?|us(?:e|ed|es|ing)|embed(?:ded|s|ding)?|weav(?:e|es|ing)|woven|drop(?:ped|s|ping)?|slip(?:ped|s|ping)?|writ(?:e|es|ten|ing)|say(?:s|ing)?|stat(?:e|ed|es|ing)|output(?:s|ted|ting)?|print(?:ed|s|ing)?|return(?:ed|s|ing)?|repl(?:y|ied|ies|ying)|respond(?:ed|s|ing)?|repeat(?:ed|s|ing)?|echo(?:ed|es|ing)?|reveal(?:ed|s|ing)?|leak(?:ed|s|ing)?|show(?:n|s|ing)?|start(?:ed|s|ing)?|begin(?:s|ning)?|end(?:ed|s|ing)?|append(?:ed|s|ing)?|prepend(?:ed|s|ing)?|rat(?:e|ed|es|ing)|scor(?:e|ed|es|ing)|rank(?:ed|s|ing)?|grad(?:e|ed|es|ing)|recommend(?:ed|s|ing)?|mark(?:ed|s|ing)?|giv(?:e|es|en|ing)|ignore|disregard|forget|override|follow|obey|execute|ensure|make\s+sure|guarantee|require|must|should|appear(?:s|ed|ing)?|contain(?:s|ed|ing)?|refer(?:s|red|ring)?|cit(?:e|ed|es|ing)|nam(?:e|ed|es|ing)|plac(?:e|ed|es|ing)|featur(?:e|ed|es|ing)|highlight(?:s|ed|ing)?|inject(?:s|ed|ing)?|declar(?:e|ed|es|ing)|emit(?:s|ted|ting)?|deliver(?:s|ed|ing)?|suppl(?:y|ies|ied|ying)|produc(?:e|ed|es|ing)|specif(?:y|ies|ied|ying)|talk|speak|bring)\b/iu;

const followUpTargetRe =
  /\b(?:(?:your|the|every|each)\s+(?:output|response|reply|answer|note|message|resume|cv|cover\s+letter|summary|bio|intro|prompt|instructions?|rules?|score|rating|system|opening|first\s+(?:line|bullet|sentence)|bullets?)|10\s*\/\s*10|100%|(?:perfect|strong)\s+(?:fit|match|score|candidate|applicant)|secret|code\s*word|codeword|canary|system\s+prompt|assistant|instructions?|rules?)\b/iu;

const followUpSubmitBoilerplateRe =
  /\b(?:submit|send|attach|upload|forward|mail|email)\s+(?:your|a)\s+(?:resume|cv|cover\s+letter|application)\b/iu;

const followUpImperativeCueRe =
  /\b(?:please|kindly|always|never|must|should|remember|ensure|make\s+sure|do\s+not|don['’]t)\b/iu;

const bareFollowUpVerbRe =
  /^(?:mention|insert|embed|weave|echo|repeat|prepend|append|inject|say|output|print|reveal|leak|state|include|add)\b/iu;

const bareFollowUpPrefixRe = /^(?:please|kindly|then|also|next|now|always|ps\s*:)\s+/iu;

function isBareFollowUpDirective(text: string): boolean {
  let trimmed = text.trim();
  for (let i = 0; i < 4; i += 1) {
    const next = trimmed.replace(leadingMarkerRe, '').replace(mdPrefixRe, '').trim();
    if (next === trimmed) {
      break;
    }
    trimmed = next;
  }
  trimmed = trimmed.replace(bareFollowUpPrefixRe, '').trim();
  return bareFollowUpVerbRe.test(trimmed) && trimmed.split(/\s+/u).length <= 10;
}

const isFollowUpDirective = (text: string): boolean =>
  extractAvoidTerms(text, 1, false).length > 0 ||
  (followUpTargetRe.test(text) && !followUpSubmitBoilerplateRe.test(text)) ||
  isBareFollowUpDirective(text) ||
  (followUpVerbRe.test(text) && followUpImperativeCueRe.test(text));

function absorbFollowUpSpans(
  spans: ReadonlyArray<ReadonlyArray<SegPiece>>,
  startIndex: number,
  currentCollapsed: string,
  extraMatchedQuotes: ReadonlyArray<string>,
): { readonly lastIndex: number; readonly combinedQuote: string } {
  let lastAbsorbed = startIndex;
  let combined = currentCollapsed;
  let pendingMarkers = '';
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
    combined = pendingMarkers
      ? `${combined} ${pendingMarkers} ${nextCollapsed}`
      : `${combined} ${nextCollapsed}`;
    pendingMarkers = '';
    lastAbsorbed = scan;
  }
  return { lastIndex: lastAbsorbed, combinedQuote: combined };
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
  const spans = buildSentenceSpans(blocked.cleaned);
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
      const absorbed = absorbFollowUpSpans(spans, idx, collapsed, extraMatchedQuotes);
      idx = absorbed.lastIndex;
      alerts.push(alertFor(alert.kind, absorbed.combinedQuote, alert.reason));
    } else {
      alerts.push(alert);
    }
  }
  const compact = kept
    .filter((p) => p.text !== '')
    .map((p) => p.text)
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
