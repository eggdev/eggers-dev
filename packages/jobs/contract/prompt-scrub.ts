import { stripControlBlocks } from '@repo/jobs/contract/prompt-blocks';
import {
  clampPromptAlert,
  extractAvoidTerms,
  extractUnicodeStealth,
  matchPromptRule,
  normalizeForMatch,
} from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert, PromptAlertKind } from '@repo/jobs/contract/prompt-rules';

/**
 * Single-line, sentence, and sliding-window multiline prompt-injection
 * scanner and scrubber used across listing ingestion and UI paste guards.
 */

const sentenceEndRe = /(?<=[.!?])\s+/u;

export function alertFor(kind: PromptAlertKind, quote: string, reason: string): PromptAlert {
  const terms = extractAvoidTerms(quote, Number.POSITIVE_INFINITY);
  return clampPromptAlert(
    {
      kind,
      quote,
      reason,
      ...(terms.length > 0 ? { avoidTerms: terms } : {}),
    },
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

function scanUnit(
  text: string,
  extraMatchedQuotes: ReadonlyArray<string>,
): {
  readonly kept: ReadonlyArray<string>;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly hadTrap: boolean;
} {
  const segments = text.split(sentenceEndRe).filter((s) => s.length > 0);
  const kept: Array<string> = [];
  const alerts: Array<PromptAlert> = [];
  let hadTrap = false;
  for (const seg of segments) {
    const segMatch = matchPromptRule(seg);
    if (segMatch) {
      hadTrap = true;
      alerts.push(alertFor(segMatch.kind, seg, segMatch.reason));
    } else if (matchesExtraQuote(seg, extraMatchedQuotes)) {
      hadTrap = true;
    } else {
      kept.push(seg);
    }
  }
  if (kept.length === segments.length) {
    const wholeMatch = matchPromptRule(text);
    if (wholeMatch) {
      return {
        kept: [],
        alerts: [alertFor(wholeMatch.kind, text, wholeMatch.reason)],
        hadTrap: true,
      };
    }
    if (matchesExtraQuote(text, extraMatchedQuotes)) {
      return { kept: [], alerts, hadTrap: true };
    }
  }
  return { kept, alerts, hadTrap };
}

function scrubMultilineWindows(
  linesOut: Array<string>,
  extraMatchedQuotes: ReadonlyArray<string>,
  alerts: Array<PromptAlert>,
): boolean {
  let hadTrap = false;
  for (const size of [2, 3, 4]) {
    let changed = true;
    while (changed) {
      changed = false;
      const nonEmptyIndices = linesOut.flatMap((line, idx) => (line.trim() === '' ? [] : [idx]));
      for (let i = 0; i <= nonEmptyIndices.length - size; i += 1) {
        const span = nonEmptyIndices.slice(i, i + size);
        const joined = span.map((idx) => linesOut[idx]?.trim() ?? '').join(' ');
        const hit = scanUnit(joined, extraMatchedQuotes);
        if (!hit.hadTrap) {
          continue;
        }
        hadTrap = true;
        alerts.push(...hit.alerts);
        const replacement = hit.kept.join(' ').trim();
        const first = span[0] ?? 0;
        linesOut[first] = replacement;
        for (const idx of span.slice(1)) {
          linesOut[idx] = '';
        }
        changed = true;
        break;
      }
    }
  }
  return hadTrap;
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
  const linesOut: Array<string> = [];
  for (const line of blocked.cleaned.split('\n')) {
    const unit = scanUnit(line, extraMatchedQuotes);
    if (unit.hadTrap) {
      hadTrap = true;
      alerts.push(...unit.alerts);
    }
    const joined = unit.kept.join(' ').trim();
    if (joined !== '' || line.trim() === '') {
      linesOut.push(joined);
    }
  }
  if (scrubMultilineWindows(linesOut, extraMatchedQuotes, alerts)) {
    hadTrap = true;
  }
  const compact = linesOut.filter((line) => line.trim() !== '').join(' ');
  if (compact !== '') {
    const fullHit = scanUnit(compact, extraMatchedQuotes);
    if (fullHit.hadTrap) {
      hadTrap = true;
      alerts.push(...fullHit.alerts);
      return { scrubbed: fullHit.kept.join(' ').trim(), alerts, hadTrap };
    }
  }
  const scrubbed = linesOut
    .filter((line, idx) => line !== '' || (idx > 0 && idx < linesOut.length - 1))
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim();
  return { scrubbed, alerts, hadTrap };
}
