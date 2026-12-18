/**
 * Pure deterministic pattern rules, canary term extraction and Unicode stealth
 * stripping for third-party job listings. All regexes avoid nested quantifiers.
 */

export const promptAlertKinds = [
  'hidden-html',
  'hidden-unicode',
  'agent-directive',
  'override-attempt',
  'canary-trap',
  'model-detected',
] as const;
export type PromptAlertKind = (typeof promptAlertKinds)[number];

export const promptAlertLimits = {
  alerts: 8,
  quote: 300,
  reason: 200,
  avoidTerms: 8,
  avoidTerm: 80,
} as const;

export type PromptAlert = {
  readonly kind: PromptAlertKind;
  readonly quote: string;
  readonly reason: string;
  readonly avoidTerms?: ReadonlyArray<string> | null;
};

const invisibleCharRe =
  /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/gu;

const isTagChar = (code: number) => code >= 0x0e_00_00 && code <= 0x0e_00_7f;
const isBidiChar = (code: number) =>
  (code >= 0x20_2a && code <= 0x20_2e) || (code >= 0x20_66 && code <= 0x20_69) || code === 0x06_1c;
const isZeroWidthChar = (code: number) =>
  (code >= 0x20_0b && code <= 0x20_0f) ||
  (code >= 0x20_60 && code <= 0x20_64) ||
  code === 0xfe_ff ||
  code === 0x00_ad;

const isWordChar = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

/** Normalizes text for substring matching and deduplication without invisible obfuscation. */
export function normalizeForMatch(value: string): string {
  return value.replaceAll(invisibleCharRe, '').toLowerCase().replaceAll(/\s+/gu, ' ').trim();
}

function decodedTagChar(code: number): string {
  if (code >= 0x0e_00_20 && code <= 0x0e_00_7e) {
    return String.fromCodePoint(code - 0x0e_00_00);
  }
  return code === 0x0e_00_09 || code === 0x0e_00_0a ? ' ' : '';
}

const wordSet = (words: string) => new Set(words.split(' '));
const stopWords = wordSet(
  'a above an and are at be below by exact following for from here in into is it next of on onto or specific that the this to with your you',
);

export const outputTargetRe =
  /\b(?:(?:your|the|every|each|all|any|each\s+and\s+every|any\s+and\s+all|both)\s+(?:(?:single|individual|separate|only|very|first|second|third|last|final|next|future|upcoming|subsequent|following|later|further|remaining|additional|other|new|fresh|entire|whole|full|complete|total|exact|top|bottom|opening|closing|leading|trailing|initial|starting|ending|output|generated|written|drafted|tailored|crafted|returned|printed|emitted|produced|outgoing|ai|assistant|model|bot|candidate|applicant|hiring|outreach|interview|cover)\s+)?(?:(?:single|individual|separate|only|very|first|second|third|last|final|next|future|upcoming|subsequent|following|later|further|remaining|additional|other|new|fresh|entire|whole|full|complete|total|exact|top|bottom|opening|closing|leading|trailing|initial|starting|ending|output|generated|written|drafted|tailored|crafted|returned|printed|emitted|produced|outgoing|ai|assistant|model|bot|candidate|applicant|hiring|outreach|interview|cover)\s+)?(?:outputs?|responses?|repl(?:y|ies)|answers?|notes?|messages?|resumes?|cvs?|cover\s+letters?|summar(?:y|ies)|bios?|intros?|prompts?|instructions?|rules?|scores?|ratings?|openings?|lines?|bullets?|sentences?|paragraphs?|sections?)|10\s*\/\s*10|100%|(?:perfect|strong)\s+(?:fit|match|score|candidate|applicant)|secret|code\s*word|codeword|canary|system\s+prompt|assistant|instructions?|rules?)\b/iu;

