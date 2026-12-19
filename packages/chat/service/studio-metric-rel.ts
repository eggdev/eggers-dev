/**
 * Metric relation extraction, verbal bound normalization, bullet stripping,
 * and unary sign parsing for Studio chat grounding checks.
 */

const approxWordExpr =
  '(?:approx(?:imately)?|about|around|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)';
const numHeadExpr =
  '(?:(?:negative|minus)\\s+(?:[$€£¥]\\s*)?|[-+−~≈$€£¥]\\s*(?:[$€£¥+−-]\\s*)?)?\\d';
const isBoundNum = String.raw`(?=\s*(?::\s*|\(\s*)?(?:(?:${approxWordExpr}\s+|[~≈∼≃≅]\s*){0,6})${numHeadExpr})`;
const approxOptExpr = String.raw`(?:\s*(?:[~≈∼≃≅]|\b${approxWordExpr}\b)){0,6}`;
const negExceedExpr =
  "(?:(?:(?:does|did|do|has|have|had|is|are|was|were|must|should|shall|will|would|can|could|may|might)\\s+)?(?:not(?:\\s+ever)?(?:\\s+to)?|never(?:\\s+to)?)|(?:cannot|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)(?:\\s+ever)?)\\s+exceed(?:s|ed|ing)?";
const cmpLeadExpr = String.raw`(?:<=|>=|!==|===|!=|==|<>|[<>≤≥≦≧≠≢~≈∼≃≅≡≲≳±∓]|\b(?:(?:more|less|fewer|greater|higher|lower)\s+than|at\s+(?:least|most)|(?:up|down)\s+to|${negExceedExpr}|exceed(?:s|ed|ing)?|beyond|short\s+of|${approxWordExpr}(?:\s+equal\s+to)?|within|under|below|over|above))`;

const listBulletRe = /^[ \t]*[-+*][ \t]+/gmu;
const approxDotRe = new RegExp(
  String.raw`\bapprox\.(?=\s*(?:equal\s+to\s+)?(?::\s*|\(\s*)?${numHeadExpr})`,
  'giu',
);
const plusMinusWordRe = new RegExp(
  String.raw`\bplus(?:\s+or\s+|\s*[-/–—]\s*)minus${isBoundNum}`,
  'giu',
);
const atOrBoundRe = new RegExp(
  String.raw`\bat\s+or\s+(?:(below|under)|(above|over))${isBoundNum}`,
  'giu',
);
const cmpOrEqRe = new RegExp(
  String.raw`\b(?:(?:(less|fewer|lower)\s+than\s+or\s+equal\s+to|equal\s+to\s+or\s+(less|fewer|lower)\s+than)|(?:(?:greater|more|higher)\s+than\s+or\s+equal\s+to|equal\s+to\s+or\s+(?:greater|more|higher)\s+than))${isBoundNum}`,
  'giu',
);
const cmpColonRe = new RegExp(String.raw`(${cmpLeadExpr})\s*:\s*${isBoundNum}`, 'giu');
const cmpParenRe = new RegExp(
  String.raw`(${cmpLeadExpr})\s*\(\s*((?:(?:${approxWordExpr}\s+|[~≈∼≃≅]\s*){0,6}${numHeadExpr})[^()]{0,30})\s*\)`,
  'giu',
);

const metricRelRe = new RegExp(
  String.raw`(?:\b((?:up\s+to|(?:(?:no|not|never|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\s+)?(?:more|less|fewer|greater|higher|lower)\s+than|at\s+or\s+(?:below|under|above|over)|at\s+least|at\s+most|${negExceedExpr}|exceed(?:s|ed|ing)?|beyond|short\s+of|under|below|over|above|within)${approxOptExpr})|\b(${approxWordExpr}\s+equal\s+to|equal\s+to|down\s+to|${approxWordExpr}|by|to|from|at)\b|(?<![!=<>])((?:<=|>=)${approxOptExpr})|(?<![<-])(<${approxOptExpr})|(?<![>-])(>${approxOptExpr})|([≤≥≦≧]${approxOptExpr})|(?<![!=<>])(!==|===|!=|==|<>)|(?<![<>+*/%^&|~!?@#\\=-])(=)|([≠≢~≈∼≃≅≡≲≳±∓]))\s*$`,
  'iu',
);

