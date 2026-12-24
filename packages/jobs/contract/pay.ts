/**
 * Reading a yearly USD amount out of a posting's free-text `pay` field, for
 * the jobs page salary filter. Only amounts a board states as USD yearly
 * pay count: a range takes its top, a single amount needs "a year" (or an
 * equivalent yearly word), and hourly/monthly and non-USD pay read as none,
 * so a salary filter never guesses a conversion.
 */

const amountPattern = String.raw`\d{1,3}(?:[, ]\d{3})+(?:\.\d{2})?|\d+(?:\.\d+)?\s?[kK]\b|\d{4,7}(?:\.\d{2})?`;
const yearlyWords =
  /^\s*(?:(?:US\$|USD|\$)?\s*\/\s*(?:yr|year)|(?:a|per)\s+(?:year|annum)|annual(?:ly)?|yearly|p\.?a\.?)\b/iu;
// A period stated after an optional currency marker ("USD a month",
// "USD/yr" handled by yearlyWords), so it cannot hide behind "USD".
const otherPeriods =
  /(?:^|[^\p{L}\p{N}])(?:\/\s*(?:hr|hour|h|mo|month|wk|week|day)|(?:an?|per)\s+(?:hour|month|week|day)|hourly|monthly|weekly|daily)\b/iu;
const usdMarker = /(?:^|[^\p{L}\p{N}])(?:US\$|USD|\$)/u;
// Other currencies named or marked in the field: a "USD"-only reading must
// not take "$120,000 CAD" or "£120,000" as yearly USD pay.
const otherCurrency =
  /(?:^|[^\p{L}\p{N}])(?:CAD|AUD|NZD|SGD|HKD|MXN|GBP|EUR|JPY|INR|BRL|CHF|SEK|NOK|DKK|ZAR|KRW|CNY|PLN|CZK|HUF|ILS|TRY|PHP|THB|MYR|IDR|VND|ARS|CLP|COP|PEN)(?:$|[^\p{L}\p{N}])|(?:CA|NZ|HK|SG|MX|A)\$|£|€|¥/iu;

function amountOf(text: string): number {
  const compact = text.replaceAll(/\s/gu, '');
  if (/[kK]$/u.test(compact)) {
    return Number(compact.slice(0, -1)) * 1000;
  }
  // Thousands separators are commas or spaces; a trailing ".00" is cents.
  return Number(compact.replaceAll(/[, ]/gu, ''));
}

/**
 * The top of the yearly USD pay a `pay` field states, or undefined when it
 * states none: no USD marker, no amount, a non-yearly period, or amounts
 * outside a plausible yearly salary.
 */
export function yearlyUsdTopOf(pay: string): number | undefined {
  if (!pay.trim() || !usdMarker.test(pay) || otherCurrency.test(pay)) {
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