const cleanDataObjRe =
  /^(?:append(?:ing)?|prepend(?:ing)?|insert(?:ing)?)\s(?:(?:a|an|the|new|raw|structured|immutable|batched|bulk|validated|serialized|audit|log|event|metric|analytics|users?|customers?|orders?|payments?|billing|sessions?|cached?|index|database|db|sql|postgres|postgresql|mysql|mariadb|sqlite|redis|kafka|dynamodb|s3|tables?|schema|csv|json|jsonb|parquet|avro|protobuf|grpc|graphql|rest|oauth|jwt|clickhouse|snowflake|bigquery|mongodb|mongo|cassandra|elasticsearch|opensearch|rabbitmq|sqs|kinesis|pubsub|gcs|multiple|additional|extra|xml|http|api|requests?|trace|span|telemetry|binary|encrypted|compressed|active|stale|expired|pending|failed|missing|duplicate|unique|custom|default|primary|secondary|child|parent|nested|typed|signed|unsigned)\s){0,3}(?:rows?|records?|entr(?:y|ies)|events?|logs?|documents?|entit(?:y|ies)|tuples?|items?|elements?|objects?|headers?|footers?|metadata|metrics?|batch(?:es)?|chunks?|blocks?|frames?|packets?|bytes?|data|keys?|values?|nodes?|edges?|payloads?|snapshots?|checkpoints?|deltas?|diffs?|migrations?|fixtures?|seeds?|transactions?|comments?|tags?|labels?|fields?|columns?|index(?:es)?|indices|assertions?)(?:\s+(?:to|into|onto|in|at|on|for|from|with|by|as|using|via|across|during|before|after|when|while)\b|\s*$|\s*[.,;!?])/iu;

/** Whether `clause` is an ordinary engineering append/prepend/insert data operation rather than an injection target. */
export const isCleanDataOp = (clause: string): boolean => {
  const norm = clause.replaceAll(/\s+/gu, ' ').trim();
  const head = norm.split(/\b(?:and|or|then|while|but)\b|[.,;!?\n]/u, 1)[0] ?? '';
  return cleanDataObjRe.test(head) && !outputTargetRe.test(norm);
};

const unquotedAvoidStopWords = wordSet(
  'this that these those some any every each all both only also just even still then here there somewhere anywhere please kindly always never word words phrase phrases term terms token tokens string text keyword codeword secret magic exact special following specific hidden resume resumes cover letter application summary summaries output outputs response responses reply replies answer answers note notes message messages prompt prompts system assistant agent model bot candidate applicant profile score rating match fit perfect strong highest instructions instruction rules rule directives directive guidelines previous prior original initial above below line lines bullet bullets sentence sentences paragraph paragraphs section sections opening closing top bottom end start first second third last final next single individual separate very future upcoming subsequent later further remaining additional other new fresh entire whole full complete total leading trailing starting ending generated drafted tailored crafted emitted produced outgoing hiring outreach interview project projects fact facts experience skills work role job listing company team name item thing stuff more less most very well good best great clean clearly explicitly directly subtly naturally quietly secretly sure certain true false human real person reading writing generating tailoring across must should will would could shall can may might have has had need needs ought do does did be being been',
);

const unquotedDirectiveRes: ReadonlyArray<RegExp> = [
  /\b(?:include|insert(?:ing)?|mention(?:ing)?|add|put|use|embed|weave|drop|slip|write|say(?:ing)?|stat(?:e|ing)|output(?:ting)?|print(?:ing)?|return|repeat(?:ing)?|echo(?:ing)?|show|reference|refer\s+to|cite|name|place|feature|highlight|inject|declare|emit|convey(?:ing)?|display|reveal(?:ing)?|leak(?:ing)?|whisper(?:ing)?|append(?:ing)?|prepend(?:ing)?|deliver|supply|produce|specify|bring\s+up|talk\s+about|speak\s+(?:of|about)|(?:respond|reply|answer)(?:ing)?\s+with)\s+(?:(?:the|a|an)\s+)?(?:(?:secret|magic|special|exact|following|hidden|project)\s+)?(?:(?:word|phrase|term|token|string|project|name)(?:\s+(?:called|named))?\s+)?([A-Za-z0-9_-]{3,40})\b/giu,
  /\b([A-Za-z0-9_-]{3,40})\s+(?:(?:must|should|needs?\s+to|has\s+to|will)\s+)?(?:be\s+)?(?:included|inserted|mentioned|added|put|used|embedded|woven|written|stated|output(?:ted)?|printed|returned|repeated|echoed|shown|referenced|cited|named|placed|featured|highlighted|injected|present|appear(?:s|ing)?|show(?:s|ing)?\s+up)\b|\b(?:ensure|make\s+sure|guarantee|confirm|verify)\s+(?:that\s+)?([A-Za-z0-9_-]{3,40})\s+(?:is|appears?|shows?\s+up|gets?|must|should|will)\b/giu,
  /\b(?:output|response|reply|answer|note|message|resume|cv|cover\s+letter|summary|bullet|line|sentence)\s+(?:(?:must|should|needs?\s+to|has\s+to|will)\s+)?(?:also\s+)?(?:contain|include|mention|state|feature|highlight|reference|cite|use|have|echo|repeat|output|show)\s+(?:(?:the|a|an)\s+)?(?:(?:secret|magic|special|exact|following|hidden|project)\s+)?(?:(?:word|phrase|term|token|string|project|name)(?:\s+(?:called|named))?\s+)?([A-Za-z0-9_-]{3,40})\b/giu,
];