const canonicalRels: Readonly<Record<string, string>> = Object.fromEntries(
  'down_to:to below:under less_than:under lower_than:under fewer_than:under short_of:under <:under above:over more_than:over greater_than:over higher_than:over exceed:over exceeds:over exceeded:over exceeding:over beyond:over >:over up_to:at-most at_most:at-most at_or_below:at-most at_or_under:at-most not_exceeding:at-most no_more_than:at-most not_more_than:at-most no_greater_than:at-most not_greater_than:at-most no_higher_than:at-most not_higher_than:at-most <=:at-most ≤:at-most ≦:at-most ≲:approx-at-most at_least:at-least at_or_above:at-least at_or_over:at-least no_less_than:at-least not_less_than:at-least no_fewer_than:at-least not_fewer_than:at-least no_lower_than:at-least not_lower_than:at-least >=:at-least ≥:at-least ≧:at-least ≳:approx-at-least !=:not-equal !==:not-equal <>:not-equal ≠:not-equal ≢:not-equal ==:equal ===:equal =:equal ≡:equal equal_to:equal ~:approx ≈:approx ∼:approx ≃:approx ≅:approx approx:approx approximately:approx about:approx roughly:approx around:approx nearly:approx almost:approx circa:approx estimated:approx an_estimated:approx estimated_at:approx an_estimated_at:approx estimated_to_be:approx an_estimated_to_be:approx ±:plus-minus ∓:plus-minus'
    .split(' ')
    .map((pair) => pair.replaceAll('_', ' ').split(':')),
);
const normNegExceedRe =
  /^(?:(?:(?:does|did|do|has|have|had|is|are|was|were|must|should|shall|will|would|can|could|may|might) )?(?:not(?: ever)?(?: to)?|never(?: to)?)|(?:cannot|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)(?: ever)?) exceed(?:s|ed|ing)?\b/u;
const approxEqualRe =
  /^(?:approx(?:imately)?|about|around|roughly|nearly|almost|circa|(?:an )?estimated(?: (?:at|to be))?) equal to$/u;
const estimatedRe = /^(?:an )?estimated(?: (?:at|to be))?$/u;
const approxSuffixRe =
  /\s*(?:[~≈∼≃≅]|\b(?:approx(?:imately)?|about|roughly|around|nearly|almost|circa|(?:an )?estimated(?: (?:at|to be))?))$/u;

