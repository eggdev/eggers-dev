/**
 * Pure lexical stemming, short/year qualifier extraction, and clause-level
 * number/unit parsing helpers for Studio chat metric grounding.
 */

const wordSet = (words: string) => new Set(words.split(' '));
const kvMap = (raw: string): Readonly<Record<string, string>> =>
  Object.fromEntries(raw.split(' ').map((pair) => pair.replaceAll('_', ' ').split('=')));

const stopWords = wordSet(
  'about across after all also and are as at be been before being between both but can could did during each for from had has have he her his how in into is it its more my of on or our per prefer she since some such than that the their them then there they this those to use used using very via want was we were what when where which while who whom whose why will with would you your',
);
const twoCharStopWords = wordSet(
  'am an as at be by bp do eg et ex gb go he hi hr hz ie if in is it kb ll mb me mo mr ms my no ns of oh ok on or pb pm re so tb to up ve vs we wk yr',
);
const metricRelRe =
  /(?:\b(down\s+to|up\s+to|(?:(?:no|not|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\s+)?(?:more|less|fewer|greater|higher|lower)\s+than|at\s+or\s+(?:below|under|above|over)|at\s+least|at\s+most|(?:(?:not|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\s+)?exceeding|beyond|short\s+of|approx(?:imately)?|about|roughly|around|nearly|almost|circa|by|to|from|under|below|over|above|within|at)|(?<![!=<>])(!==|===|<=|>=|!=|==|<>)|(?<![<>+*/%^&|~!?@#\\=-])(=)|(?<![<-])(<)|(?<![>-])(>)|([≤≥≦≧≠≢~≈∼≃≅≡≲≳±∓]))\s*$/iu;
const canonicalRels: Readonly<Record<string, string>> = Object.fromEntries(
  'down_to:to below:under less_than:under lower_than:under fewer_than:under short_of:under <:under above:over more_than:over greater_than:over higher_than:over exceeding:over beyond:over >:over up_to:at-most at_most:at-most at_or_below:at-most at_or_under:at-most not_exceeding:at-most no_more_than:at-most not_more_than:at-most no_greater_than:at-most not_greater_than:at-most no_higher_than:at-most not_higher_than:at-most <=:at-most ≤:at-most ≦:at-most ≲:at-most at_least:at-least at_or_above:at-least at_or_over:at-least no_less_than:at-least not_less_than:at-least no_fewer_than:at-least not_fewer_than:at-least no_lower_than:at-least not_lower_than:at-least >=:at-least ≥:at-least ≧:at-least ≳:at-least !=:not-equal !==:not-equal <>:not-equal ≠:not-equal ≢:not-equal ==:equal ===:equal =:equal ≡:equal ~:approx ≈:approx ∼:approx ≃:approx ≅:approx approx:approx approximately:approx about:approx roughly:approx around:approx nearly:approx almost:approx circa:approx ±:plus-minus ∓:plus-minus'
    .split(' ')
    .map((pair) => pair.replaceAll('_', ' ').split(':')),
);
const canonicalRel = (raw: string): string => {
  const norm = raw
    .toLowerCase()
    .replaceAll(/\s+/gu, ' ')
    .replace(/^(?:isn|aren|wasn|weren)['’]t /u, 'not ')
    .trim();
  return canonicalRels[norm] ?? norm;
};
const unitAliases = kvMap(
  '%=% percent=% pct=% percentage=% ms=ms millisecond=ms milliseconds=ms s=sec sec=sec secs=sec second=sec seconds=sec min=min mins=min minute=min minutes=min h=hr hr=hr hrs=hr hour=hr hours=hr d=day day=day days=day wk=week wks=week week=week weeks=week mo=month mos=month month=month months=month yr=year yrs=year year=year years=year k=k thousand=k m=m mm=m million=m b=b bn=b billion=b x=x bp=bps bps=bps',
);
const unitScaleAliases = new Set(['k', 'm', 'b']);
const unitConnectors = wordSet(
  'the a an of more less plus or and approx approximately about around',
);
const scopePrepWords = wordSet('in on at for across during within under over from');
const hardBoundaryWords = wordSet(
  'by with to via using through after before without than into onto that which while when where whilst alongside plus versus vs or nor besides except including excluding minus between among against toward towards together coupled combined accompanied wherein whereby also furthermore moreover additionally meanwhile simultaneously concurrently',
);
const clauseBoundaryWords = new Set([...scopePrepWords, ...hardBoundaryWords]);
const rightTailVerbs = wordSet(
  'cutting reducing lowering dropping decreasing shrinking minimizing eliminating slashing halving increasing raising growing boosting expanding maximizing doubling tripling achieving saving improving optimizing delivering maintaining causing preventing avoiding removing fixing',
);
const subjectExclusions = new Set([
  ...Object.keys(unitAliases),
  ...wordSet(
    'yes well sure okay ok around approx approximately roughly nearly almost circa down up more less least most under below over above within now just only even still already later further today yesterday earlier soon always often seldom never ever here there once twice first second third last next then ago negative minus cut cuts cutting reduce reduced reduces reducing lower lowered lowers lowering drop dropped drops dropping decrease decreased decreases decreasing fell fall increase increased increases increasing raise raised raises raising grow grew grown growth boost boosted expand maximize rise rose spike double triple high slow long large build built ship shipped achieve achieved keep kept save saved improve improved optimize scale scaled handle handled process processed run ran serve served reach reached deliver delivered maintain maintained manage managed led drove drive bring brings bringing brought create created add added remove removed fix fixed move moved went got get make made take took hit stop stopped compare compared compares comparing compar contrast contrasted contrasting oppos oppose opposed relative versus',
  ),
]);
const nonAdverbLy = wordSet(
  'anomaly assembly daily family hourly monopoly monthly quarterly rally reply supply weekly yearly',
);
const unarySignRe =
  /(?<![\p{L}\p{N})%−-])(?:([-−+])\s*[$€£¥]?|[$€£¥]\s*([-−+])\s*|(negative|minus)\s+[$€£¥]?)$/iu;
const rangeLeftRe =
  /\d(?:[.,]\d+)?(?:%|(?:[℃℉]|°?[\p{L}]{1,6})|\s(?:k|m|mm|b|bn|ms|s|sec|secs|seconds?|min|mins|minutes?|h|hr|hrs|hours?|d|days?|wk|wks|weeks?|mo|mos|months?|yr|yrs|years?|x|bp|bps|kb|mb|gb|tb|pb|rps|qps|tps|us|ns|hz|khz|mhz|ghz))?$/iu;

const isShortQualifierToken = (raw: string, low: string): boolean =>
  raw.length === 2 &&
  /^[\p{L}]{2}$/u.test(raw) &&
  !twoCharStopWords.has(low) &&
  (low !== 'us' || /^[\p{Lu}]{2}$/u.test(raw));

const relPeriodRe =
  /\b(this|current|present|last|previous|prior|past|next|upcoming|following|earlier|recent|first|second|third|fourth|final)\s+(?:(fiscal|calendar)[\s-]+)?(quarter|quarters|year|years|month|months|week|weeks|half|halves|sprint|sprints|cycle|cycles|term|terms|period|periods|season|seasons|semester|semesters|decade|decades|fy|q[1-4]|h[12])\b/giu;
const relPeriodModAliases = kvMap(
  'current=this present=this previous=last prior=last past=last upcoming=next following=next',
);
const relPeriodUnitAliases = kvMap(
  'quarters=quarter years=year months=month weeks=week halves=half sprints=sprint cycles=cycle terms=term periods=period seasons=season semesters=semester decades=decade',
);
const relPeriodStemRe =
  /^(?:this|last|next|earlier|recent|first|second|third|fourth|final)-(?:(?:fiscal|calendar)-)?(?:quarter|year|month|week|half|sprint|cycle|term|period|season|semester|decade|fy|q[1-4]|h[12])$/u;

export function extractChatRelativePeriods(text: string): {
  readonly stripped: string;
  readonly periodStems: ReadonlyArray<string>;
} {
  const periodStems: Array<string> = [];
  const stripped = text.replace(relPeriodRe, (_, m: string, k: string | undefined, u: string) => {
    const mod = relPeriodModAliases[m.toLowerCase()] ?? m.toLowerCase();
    const unit = relPeriodUnitAliases[u.toLowerCase()] ?? u.toLowerCase();
    const kind = k?.toLowerCase();
    periodStems.push(kind ? `${mod}-${kind}-${unit}` : `${mod}-${unit}`);
    return kind ? `${k} ${u}` : u;
  });
  return { stripped, periodStems };
}

export const normalizeChatRelativePeriods = (text: string): string =>
  text.replace(relPeriodRe, (_, m: string, k: string | undefined, u: string) => {
    const mod = relPeriodModAliases[m.toLowerCase()] ?? m.toLowerCase();
    const unit = relPeriodUnitAliases[u.toLowerCase()] ?? u.toLowerCase();
    const kind = k?.toLowerCase() ?? '';
    return `${mod}${kind}${unit} ${k ? `${k} ` : ''}${u}`;
  });

export const isQualifierStem = (tok: string): boolean =>
  /^(?:19|20)\d{2}$/u.test(tok) || /^(?:[1-4]q|[12]h)$/u.test(tok) || relPeriodStemRe.test(tok);

export const isShortOrPeriodQualifier = (tok: string): boolean =>
  isQualifierStem(tok) ||
  (tok.length === 2 && /^[\p{L}]{2}$/u.test(tok)) ||
  (/^\p{L}/u.test(tok) && /\d/u.test(tok));

const isQualifierNumMatch = (match: RegExpExecArray, sign: string): boolean =>
  sign === '' &&
  (((match[2] ?? '') === '' && /^(?:19|20)\d{2}$/u.test(match[1] ?? '')) ||
    /^(?:[1-4]Q|[12]H)$/u.test(match[0]));

export const stripListBullets = (text: string): string =>
  text
    .replaceAll(/^[ \t]*[-+*][ \t]+/gmu, '')
    .replaceAll(/\bapprox\.(?=\s*(?:[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?)?\d)/giu, 'approx')
    .replaceAll(/\bplus(?:\s+or\s+|[-/])minus(?=\s*(?:[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?)?\d)/giu, '±')
    .replaceAll(
      /\bat\s+or\s+(?:(below|under)|(above|over))(?=\s*(?:[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?)?\d)/giu,
      (_, lo) => (lo ? '≤' : '≥'),
    );

export function signOf(text: string, at: number, floor = 0): readonly ['' | '-' | '+', string] {
  const before = text.slice(floor, at);
  const hit = unarySignRe.exec(before);
  if (!hit) {
    return ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()];
  }
  const raw = hit[1] ?? hit[2] ?? hit[3] ?? '';
  const head = before.slice(0, hit.index).trimEnd();
  if (
    (raw === '-' || raw === '+') &&
    /\s/u.test(hit[0].slice(hit[0].indexOf(raw) + 1)) &&
    rangeLeftRe.test(head)
  ) {
    return ['', before.replace(/[$€£¥]\s*$/u, '').trimEnd()];
  }
  return [raw === '+' ? '+' : '-', head];
}

function stemWord(word: string): string {
  const low = word.toLowerCase();
  if (low.length >= 6 && low.endsWith('ing')) {
    return low.slice(0, -3);
  }
  if (low.length >= 6 && low.endsWith('ers')) {
    return low.slice(0, -3);
  }
  if (low.length >= 6 && low.endsWith('er')) {
    return low.slice(0, -2);
  }
  if (low.length >= 5 && low.endsWith('ed')) {
    return low.slice(0, -2);
  }
  if (low.length >= 5 && low.endsWith('ies')) {
    return `${low.slice(0, -3)}y`;
  }
  if (low.length >= 5 && low.endsWith('es')) {
    return low.slice(0, -2);
  }
  if (low.length >= 4 && low.endsWith('s')) {
    return low.slice(0, -1);
  }
  return low;
}

export function subjectStemsOf(text: string): ReadonlySet<string> {
  const { stripped, periodStems } = extractChatRelativePeriods(text);
  const out = new Set<string>();
  for (const [raw] of stripped.matchAll(/[\p{L}\p{N}]+/gu)) {
    const low = raw.toLowerCase();
    if (/^\d/u.test(low)) {
      continue;
    }
    if (isShortQualifierToken(raw, low) || (/^\p{L}[\p{L}\p{N}]*$/u.test(low) && /\d/u.test(low))) {
      if (!subjectExclusions.has(low)) {
        out.add(low);
      }
      continue;
    }
    if (low.length < 3 || stopWords.has(low)) {
      continue;
    }
    const stemmed = stemWord(low);
    if (
      subjectExclusions.has(low) ||
      subjectExclusions.has(stemmed) ||
      (stemmed.length >= 5 && stemmed.endsWith('ly') && !nonAdverbLy.has(stemmed))
    ) {
      continue;
    }
    out.add(stemmed);
  }
  for (const periodStem of periodStems) {
    out.add(periodStem);
  }
  return out;
}

export type ChatOccurrence = {
  readonly digits: string;
  readonly plus: boolean;
  readonly rel: string;
  readonly qualifier?: string;
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
  readonly subjectStems: ReadonlySet<string>;
  readonly tailStems: ReadonlySet<string>;
};

function tailUnitsOf(
  tail: string,
  digits: string,
  aliasPairs: Array<string>,
  nounPairs: Array<string>,
) {
  const clause = tail.split(/[.!?,;:()[\]{}\n]|\d/u, 1)[0] ?? '';
  for (const m of clause.matchAll(/[\p{L}]{2,}/gu)) {
    const lower = m[0].toLowerCase();
    if (clauseBoundaryWords.has(lower)) {
      break;
    }
    if (unitConnectors.has(lower) || lower.endsWith('ly')) {
      continue;
    }
    const alias = unitAliases[lower];
    if (alias) {
      aliasPairs.push(`${digits}|${alias}`);
      if (!unitScaleAliases.has(alias)) {
        break;
      }
      continue;
    }
    nounPairs.push(`${digits}|${stemWord(lower)}`);
    if (nounPairs.length >= 2) {
      break;
    }
  }
}

function rightTailEnd(clauseText: string, afterIdx: number, nextIdx: number): number {
  for (const m of clauseText.slice(afterIdx, nextIdx).matchAll(/[a-zA-Z]{2,}/gu)) {
    const lower = m[0].toLowerCase();
    if (clauseBoundaryWords.has(lower) || rightTailVerbs.has(lower)) {
      return afterIdx + m.index;
    }
  }
  return nextIdx;
}

function extractChatScopeTailStems(
  clauseText: string,
  coreEnd: number,
  nextIdx: number,
): ReadonlySet<string> {
  if (coreEnd >= nextIdx) {
    return new Set();
  }
  const rest = clauseText.slice(coreEnd, nextIdx);
  const words = [...rest.matchAll(/[a-zA-Z]{2,}/gu)];
  const first = words[0];
  if (!first || !scopePrepWords.has(first[0].toLowerCase())) {
    return new Set();
  }
  const stop = words.find((w) => {
    const lower = w[0].toLowerCase();
    return hardBoundaryWords.has(lower) || rightTailVerbs.has(lower);
  });
  return subjectStemsOf(stop ? rest.slice(0, stop.index) : rest);
}

const isDateJoiner = (between: string): boolean => /^\s*[-/]\s*$/u.test(between);

type MatchMeta = {
  readonly match: RegExpExecArray;
  readonly sign: '' | '-' | '+';
  readonly head: string;
  readonly qualifier: string | undefined;
};

function buildChatMatchStems(
  clauseText: string,
  meta: ReadonlyArray<MatchMeta>,
  idx: number,
): { readonly subjectStems: ReadonlySet<string>; readonly tailStems: ReadonlySet<string> } {
  const cur = meta[idx];
  if (!cur) {
    return { subjectStems: new Set(), tailStems: new Set() };
  }
  const prev = meta[idx - 1];
  const next = meta[idx + 1];
  const winStart = prev ? prev.match.index + prev.match[0].length : 0;
  const after = cur.match.index + cur.match[0].length;
  const nextIdx = next ? next.match.index : clauseText.length;
  const winEnd = rightTailEnd(clauseText, after, nextIdx);
  const stems = new Set(subjectStemsOf(clauseText.slice(winStart, winEnd)));
  if (cur.qualifier !== undefined) {
    stems.delete(cur.qualifier);
    return { subjectStems: stems, tailStems: new Set() };
  }
  if (
    prev?.qualifier !== undefined &&
    !isDateJoiner(clauseText.slice(prev.match.index + prev.match[0].length, cur.match.index))
  ) {
    stems.add(prev.qualifier);
  }
  if (next?.qualifier !== undefined && !isDateJoiner(clauseText.slice(after, next.match.index))) {
    stems.add(next.qualifier);
  }
  const allowScopeTail = next === undefined || next.qualifier !== undefined;
  return {
    subjectStems: stems,
    tailStems: allowScopeTail ? extractChatScopeTailStems(clauseText, winEnd, nextIdx) : new Set(),
  };
}

const emptyChatStems: ReadonlySet<string> = new Set();
const mergeChatTail = (a: ReadonlySet<string>, b: ReadonlySet<string>): ReadonlySet<string> =>
  b.size === 0 ? a : new Set([...a, ...b]);

export function clauseOccurrencesOf(clauseText: string): ReadonlyArray<ChatOccurrence> {
  const matches = [
    ...clauseText.matchAll(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)(%|°?[\p{L}]+|[℃℉])?(?![\p{L}\p{N}])/gu,
    ),
  ];
  const meta: Array<MatchMeta> = matches.map((match, idx) => {
    const [sign, head] = signOf(
      clauseText,
      match.index,
      idx > 0 ? (matches[idx - 1]?.index ?? 0) : 0,
    );
    return {
      match,
      sign,
      head,
      qualifier: isQualifierNumMatch(match, sign) ? match[0].toLowerCase() : undefined,
    };
  });
  const occs = meta.map((cur, idx) => {
    const digits = `${cur.sign === '-' ? '-' : ''}${(cur.match[1] ?? '').replaceAll(',', '')}`;
    const attached = (cur.match[2] ?? '').toLowerCase();
    const attachedUnit = cur.qualifier ? undefined : unitAliases[attached];
    const { subjectStems, tailStems } = buildChatMatchStems(clauseText, meta, idx);
    const aliasPairs: Array<string> = [];
    const nounPairs: Array<string> = [];
    if (attachedUnit) {
      aliasPairs.push(`${digits}|${attachedUnit}`);
    } else if (attached !== '' && cur.qualifier === undefined) {
      aliasPairs.push(`${digits}|${stemWord(attached)}`);
    }
    if (
      cur.qualifier === undefined &&
      (attached === '' || (attachedUnit !== undefined && unitScaleAliases.has(attachedUnit)))
    ) {
      const after = cur.match.index + cur.match[0].length;
      const nextIdx = meta[idx + 1]?.match.index ?? clauseText.length;
      tailUnitsOf(clauseText.slice(after, nextIdx), digits, aliasPairs, nounPairs);
    }
    return {
      digits,
      plus: cur.sign === '+',
      rel: canonicalRel(metricRelRe.exec(cur.head)?.slice(1).find(Boolean) ?? ''),
      ...(cur.qualifier ? { qualifier: cur.qualifier } : {}),
      aliasPairs,
      nounPairs,
      subjectStems,
      tailStems,
    };
  });
  const lastNonQual = occs.findLast((o) => o.qualifier === undefined);
  const lastMeta = meta.at(-1);
  const trailing = lastMeta?.qualifier
    ? extractChatScopeTailStems(
        clauseText,
        rightTailEnd(
          clauseText,
          lastMeta.match.index + lastMeta.match[0].length,
          clauseText.length,
        ),
        clauseText.length,
      )
    : emptyChatStems;
  const sharedClauseTail = mergeChatTail(lastNonQual?.tailStems ?? emptyChatStems, trailing);
  if (sharedClauseTail.size === 0) {
    return occs;
  }
  return occs.map((occ) =>
    occ.qualifier === undefined
      ? { ...occ, tailStems: mergeChatTail(occ.tailStems, sharedClauseTail) }
      : occ,
  );
}