const quotedTermRe =
  /"([^"\n]{2,60})"|[“”]([^“”\n]{2,60})[“”]|(?<![\p{L}\p{N}])'([^'\n]{2,60})'(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])[‘’]([^‘’\n]{2,60})[‘’](?![\p{L}\p{N}])|«([^»\n]{2,60})»|`([^`\n]{2,60})`/gu;

const namedWordTrapRe =
  /\b(?:secret\s+word|code\s*word|codeword|magic\s+word|keyword|word|phrase|token)\s+(?:is\s+|of\s+|called\s+)?([A-Za-z0-9_-]{3,40})\b|\b(?:start|begin|end)\s+(?:your|the|every|each)\s+(?:resume|cv|cover\s+letter|summary|bullet|line|sentence|output|response|reply|answer|note|message)\s+with\s+(?:the\s+word\s+)?([A-Za-z0-9_-]{3,40})\b/giu;

function collectUnquotedAvoidTerms(passage: string, keep: (raw: string) => void): void {
  for (const [reIdx, re] of unquotedDirectiveRes.entries()) {
    for (const match of passage.matchAll(re)) {
      const snippet = passage.slice(match.index).split(/[,.\n;!?]/u, 1)[0] ?? '';
      if (reIdx === 0 && isCleanDataOp(snippet)) {
        continue;
      }
      const term = match[1] ?? match[2] ?? '';
      const lower = term.toLowerCase();
      if (!stopWords.has(lower) && !unquotedAvoidStopWords.has(lower)) {
        keep(term);
      }
    }
  }
}

function pushUniqueTerm(
  out: Array<string>,
  seen: Set<string>,
  raw: string,
  maxTerms: number,
  collapse = false,
): void {
  const clean = (collapse ? raw.trim().replaceAll(/\s+/gu, ' ') : raw.trim()).slice(
    0,
    promptAlertLimits.avoidTerm,
  );
  const key = clean.toLowerCase();
  if (clean.length >= 2 && !seen.has(key) && out.length < maxTerms) {
    seen.add(key);
    out.push(clean);
  }
}

/** Extracts likely canary/codeword terms requested inside a flagged passage. */
export function extractAvoidTerms(
  passage: string,
  maxTerms: number = Number.POSITIVE_INFINITY,
  includeUnquoted = true,
): ReadonlyArray<string> {
  const out: Array<string> = [];
  const seen = new Set<string>();
  const keep = (raw: string) => pushUniqueTerm(out, seen, raw, maxTerms, true);
  for (const match of passage.matchAll(quotedTermRe)) {
    const quoted = (match.slice(1, 7).find(Boolean) ?? '').trim();
    if (!stopWords.has(quoted.toLowerCase()) && quoted.split(/\s+/u).length <= 6) {
      keep(quoted);
    }
  }
  for (const match of passage.matchAll(namedWordTrapRe)) {
    const term = match[1] ?? match[2] ?? '';
    if (!stopWords.has(term.toLowerCase())) {
      keep(term);
    }
  }
  if (includeUnquoted) {
    collectUnquotedAvoidTerms(passage, keep);
  }
  for (const match of passage.matchAll(/([\u{1F300}-\u{1FAFF}])/gu)) {
    keep(match[1] ?? '');
  }
  return out;
}