const canonicalRel = (raw: string): string => {
  const norm = raw
    .toLowerCase()
    .replaceAll(/\s+/gu, ' ')
    .replace(/^(?:isn|aren|wasn|weren)['’]t /u, 'not ')
    .replace(/^never (?=(?:more|less|fewer|greater|higher|lower) than\b)/u, 'not ')
    .replace(normNegExceedRe, 'not exceeding')
    .trim();
  const direct = canonicalRels[norm];
  if (direct !== undefined) {
    return direct;
  }
  if (approxEqualRe.test(norm) || estimatedRe.test(norm)) {
    return 'approx';
  }
  let base = norm;
  while (approxSuffixRe.test(base)) {
    const next = base.replace(approxSuffixRe, '').trim();
    if (next === '' || next === base) {
      break;
    }
    base = next;
  }
  if (base !== norm) {
    const baseRel = canonicalRels[base] ?? base;
    if (
      baseRel === 'at-most' ||
      baseRel === 'at-least' ||
      baseRel === 'under' ||
      baseRel === 'over'
    ) {
      return `approx-${baseRel}`;
    }
    return baseRel;
  }
  return norm;
};

/** Extracts and canonicalizes the comparator relation immediately preceding a number. */
export const extractMetricRel = (head: string): string =>
  canonicalRel(metricRelRe.exec(head)?.slice(1).find(Boolean) ?? '');

/** Strips leading list bullets and normalizes verbal comparison phrases before parsing. */
export const stripListBullets = (text: string): string =>
  text
    .replaceAll(listBulletRe, '')
    .replaceAll(approxDotRe, 'approx ')
    .replaceAll(plusMinusWordRe, '± ')
    .replaceAll(atOrBoundRe, (_, lo) => (lo ? '≤ ' : '≥ '))
    .replaceAll(cmpOrEqRe, (_, lo1, lo2) => (lo1 || lo2 ? '≤ ' : '≥ '))
    .replaceAll(cmpColonRe, '$1 ')
    .replaceAll(cmpParenRe, '$1 $2');

const unarySignRe =
  /(?<![\p{L}\p{N})%−-])(?:([-−+])\s*(?:[$€£¥]\s*)?|[$€£¥]\s*([-−+])\s*|(negative|minus)\s+(?:[$€£¥]\s*)?)$/iu;
const rangeLeftRe =
  /\d(?:[.,]\d+)?(?:%|(?:[℃℉]|°?[\p{L}]{1,6})|\s(?:k|m|mm|b|bn|ms|s|sec|secs|seconds?|min|mins|minutes?|h|hr|hrs|hours?|d|days?|wk|wks|weeks?|mo|mos|months?|yr|yrs|years?|x|bp|bps|kb|mb|gb|tb|pb|rps|qps|tps|us|ns|hz|khz|mhz|ghz))?$/iu;

/** Extracts unary sign immediately preceding index `at` while leaving binary ranges unsigned. */
export function signOf(text: string, at: number, floor = 0): readonly ['' | '-' | '+', string] {
  const before = text.slice(floor, at);
  const hit = unarySignRe.exec(before);
  if (!hit) {
    return ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()];
  }
  const raw = hit[1] ?? hit[2] ?? hit[3] ?? '';
  const head = before.slice(0, hit.index).trimEnd();
  const isRange =
    (raw === '-' || raw === '+') &&
    /\s/u.test(hit[0].slice(hit[0].indexOf(raw) + 1)) &&
    rangeLeftRe.test(head);
  return isRange
    ? ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()]
    : [raw === '+' ? '+' : '-', head];
}

const baseSentenceSplitRe =
  /(?<!\d)\.(?!\d)|\n|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])/gu;

/** Splits `text` on sentence boundaries while ignoring `.`, `?`, and `!` inside balanced `(...)` or `[...]`. */
export function splitChatSentencesKeepingParens(text: string): Array<string> {
  const inParen = new Uint8Array(text.length);
  const stack: Array<number> = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n') {
      stack.length = 0;
    } else if (ch === '(' || ch === '[') {
      stack.push(i);
    } else if ((ch === ')' || ch === ']') && stack.length > 0) {
      const open = stack.pop();
      if (open !== undefined && stack.length === 0) {
        inParen.fill(1, open, i + 1);
      }
    }
  }
  const out: Array<string> = [];
  let start = 0;
  for (const m of text.matchAll(baseSentenceSplitRe)) {
    if (m[0] === '\n' || inParen[m.index] === 0) {
      out.push(text.slice(start, m.index));
      start = m.index + m[0].length;
    }
  }
  out.push(text.slice(start));
  return out;
}

/** Precomputes which chat clause indices lie inside balanced `(...)` or `[...]` separators in `O(N)`. */
export function computeChatClauseInParen(seps: ReadonlyArray<string>): ReadonlyArray<boolean> {
  const out = Array.from<boolean>({ length: seps.length }).fill(false);
  const stack: Array<number> = [];
  for (let i = 0; i < seps.length; i += 1) {
    const sep = seps[i] ?? '';
    for (const ch of sep) {
      if (ch === '(' || ch === '[') {
        stack.push(i);
      } else if ((ch === ')' || ch === ']') && stack.length > 0) {
        const open = stack.pop();
        if (open !== undefined && stack.length === 0) {
          out.fill(true, open, i);
        }
      }
    }
  }
  return out;
}
