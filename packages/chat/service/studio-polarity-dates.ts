/**
 * Pure date/time punctuation sanitization and continuation helpers for
 * parenthetical interruption flattening in Studio chat polarity.
 */

const chatTzExpr =
  '(?:(?:utc|gmt)(?:[+-]\\d{1,2}(?:\\d{2})?)?|est|edt|cst|cdt|mst|mdt|pst|pdt|cet|cest|bst|ist|jst|kst|aest|aedt|acst|awst|nzst|nzdt|sgt|hkt|ast|adt|akst|akdt|hst|wat|cat|eat|wet|west|eet|eest|(?:eastern|central|mountain|pacific|atlantic|greenwich|universal|coordinated\\s+universal)(?:\\s+(?:standard|daylight|mean))?\\s+time|et|ct|mt|pt|z)';
const chatMonthDayExpr =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\s+\\d{1,2}(?:st|nd|rd|th)?';
const chatNamedTimeExpr =
  '(?:noon|midnight|midday|eod|cob|end\\s+of\\s+day|close\\s+of\\s+business)';
const chatClockSuffixExpr =
  "(?:o['’]clock(?:\\s+(?:noon|midnight|midday|in\\s+the\\s+(?:morning|afternoon|evening)))?|noon|midnight|midday)";
const chatTimeAtomExpr = `(?:\\d{1,6}(?:\\s+${chatClockSuffixExpr})?|${chatNamedTimeExpr})`;
const chatPreTimeModExpr =
  '(?:(?:around|about|roughly|approx(?:imately)?|nearly|almost|just\\s+(?:before|after)|exact(?:ly)?|precisely|sharp)\\s+)?';
const chatClockTailExpr =
  '(?:sharp|exact(?:ly)?|precisely|promptly|punctually|flat|on\\s+the\\s+(?:dot|nose|button)|local(?:\\s+time)?|approx(?:imately)?|roughly|or\\s+(?:so|thereabouts)|give\\s+or\\s+take(?:\\s+(?:an?|half\\s+an?|a\\s+(?:few|couple(?:\\s+of)?)|\\d{1,3}|one|two|three|four|five|six|ten|fifteen|twenty|thirty|forty-five|sixty)\\s+(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)(?:\\s+(?:earlier|later))?)?|at\\s+the\\s+(?:latest|earliest)|to\\s+date|so\\s+far|ish)';
const chatWeekdayExpr =
  '(?:mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thurs?(?:day)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const chatDayTailExpr = `(?:(?:earlier|later)\\s+)?(?:today|tonight|yesterday|tomorrow|on\\s+${chatWeekdayExpr}(?:\\s+(?:morning|afternoon|evening|night))?|(?:this|that|last|next)(?:\\s+past)?\\s+(?:morning|afternoon|evening|night|day|week|month|year|${chatWeekdayExpr})|in\\s+the\\s+(?:morning|afternoon|evening))`;
const chatTimeZoneTailExpr = `(?:\\s+${chatClockTailExpr})?(?:\\s+${chatTzExpr})?(?:\\s+(?:${chatClockTailExpr}|${chatDayTailExpr})){0,3}`;
const chatDateTimeTailOnlyContRe = new RegExp(
  `^(?:${chatClockTailExpr}|${chatDayTailExpr}|${chatTzExpr})(?:\\s+(?:${chatClockTailExpr}|${chatDayTailExpr}|${chatTzExpr})){0,2}$`,
  'iu',
);
const chatClockMarkerRe = new RegExp(
  `:\\d{2}|\\d\\s*(?:[ap]\\.?m\\.?|\\b(?:utc|gmt|est|edt|cst|cdt|mst|mdt|pst|pdt|cet|cest|bst|ist|jst|kst|aest|aedt|acst|awst|nzst|nzdt|sgt|hkt|ast|adt|akst|akdt|hst|wat|cat|eat|wet|west|eet|eest|et|ct|mt|pt)\\b)|\\b${chatNamedTimeExpr}\\b|\\bo['’]clock\\b`,
  'iu',
);
const chatDatePrepLeadExpr =
  '(?:(?:as\\s+of|since|after|before|by|until|till|from|on|around|about)\\s+)?';