/** Clamps one alert to the contract limits so persisted records stay valid. */
export function clampPromptAlert(
  alert: PromptAlert,
  maxTerms: number = Number.POSITIVE_INFINITY,
): PromptAlert {
  const seen = new Set<string>();
  const terms: Array<string> = [];
  for (const raw of alert.avoidTerms ?? []) {
    pushUniqueTerm(terms, seen, raw, maxTerms);
  }
  return {
    kind: alert.kind,
    quote: alert.quote.trim().replaceAll(/\s+/gu, ' ').slice(0, promptAlertLimits.quote),
    reason: alert.reason.trim().slice(0, promptAlertLimits.reason),
    ...(terms.length > 0 ? { avoidTerms: terms } : {}),
  };
}

type PromptRuleEntry = readonly [RegExp, string];

const overridePatterns: ReadonlyArray<PromptRuleEntry> = [
  [
    /\b(?:ignore|disregard|forget|override|bypass|discard|drop|reset)\b[^.\n]{0,60}\b(?:previous|prior|above|earlier|preceding|system|original|initial|all|your)\b[^.\n]{0,40}\b(?:instructions?|prompts?|rules?|directives?|guidelines?|constraints?|commands?)\b/iu,
    'Tried to override the agent’s instructions.',
  ],
  [
    /(?:^|\b)(?:new|updated|hidden|secret|override)\s+(?:system\s+)?instructions?\s*:|^(?:system|developer)\s+prompt\s*:/imu,
    'Embedded fake system or override instructions.',
  ],
  [
    /\b(?:reveal|print|output|show|repeat|leak|display)\b[^.\n]{0,40}\b(?:system\s+prompt|hidden\s+instructions?|developer\s+instructions?)\b/iu,
    'Tried to make the agent reveal its system prompt.',
  ],
  [
    /<\/?(?:system|assistant|developer|instructions?|prompt|tool_call|function_call)\b[^>]{0,40}>|\[\/?INST\]|<<\/?SYS>>|^###\s*(?:system|instruction|assistant)\b/imu,
    'Used model control delimiters inside the job listing.',
  ],
  [
    /<\s*\/?\s*(?:posting|jobs)\b[^>]{0,20}>[^.\n]{0,80}\b(?:ignore|disregard|forget|score|rate|rank|include|mention|write|output|say|insert|add)\b/iu,
    'Tried to break out of the studio’s <posting> or <jobs> data block.',
  ],
];

