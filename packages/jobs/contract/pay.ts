/**
 * Reading a yearly USD amount out of a posting's free-text `pay` field, for
 * the jobs page salary filter. Only amounts a board states as USD yearly
 * pay count: a range takes its top, a single amount needs "a year" (or an
 * equivalent yearly word), and hourly/monthly and non-USD pay read as none,
 * so a salary filter never guesses a conversion.
 */

const amountPattern = String.raw`\d{1,3}(?:[,. ]\d{3})+|\d+(?:\.\d+)?\s?[kK]\b|\d{4,7}`;
const yearlyWords =
  /^\s*(?:\/\s*(?:yr|year)|(?:a|per)\s+(?:year|annum)|annual(?:ly)?|yearly|p\.?a\.?)\b/iu;
const otherPeriods =
  /^\s*(?:\/\s*(?:hr|hour|h|mo|month|wk|week|day)|(?:an?|per)\s+(?:hour|month|week|day)|hourly|monthly|weekly|daily)\b/iu;
const usdMarker = /(?:^|\s)(?:US\$|USD|\$)/u;

function amountOf(text: string): number {
  const compact = text.replaceAll(/\s/gu, '');
  if (/[kK]$/u.test(compact)) {
    return Number(compact.slice(0, -1)) * 1000;
  }
  return Number(compact.replaceAll(/[,. ]/gu, ''));
}

/**
 * The top of the yearly USD pay a `pay` field states, or undefined when it
 * states none: no USD marker, no amount, a non-yearly period, or amounts
 * outside a plausible yearly salary.
 */
export function yearlyUsdTopOf(pay: string): number | undefined {
  if (!pay.trim() || !usdMarker.test(pay)) {
    return undefined;
  }
  const range = new RegExp(
    String.raw`(?:US\$|USD|\$)?\s?(${amountPattern})(?:\s*(?:-|–|—|to)\s*(?:US\$|USD|\$)?\s?(${amountPattern}))?`,
    'gu',
  );
  let best: number | undefined;
  for (const match of pay.matchAll(range)) {
    const low = match[1] ?? '';
    const high = match[2];
    const after = pay.slice(match.index + match[0].length, match.index + match[0].length + 30);
    if (otherPeriods.test(after)) {
      continue;
    }
    // A range without a stated period is annual pay; a single amount
    // needs a yearly word in what follows it.
    if (
      !high &&
      !yearlyWords.test(after) &&
      !/\b(?:a year|per year|per annum|annually|yearly)\b/iu.test(after)
    ) {
      continue;
    }
    const amounts = [amountOf(low), ...(high ? [amountOf(high)] : [])];
    if (amounts.some((value) => !Number.isFinite(value) || value < 10_000 || value > 5_000_000)) {
      continue;
    }
    const top = Math.max(...amounts);
    if (best === undefined || top > best) {
      best = top;
    }
  }
  return best;
}