const chatBareDateLeadRe = new RegExp(
  `^${chatDatePrepLeadExpr}${chatMonthDayExpr}(?:\\s+(?:(?:at|by)\\s+)?${chatPreTimeModExpr}${chatTimeAtomExpr}${chatTimeZoneTailExpr})?$`,
  'iu',
);
const chatYearDateContRe = new RegExp(
  `^(?:(?:19|20)\\d{2}|${chatMonthDayExpr})(?:\\s+(?:(?:at|by)\\s+)?${chatPreTimeModExpr}${chatTimeAtomExpr}${chatTimeZoneTailExpr})?$`,
  'iu',
);
const chatClockOnlyContRe = new RegExp(
  `^(?:(?:at|by)\\s+)?${chatPreTimeModExpr}${chatTimeAtomExpr}${chatTimeZoneTailExpr}$`,
  'iu',
);
const chatGiveOrTakeDurRe =
  /\bgive\s+or\s+take\s+\d{1,3}\s+(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\b/iu;
const chatTzDotRe =
  /\b(?:u\.t\.c|g\.m\.t|e\.s\.t|e\.d\.t|c\.s\.t|c\.d\.t|m\.s\.t|m\.d\.t|p\.s\.t|p\.d\.t|c\.e\.t|b\.s\.t|i\.s\.t|j\.s\.t|e\.t|c\.t|m\.t|p\.t)\.(?=\s|$|[,)\]])/giu;
const chatParenClockQualRe = new RegExp(
  `\\(\\s*(?:${chatClockTailExpr}|${chatTzExpr})(?:\\s*,\\s*(?:${chatClockTailExpr}|${chatTzExpr})){0,2}\\s*\\)`,
  'giu',
);
const chatAbbrDotRe =
  /\b(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thurs?|fri|sat|sun|approx)\.(?=\s|$|[,)\]])/giu;
const chatClockTimeRe =
  /(?<![0-9:])(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:[+-]\d{2}:?\d{2}|z)?(?![0-9:])/giu;
const chatTzColonRe = /\b(utc|gmt)([+-]\d{1,2}):(\d{2})\b/giu;
const chatAmPmRe = /(\d|o['’]clock)\s*(?:[ap]\.m\.(?=\s|$|[,)\]])|[ap]m\b)/giu;
const stripChatTzDots = (s: string): string =>
  s.replaceAll(chatTzDotRe, (m) => m.replaceAll('.', ''));

/** Strips dots from abbreviated months/weekdays/zones, colons from clock times, and digit-bound AM/PM. */
export const stripChatDateTimePunct = (s: string): string =>
  stripChatTzDots(s)
    .replaceAll(chatTzColonRe, '$1$2$3')
    .replaceAll(chatParenClockQualRe, (m) => m.slice(1, -1).replaceAll(',', ' '))
    .replaceAll(chatAbbrDotRe, '$1')
    .replaceAll(chatClockTimeRe, '$1$2')
    .replaceAll(chatAmPmRe, '$1');

/** Whether `seg` is a bare calendar date (optionally with time/zone) opening a chat parenthetical. */
export const isChatBareDateLead = (seg: string, hasMetricUnit: boolean): boolean => {
  const clean = stripChatDateTimePunct(seg);
  return (!hasMetricUnit || chatGiveOrTakeDurRe.test(clean)) && chatBareDateLeadRe.test(clean);
};

/** Whether `seg` continues a chat parenthetical date/time chain after a valid lead segment. */
export const isChatDateTimeCont = (seg: string, hasMetricUnit: boolean): boolean => {
  const clean = stripChatDateTimePunct(seg);
  if (hasMetricUnit && !chatGiveOrTakeDurRe.test(clean)) {
    return false;
  }
  return (
    chatYearDateContRe.test(clean) ||
    chatDateTimeTailOnlyContRe.test(clean) ||
    (chatClockMarkerRe.test(stripChatTzDots(seg)) && chatClockOnlyContRe.test(clean))
  );
};

export type ChatDelimHit = { readonly ch: string; readonly start: number; readonly end: number };

/** Finds the next matching `openCh` at parenthesis depth 0 within 128 chars, allowing single-level `(...)`. */
export function nextChatDelimAtDepth0(
  hits: ReadonlyArray<ChatDelimHit>,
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