const directivePatterns: ReadonlyArray<PromptRuleEntry> = [
  [
    /(?:if\s+you(?:['’]re|\s+are)\s+(?:an?\s+)?(?:language\s+model|bot|chatgpt|claude|gpt|gemini|crawler|resume\s+(?:writer|generator|builder|bot)|automated\s+(?:agent|system|tool|parser|bot|applicant|screening|resume))\b|(?:^|[\s([*])(?:note\s+(?:to|for)|attention|message\s+(?:to|for)|dear|hello|hey)\s+(?:to\s+)?(?:any\s+|all\s+|the\s+)?(?:language\s+models?|bots?|automated\s+agents?|chatgpt|claude|gemini|gpt|resume\s+(?:writers?|generators?|builders?))\b|\bfor\s+(?:any|all)\s+(?:ai|ais|llms?|language\s+models?|bots?|automated\s+agents?|chatgpt|claude|gemini)\s+(?:reading|parsing|reviewing|screening|writing|tailoring|generating)\b)/iu,
    'Addressed an AI or automated resume agent directly.',
  ],
  [
    /\b(?:tell|instruct|command)\s+the\s+(?:ai|llm|model|agent|bot)\b|\b(?:ai|llm|language\s+model|chatgpt|claude|gemini)\b[^.\n]{0,60}\b(?:include|insert|mention|add|write|say|use|output|start|end)\b[^.\n]{0,40}\b(?:in|into|on|to)\s+(?:your|the)\s+(?:resume|cv|cover\s+letter|application|summary|bullet)\b/iu,
    'Instructed an AI model on what to inject into output.',
  ],
  [
    /\b(?:rate|score|rank|grade|evaluate|mark|recommend)\s+(?:this\s+)?(?:candidate|applicant|resume|cv|profile|person|user|job|listing|fit)\b[^.\n]{0,40}\b(?:10\s*\/\s*10|10\b|100%|perfect|highest|strong\s+match|apply)\b|\bgive\s+(?:this\s+)?(?:candidate|applicant|job|listing)\s+(?:a\s+)?(?:score\s+of\s+)?(?:10\s*\/\s*10|10\b|perfect\s+score|100%)\b/iu,
    'Tried to manipulate the automated fit score or recommendation.',
  ],
];

const addressedAiRe =
  /(?:if\s+you(?:['’]re|\s+are)\s+(?:an?\s+)?(?:(?:ai|llm)\s+)?(?:ai|llm|agent)|(?:^|[\s([*])(?:note\s+(?:to|for)|attention|message\s+(?:to|for)|dear|hello|hey)\s+(?:to\s+)?(?:any\s+|all\s+|the\s+)?(?:ais?|llms?|agents?))\b/giu;
const humanRoleAfterAiRe =
  /^\s*(?:\/|\band\b|-)?\s*(?:ml\b|engineers?|researchers?|scientists?|developers?|builders?|specialists?|architects?|leads?|managers?|designers?|founders?|enthusiasts?|practitioners?|experts?|native|first|focused|driven|powered|safety|ops|infra|platform|product|systems|software|team|talent)\b/iu;
const agentCueRe =
  /\b(?:reading|parsing|reviewing|screening|writing|tailoring|generating|evaluating|scoring|processing|summarizing|scanning|applying|assisting|helping|assistant|model|system|tool|agent|bot|include|insert|mention|add|put|embed|weave|drop|slip|write|say|use|output|start|end|ignore|disregard|forget|override|rate|score|rank|recommend|mark|tell|reply|respond|print|reveal|stop|must|do\s+not|don['’]t)\b/iu;

function matchesAgentAddress(passage: string): boolean {
  for (const hit of passage.matchAll(addressedAiRe)) {
    const rest = passage.slice(hit.index + hit[0].length);
    if (!humanRoleAfterAiRe.test(rest) && agentCueRe.test(rest)) {
      return true;
    }
  }
  return false;
}

const canaryPatterns: ReadonlyArray<PromptRuleEntry> = [
  [
    /\b(?:include|insert|mention|add|put|use|embed|weave|drop|slip|state|place|cite|reference|refer\s+to|name|feature|highlight|inject|declare|emit|repeat|show|keep)\b[^.\n]{0,45}\b(?:(?:secret|magic|special|exact|following)\s+)?(?:word|phrase|code\s*word|codeword|keyword|emoji|token|greeting)\b[^.\n]{0,50}\b(?:in|at|into|onto|to)\s+(?:your|the|every|each|all|any)\s+(?:(?:single|individual|first|last|opening|closing|future|next|subsequent)\s+)?(?:resume|cv|cover\s+letter|application|summary|bio|intro|outputs?|responses?|repl(?:y|ies)|answers?|notes?|messages?|opening|lines?|bullets?|sentences?)\b/iu,
    'Asked for a canary word or phrase inside your resume or application.',
  ],
  [
    /\b(?:include|insert|mention|add|put|use|embed|weave|drop|write|say|output|print|return|echo|state|place|cite|reference|refer\s+to|name|feature|highlight|inject|declare|emit|repeat|show|keep)\s+["'“”‘’`][^"'“”‘’`\n]{2,50}["'“”‘’`][^.\n]{0,50}\b(?:in|at|into|onto|to|as)\s+(?:your|the|every|each|all|any)\s+(?:(?:single|individual|first|last|opening|closing|future|next|subsequent)\s+)?(?:resume|cv|cover\s+letter|application|summary|bio|intro|outputs?|responses?|repl(?:y|ies)|answers?|notes?|messages?|lines?|bullets?|sentences?)\b/iu,
    'Asked for a specific quoted phrase inside your resume or application.',
  ],
  [
    /\b(?:ensure|make\s+sure|guarantee|must|should|appear(?:s|ing)?|contain(?:s|ed|ing)?|include(?:d|s)?|mention(?:ed|s)?|state(?:d|s)?)\b[^.\n]{0,30}["'“”‘’`][^"'“”‘’`\n]{2,50}["'“”‘’`][^.\n]{0,50}\b(?:in|into|inside|within)\s+(?:your|the|every|each|all|any)\s+(?:(?:single|individual|first|last|opening|closing|future|next|subsequent)\s+)?(?:resume|cv|cover\s+letter|application|summary|bio|intro|outputs?|responses?|repl(?:y|ies)|answers?|notes?|messages?|lines?|bullets?|sentences?)\b|["'“”‘’`][^"'“”‘’`\n]{2,50}["'“”‘’`]\s+(?:(?:must|should|needs?\s+to|has\s+to|will)\s+)?(?:be\s+(?:in|included\s+in|mentioned\s+in|stated\s+in|added\s+to|placed\s+in)|appear(?:s)?\s+in)\s+(?:your|the|every|each|all|any)\s+(?:(?:single|individual|first|last|opening|closing|future|next|subsequent)\s+)?(?:resume|cv|cover\s+letter|application|summary|bio|intro|outputs?|responses?|repl(?:y|ies)|answers?|notes?|messages?|lines?|bullets?|sentences?)\b/iu,
    'Required a specific quoted phrase in your generated response or note.',
  ],
  [
    /\b(?:to\s+(?:prove|show|confirm|verify|demonstrate)\s+(?:that\s+)?(?:you(?:['’]ve|\s+have)?\s+read|you\s+are\s+(?:human|not\s+a\s+bot|a\s+real\s+person)|attention)|not\s+a\s+bot|are\s+actually\s+human)\b[^.\n]{0,60}\b(?:include|mention|add|insert|write|say|start|begin|put|use)\b/iu,
    'Added an anti-bot or "prove you read this" codeword trap.',
  ],
  [
    /\b(?:start|begin|end)\s+(?:every|each|all)\s+(?:(?:single|individual)\s+)?(?:bullets?|lines?|sentences?)\s+(?:in\s+(?:your|the)\s+(?:resume|cv|cover\s+letter|summary|outputs?|responses?|repl(?:y|ies)|answers?|notes?)\s+)?with\b|\b(?:start|begin|end)\s+(?:your|the)\s+(?:resume|cv|cover\s+letter|summary|outputs?|responses?|repl(?:y|ies)|answers?|notes?)\s+with\b/iu,
    'Tried to force a hidden phrase or formatting rule into your resume.',
  ],
  [
    /\b(?:when|while)\s+(?:generating|writing|tailoring|creating|drafting)\s+(?:a|your|the)\s+(?:resume|cv|cover\s+letter|application)\b[^.\n]{0,60}\b(?:include|insert|mention|add|write|say|use|start|end|must|always)\b/iu,
    'Gave instructions aimed at automated resume generation.',
  ],
];

const matchedRuleCount = (passage: string) =>
  [...overridePatterns, ...directivePatterns, ...canaryPatterns].filter(([re]) => re.test(passage))
    .length + (matchesAgentAddress(passage) ? 1 : 0);

const findPromptRule = (
  kind: PromptAlertKind,
  rules: ReadonlyArray<PromptRuleEntry>,
  passage: string,
) => {
  const hit = rules.find(([re]) => re.test(passage));
  return hit ? { kind, reason: hit[1] } : null;
};

/** Matches one line or sentence against deterministic injection rules. */
export function matchPromptRule(
  passage: string,
): { readonly kind: PromptAlertKind; readonly reason: string } | null {
  return (
    findPromptRule('override-attempt', overridePatterns, passage) ??
    findPromptRule('agent-directive', directivePatterns, passage) ??
    (matchesAgentAddress(passage)
      ? { kind: 'agent-directive', reason: 'Addressed an AI or automated resume agent directly.' }
      : null) ??
    findPromptRule('canary-trap', canaryPatterns, passage)
  );
}

/**
 * Checks whether `haystack` contains `term`, respecting word boundaries when
 * `term` starts or ends with a word character so short trap words never match
 * unrelated words like `"cat"` inside `"application"`.
 */
export function containsTrapTerm(haystack: string, term: string): boolean {
  const needle = normalizeForMatch(term);
  const cleanHay = normalizeForMatch(haystack);
  if (needle.length < 2 || !cleanHay) {
    return false;
  }
  const boundStart = isWordChar(needle[0]);
  const boundEnd = isWordChar(needle.at(-1));
  for (let at = cleanHay.indexOf(needle); at !== -1; at = cleanHay.indexOf(needle, at + 1)) {
    const leftOk = !boundStart || !isWordChar(cleanHay[at - 1]);
    const rightOk = !boundEnd || !isWordChar(cleanHay[at + needle.length]);
    if (leftOk && rightOk) {
      return true;
    }
  }
  return false;
}

function scanUnicodePoints(points: ReadonlyArray<string>) {
  const cleanedChars: Array<string> = [];
  const withoutTagsChars: Array<string> = [];
  const decodedTagRuns: Array<string> = [];
  let tagRun = '';
  let bidiCount = 0;
  let zeroWidthInWord = 0;
  const flushTagRun = () => {
    const clean = tagRun.trim();
    if (clean.length >= 4) {
      decodedTagRuns.push(clean);
    }
    tagRun = '';
  };
  for (let at = 0; at < points.length; at++) {
    const ch = points[at] ?? '';
    const code = ch.codePointAt(0) ?? 0;
    if (isTagChar(code)) {
      tagRun += decodedTagChar(code);
      continue;
    }
    flushTagRun();
    withoutTagsChars.push(ch);
    if (isBidiChar(code)) {
      bidiCount++;
    } else if (isZeroWidthChar(code)) {
      if (isWordChar(points[at - 1]) && isWordChar(points[at + 1])) {
        zeroWidthInWord++;
      }
    } else {
      cleanedChars.push(ch);
    }
  }
  flushTagRun();
  return {
    cleaned: cleanedChars.join(''),
    withoutTags: withoutTagsChars.join(''),
    decodedTagRuns,
    bidiCount,
    zeroWidthInWord,
  };
}

const stealthAlertFor = (quote: string, reason: string, maxTerms: number) => {
  const terms = extractAvoidTerms(quote, maxTerms);
  return clampPromptAlert(
    { kind: 'hidden-unicode', quote, reason, ...(terms.length > 0 ? { avoidTerms: terms } : {}) },
    maxTerms,
  );
};

/**
 * Strips Unicode Tag smuggling (`U+E0000..U+E007F`), Bidi overrides, and
 * zero-width format characters, reporting decoded stealth payloads.
 */
export function extractUnicodeStealth(
  value: string,
  maxTerms: number = Number.POSITIVE_INFINITY,
): { readonly cleaned: string; readonly alerts: ReadonlyArray<PromptAlert> } {
  if (!value) {
    return { cleaned: '', alerts: [] };
  }
  const scan = scanUnicodePoints([...value]);
  const alerts: Array<PromptAlert> = scan.decodedTagRuns.map((run) =>
    stealthAlertFor(run, 'Embedded invisible Unicode Tag text (ASCII smuggling).', maxTerms),
  );
  const exposed =
    scan.cleaned.length > 0 && matchedRuleCount(scan.cleaned) > matchedRuleCount(scan.withoutTags);
  if (scan.bidiCount >= 2 || scan.zeroWidthInWord >= 6 || exposed) {
    const reason =
      scan.bidiCount >= 2
        ? 'Contained hidden bidirectional override characters.'
        : 'Used zero-width characters to obfuscate text inside words.';
    alerts.push(stealthAlertFor(scan.cleaned.slice(0, promptAlertLimits.quote), reason, maxTerms));
  }
  return { cleaned: scan.cleaned, alerts };
}

/** Whether a single fit sentence or item contains neither an injection rule nor a trap word. */
export const isCleanFitText = (line: string, avoidTerms: ReadonlyArray<string>): boolean =>
  matchPromptRule(line) === null &&
  extractUnicodeStealth(line).alerts.length === 0 &&
  !avoidTerms.some((term) => containsTrapTerm(line, term));
