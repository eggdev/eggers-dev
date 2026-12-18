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
  '(?:sharp|exact(?:ly)?|precisely|promptly|punctually|flat|on\\s+the\\s+dot|on\\s+the\\s+nose|local(?:\\s+time)?|approx(?:imately)?|roughly|or\\s+so|ish)';
const chatTimeZoneTailExpr = `(?:\\s+${chatClockTailExpr})?(?:\\s+${chatTzExpr})?(?:\\s+${chatClockTailExpr}){0,2}`;
const chatClockMarkerRe = new RegExp(
  `:\\d{2}|\\d\\s*(?:[ap]\\.?m\\.?|\\b(?:utc|gmt|est|edt|cst|cdt|mst|mdt|pst|pdt|cet|cest|bst|ist|jst|kst|aest|aedt|acst|awst|nzst|nzdt|sgt|hkt|ast|adt|akst|akdt|hst|wat|cat|eat|wet|west|eet|eest|et|ct|mt|pt)\\b)|\\b${chatNamedTimeExpr}\\b|\\bo['’]clock\\b`,
  'iu',
);
const chatBareDateLeadRe = new RegExp(
  `^${chatMonthDayExpr}(?:\\s+(?:(?:at|by)\\s+)?${chatPreTimeModExpr}${chatTimeAtomExpr}${chatTimeZoneTailExpr})?$`,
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
const chatAbbrDotRe =
  /\b(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thurs?|fri|sat|sun|approx)\.(?=\s|$|[,)\]])/giu;
const chatClockTimeRe =
  /(?<![0-9:])(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:[+-]\d{2}:?\d{2}|z)?(?![0-9:])/giu;
const chatTzColonRe = /\b(utc|gmt)([+-]\d{1,2}):(\d{2})\b/giu;
const chatAmPmRe = /(\d|o['’]clock)\s*(?:[ap]\.m\.(?=\s|$|[,)\]])|[ap]m\b)/giu;

/** Strips dots from abbreviated months/weekdays, colons from clock times, and digit-bound AM/PM. */
export const stripChatDateTimePunct = (s: string): string =>
  s
    .replaceAll(chatAbbrDotRe, '$1')
    .replaceAll(chatTzColonRe, '$1$2$3')
    .replaceAll(chatClockTimeRe, '$1$2')
    .replaceAll(chatAmPmRe, '$1');

/** Whether `seg` is a bare calendar date (optionally with time/zone) opening a chat parenthetical. */
export const isChatBareDateLead = (seg: string, hasMetricUnit: boolean): boolean =>
  !hasMetricUnit && chatBareDateLeadRe.test(stripChatDateTimePunct(seg));

/** Whether `seg` continues a chat parenthetical date/time chain after a valid lead segment. */
export const isChatDateTimeCont = (seg: string, hasMetricUnit: boolean): boolean => {
  if (hasMetricUnit) {
    return false;
  }
  const clean = stripChatDateTimePunct(seg);
  return (
    chatYearDateContRe.test(clean) ||
    (chatClockMarkerRe.test(seg) && chatClockOnlyContRe.test(clean))
  );
};
