/**
 * Pure date/time punctuation sanitization and continuation helpers for
 * parenthetical interruption flattening in prep grounding.
 */

const tzExpr =
  '(?:(?:utc|gmt)(?:[+-]\\d{1,2}(?:\\d{2})?)?|est|edt|cst|cdt|mst|mdt|pst|pdt|cet|cest|bst|ist|jst|kst|aest|aedt|acst|awst|nzst|nzdt|sgt|hkt|ast|adt|akst|akdt|hst|wat|cat|eat|wet|west|eet|eest|(?:eastern|central|mountain|pacific|atlantic|greenwich|universal|coordinated\\s+universal)(?:\\s+(?:standard|daylight|mean))?\\s+time|et|ct|mt|pt|z)';
const monthDayExpr =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\s+\\d{1,2}(?:st|nd|rd|th)?';
const namedTimeExpr = '(?:noon|midnight|midday|eod|cob|end\\s+of\\s+day|close\\s+of\\s+business)';
const clockSuffixExpr =
  "(?:o['’]clock(?:\\s+(?:noon|midnight|midday|in\\s+the\\s+(?:morning|afternoon|evening)))?|noon|midnight|midday)";
const timeAtomExpr = `(?:\\d{1,6}(?:\\s+${clockSuffixExpr})?|${namedTimeExpr})`;
const preTimeModExpr =
  '(?:(?:around|about|roughly|approx(?:imately)?|nearly|almost|just\\s+(?:before|after)|exact(?:ly)?|precisely|sharp)\\s+)?';
const clockTailExpr =
  '(?:sharp|exact(?:ly)?|precisely|promptly|punctually|flat|on\\s+the\\s+(?:dot|nose|button)|local(?:\\s+time)?|approx(?:imately)?|roughly|or\\s+(?:so|thereabouts)|give\\s+or\\s+take(?:\\s+(?:an?|half\\s+an?|a\\s+(?:few|couple(?:\\s+of)?)|\\d{1,3}|one|two|three|four|five|six|ten|fifteen|twenty|thirty|forty-five|sixty)\\s+(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)(?:\\s+(?:earlier|later))?)?|at\\s+the\\s+(?:latest|earliest)|to\\s+date|so\\s+far|ish)';
const weekdayExpr =
  '(?:mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thurs?(?:day)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const dayTailExpr = `(?:(?:earlier|later)\\s+)?(?:today|tonight|yesterday|tomorrow|on\\s+${weekdayExpr}(?:\\s+(?:morning|afternoon|evening|night))?|(?:this|that|last|next)(?:\\s+past)?\\s+(?:morning|afternoon|evening|night|day|week|month|year|${weekdayExpr})|in\\s+the\\s+(?:morning|afternoon|evening))`;
const timeZoneTailExpr = `(?:\\s+${clockTailExpr})?(?:\\s+${tzExpr})?(?:\\s+(?:${clockTailExpr}|${dayTailExpr})){0,3}`;
const dateTimeTailOnlyContRe = new RegExp(
  `^(?:${clockTailExpr}|${dayTailExpr}|${tzExpr})(?:\\s+(?:${clockTailExpr}|${dayTailExpr}|${tzExpr})){0,2}$`,
  'iu',
);
const clockMarkerRe = new RegExp(
  `:\\d{2}|\\d\\s*(?:[ap]\\.?m\\.?|\\b(?:utc|gmt|est|edt|cst|cdt|mst|mdt|pst|pdt|cet|cest|bst|ist|jst|kst|aest|aedt|acst|awst|nzst|nzdt|sgt|hkt|ast|adt|akst|akdt|hst|wat|cat|eat|wet|west|eet|eest|et|ct|mt|pt)\\b)|\\b${namedTimeExpr}\\b|\\bo['’]clock\\b`,
  'iu',
);
const datePrepLeadExpr =
  '(?:(?:as\\s+of|since|after|before|by|until|till|from|on|around|about)\\s+)?';
const bareDateLeadRe = new RegExp(
  `^${datePrepLeadExpr}${monthDayExpr}(?:\\s+(?:(?:at|by)\\s+)?${preTimeModExpr}${timeAtomExpr}${timeZoneTailExpr})?$`,
  'iu',
);
const yearDateContRe = new RegExp(
  `^(?:(?:19|20)\\d{2}|${monthDayExpr})(?:\\s+(?:(?:at|by)\\s+)?${preTimeModExpr}${timeAtomExpr}${timeZoneTailExpr})?$`,
  'iu',
);
const clockOnlyContRe = new RegExp(
  `^(?:(?:at|by)\\s+)?${preTimeModExpr}${timeAtomExpr}${timeZoneTailExpr}$`,
  'iu',
);
const giveOrTakeDurRe =
  /\bgive\s+or\s+take\s+\d{1,3}\s+(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\b/iu;
const tzDotRe =
  /\b(?:u\.t\.c|g\.m\.t|e\.s\.t|e\.d\.t|c\.s\.t|c\.d\.t|m\.s\.t|m\.d\.t|p\.s\.t|p\.d\.t|c\.e\.t|b\.s\.t|i\.s\.t|j\.s\.t|e\.t|c\.t|m\.t|p\.t)\.(?=\s|$|[,)\]])/giu;
const parenClockQualRe = new RegExp(
  `\\(\\s*(?:${clockTailExpr}|${tzExpr})(?:\\s*,\\s*(?:${clockTailExpr}|${tzExpr})){0,2}\\s*\\)`,
  'giu',
);
const abbrDotRe =
  /\b(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thurs?|fri|sat|sun|approx)\.(?=\s|$|[,)\]])/giu;
const clockTimeRe =
  /(?<![0-9:])(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:[+-]\d{2}:?\d{2}|z)?(?![0-9:])/giu;
const tzColonRe = /\b(utc|gmt)([+-]\d{1,2}):(\d{2})\b/giu;
const amPmRe = /(\d|o['’]clock)\s*(?:[ap]\.m\.(?=\s|$|[,)\]])|[ap]m\b)/giu;
const stripTzDots = (s: string): string => s.replaceAll(tzDotRe, (m) => m.replaceAll('.', ''));

/** Strips dots from abbreviated months/weekdays/zones, colons from clock times, and digit-bound AM/PM. */
export const stripDateTimePunct = (s: string): string =>
  stripTzDots(s)
    .replaceAll(tzColonRe, '$1$2$3')
    .replaceAll(parenClockQualRe, (m) => m.slice(1, -1).replaceAll(',', ' '))
    .replaceAll(abbrDotRe, '$1')
    .replaceAll(clockTimeRe, '$1$2')
    .replaceAll(amPmRe, '$1');

/** Whether `seg` is a bare calendar date (optionally with time/zone) opening a parenthetical. */
export const isBareDateLead = (seg: string, hasMetricUnit: boolean): boolean => {
  const clean = stripDateTimePunct(seg);
  return (!hasMetricUnit || giveOrTakeDurRe.test(clean)) && bareDateLeadRe.test(clean);
};

/** Whether `seg` continues a parenthetical date/time chain after a valid lead segment. */
export const isDateTimeCont = (seg: string, hasMetricUnit: boolean): boolean => {
  const clean = stripDateTimePunct(seg);
  if (hasMetricUnit && !giveOrTakeDurRe.test(clean)) {
    return false;
  }
  return (
    yearDateContRe.test(clean) ||
    dateTimeTailOnlyContRe.test(clean) ||
    (clockMarkerRe.test(stripTzDots(seg)) && clockOnlyContRe.test(clean))
  );
};

export type DelimHit = { readonly ch: string; readonly start: number; readonly end: number };

/** Finds the next matching `openCh` at parenthesis depth 0 within 128 chars, allowing single-level `(...)`. */
export function nextDelimAtDepth0(
  hits: ReadonlyArray<DelimHit>,
  fromIdx: number,
  openCh: string,
): number {
  const cur = hits[fromIdx];
  if (!cur) {
    return -1;
  }
  let depth = 0;
  for (let k = fromIdx + 1; k < hits.length; k += 1) {
    const h = hits[k];
    if (!h || h.start - cur.end > 128) {
      return -1;
    }
    if (h.ch === '(' && depth === 0) {
      depth = 1;
    } else if (h.ch === ')' && depth === 1) {
      depth = 0;
    } else if (depth === 0 && h.ch === openCh) {
      return k;
    } else if (depth === 0 || h.ch !== ',') {
      return -1;
    }
  }
  return -1;
}
