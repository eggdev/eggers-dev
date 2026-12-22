import * as Technologies from '@repo/bank/contract/technologies';
import * as PrepGroundingRel from '@repo/jobs/contract/prep-grounding-rel';

/**
 * Pure lexical stemming, inflation detection, short/year qualifier parsing,
 * and clause-level number/unit extraction helpers for grounding checks.
 */

const wordSet = (words: string) => new Set(words.split(' '));
const kvMap = (raw: string): Readonly<globalThis.Record<string, string>> =>
  Object.fromEntries(raw.split(' ').map((pair) => pair.replaceAll('_', ' ').split('=')));
export const functionWords = wordSet(
  'about across actually after all also and are as basically because been before being between both but can could compared contrast did during each for frankly from had has have honestly how into its okay onto opposed our relative since some such sure than that the their them then there they through use used using versus very via was were well what when where whereas which while will with would yes you your',
);
const twoCharStopWords = wordSet(
  'am an as at be by bp do eg et ex gb go he hi hr hz ie if in is it kb ll mb me mo mr ms my no ns of oh ok on or pb pm re so tb to up ve vs we wk yr',
);
export const inflationTerms: ReadonlyArray<RegExp> = [
  ...'founded ceo cto cfo coo executive division department patented architected managed hired mentored supervised directed spearheaded oversaw pioneered invented orchestrated'
    .split(' ')
    .map((word) => new RegExp(String.raw`\b${word}\b`, 'iu')),
  /\b(?:co-?founded|vp|svp|evp|company-?wide|org(?:anization)?-?wide|phd|doctorate|single-?handedly)\b/iu,
  /\b(?:entire|whole)\s+company\b/iu,
  /\b(?:built|created)\s+from\s+scratch\b/iu,
  /\bled\s+(?:a|an|the|our|my|\d+|teams?|orgs?|engineering|compan(?:y|ies)|migration|effort|project)\b/iu,
];

/** Whether `text` names a technology outside confirmed bank technologies and allowed missing list. */
export const namesUnconfirmed = (
  text: string,
  confirmed: ReadonlySet<string>,
  missing: ReadonlyArray<string>,
): boolean =>
  [...Technologies.findTechnologies([text]), ...Technologies.checkedNames(missing, [text])].some(
    (m) => !confirmed.has(m.key),
  );

const stemRules: ReadonlyArray<readonly [number, string, string]> =
  '6:ing: 6:ers: 6:er: 5:ed: 5:ies:y 5:es: 4:s:'
    .split(' ')
    .map((e) => [Number(e.split(':')[0]), e.split(':')[1] ?? '', e.split(':')[2] ?? ''] as const);

/** Normalizes an English word token into a coarse morphological stem. */
export function stem(word: string): string {
  const low = word.toLowerCase();
  const hit = stemRules.find(([min, suf]) => low.length >= min && low.endsWith(suf));
  const base = hit ? `${low.slice(0, -hit[1].length)}${hit[2]}` : low;
  return base.length >= 5 && base.endsWith('e') ? base.slice(0, -1) : base;
}

/** Whether a 2-letter raw token is a short qualifier like `US` or `UK` rather than a function word or unit. */
export const isShortQualifierToken = (raw: string, low: string): boolean =>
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

function extractRelativePeriods(text: string) {
  const periodStems: string[] = [];
  const stripped = text.replace(relPeriodRe, (_, m: string, k: string | undefined, u: string) => {
    const mod = relPeriodModAliases[m.toLowerCase()] ?? m.toLowerCase();
    const unit = relPeriodUnitAliases[u.toLowerCase()] ?? u.toLowerCase();
    const kind = k?.toLowerCase();
    periodStems.push(kind ? `${mod}-${kind}-${unit}` : `${mod}-${unit}`);
    return kind ? `${k} ${u}` : u;
  });
  return { stripped, periodStems };
}

/** Whether a normalized stem represents a year or fiscal period qualifier (`2024`, `1h`, `2q`). */
export const isQualifierStem = (tok: string): boolean =>
  /^(?:19|20)\d{2}$/u.test(tok) || /^(?:[1-4]q|[12]h)$/u.test(tok) || relPeriodStemRe.test(tok);

/** Whether a normalized subject stem acts as a short country/period/year qualifier (`us`, `uk`, `q1`, `2024`). */
export const isShortOrPeriodQualifier = (tok: string): boolean =>
  isQualifierStem(tok) ||
  (tok.length === 2 && /^[\p{L}]{2}$/u.test(tok)) ||
  (/^\p{L}/u.test(tok) && /\d/u.test(tok));

/** Whether a numeric match (`year` or uppercase `1H`/`2H`/`1Q`–`4Q`) acts as a qualifier rather than a metric. */
export const isQualifierNumMatch = (match: RegExpExecArray, sign: string): boolean =>
  sign === '' &&
  (((match[2] ?? '') === '' && /^(?:19|20)\d{2}$/u.test(match[1] ?? '')) ||
    /^(?:[1-4]Q|[12]H)$/u.test(match[0]));

/** Normalized topic stems of `text`, preserving digits and short country/period qualifiers (`US`, `UK`). */
export const topicStemsOf = (text: string): ReadonlyArray<string> => {
  const { stripped, periodStems } = extractRelativePeriods(text);
  const stems: string[] = [...periodStems];
  for (const [raw] of stripped.matchAll(/[\p{L}\p{N}]+/gu)) {
    const low = raw.toLowerCase();
    if (/\d/u.test(raw) || isShortQualifierToken(raw, low)) {
      stems.push(low);
    } else if (low.length >= 3 && !functionWords.has(low)) {
      stems.push(stem(low));
    }
  }
  return [...new Set(stems)];
};
/** Counts shared and total topic stems between `candidate` and `sources`. */
export function sharedStemStats(candidate: string, sources: ReadonlyArray<string>) {
  const cand = topicStemsOf(candidate);
  const srcSet = new Set(sources.flatMap(topicStemsOf));
  return {
    shared: cand.filter((t) => srcSet.has(t)).length,
    total: cand.length,
    sourceCount: srcSet.size,
  };
}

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

/** Every numeric token in `text`, stripped of thousands separators and preserving unary minus. */
export const numbersIn = (text: string): ReadonlyArray<string> => {
  const clean = PrepGroundingRel.stripListBullets(text);
  const ms = [...clean.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)];
  return ms.map(
    (m, i) =>
      `${PrepGroundingRel.signOf(clean, m.index, i > 0 ? (ms[i - 1]?.index ?? 0) : 0)[0] === '-' ? '-' : ''}${m[0].replaceAll(',', '')}`,
  );
};

export type NumberOccurrence = {
  readonly digits: string;
  readonly plus: boolean;
  readonly rel: string;
  readonly qualifier?: string;
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
  readonly subjectStems: ReadonlySet<string>;
  readonly tailStems: ReadonlySet<string>;
};

const unitSubjectExclusions = new Set([
  ...Object.keys(unitAliases).map((k) => stem(k)),
  ...Object.keys(unitAliases),
  ...wordSet(
    'yes well sure okay ok around approx approximately roughly nearly almost circa down up more less least most under below over above abov exceed exceeds exceeded exceeding within now just only even still already later further today yesterday earlier soon always often seldom never ever here there once twice first second third last next then ago negative minus this cut cuts cutting cutt reduc reduct lower drop drops dropping dropp decreas shrink shrank shrunk minim elimin slash halv fell fall fast short small increas rais grow grew grown growth boost expand maxim ris rose spik doubl tripl high slow long larg built build ship shipping shipp achiev kept keep sav improv optim scal handl process ran run running runn serv reach deliv maintain manag led drove driv bring brings bringing brought creat add remov fix mov went got gett mad mak took tak hit hitting hitt stop stopping stopp compare compared compares comparing compar contrast contrasted contrasting oppos oppose opposed relative versus',
  ),
]);
const nonAdverbLyStems = wordSet(
  'anomaly assembly daily family hourly monopoly monthly quarterly rally reply supply weekly yearly',
);
const rightTailVerbs = wordSet(
  'cutting reducing lowering dropping decreasing shrinking minimizing eliminating slashing halving increasing raising growing boosting expanding maximizing doubling tripling achieving saving improving optimizing delivering maintaining causing preventing avoiding removing fixing',
);
const isSubjStem = (t: string) =>
  !/^\d/u.test(t) &&
  !unitSubjectExclusions.has(t) &&
  !(t.length >= 5 && t.endsWith('ly') && !nonAdverbLyStems.has(t));
export const clauseSubjectStemsOf = (text: string): ReadonlySet<string> =>
  new Set(topicStemsOf(text).filter(isSubjStem));

function collectTailUnits(tail: string, digits: string, aliasPairs: string[], nounPairs: string[]) {
  const clause = tail.split(/[.!?,;:()[\]{}\n]|\d/u, 1)[0] ?? '';
  for (const wordMatch of clause.matchAll(/[\p{L}]{2,}/gu)) {
    const lower = wordMatch[0].toLowerCase();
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
    nounPairs.push(`${digits}|${stem(lower)}`);
    if (nounPairs.length >= 2) {
      break;
    }
  }
}

function rightTailEnd(clauseText: string, afterNumIdx: number, nextMatchIdx: number): number {
  const span = clauseText.slice(afterNumIdx, nextMatchIdx);
  for (const wordMatch of span.matchAll(/[a-zA-Z]{2,}/gu)) {
    const lower = wordMatch[0].toLowerCase();
    if (clauseBoundaryWords.has(lower) || rightTailVerbs.has(lower)) {
      return afterNumIdx + wordMatch.index;
    }
  }
  return nextMatchIdx;
}

const emptyStems: ReadonlySet<string> = new Set();
function extractScopeTailStems(clauseText: string, coreEnd: number, nextMatchIdx: number) {
  if (coreEnd >= nextMatchIdx) {
    return emptyStems;
  }
  const rest = clauseText.slice(coreEnd, nextMatchIdx);
  const words = [...rest.matchAll(/[a-zA-Z]{2,}/gu)];
  if (!words[0] || !scopePrepWords.has(words[0][0].toLowerCase())) {
    return emptyStems;
  }
  const stop = words.find((w) => {
    const low = w[0].toLowerCase();
    return hardBoundaryWords.has(low) || rightTailVerbs.has(low);
  });
  return clauseSubjectStemsOf(stop ? rest.slice(0, stop.index) : rest);
}

const isDateJoiner = (between: string): boolean => /^\s*[-/]\s*$/u.test(between);
type MatchMeta = {
  readonly match: RegExpExecArray;
  readonly sign: '' | '-' | '+';
  readonly head: string;
  readonly qualifier: string | undefined;
};

function buildMatchStems(clauseText: string, meta: ReadonlyArray<MatchMeta>, idx: number) {
  const cur = meta[idx];
  if (!cur) {
    return { subjectStems: emptyStems, tailStems: emptyStems };
  }
  const [prev, next] = [meta[idx - 1], meta[idx + 1]];
  const after = cur.match.index + cur.match[0].length;
  const nextIdx = next ? next.match.index : clauseText.length;
  const winEnd = rightTailEnd(clauseText, after, nextIdx);
  const stems = new Set(
    clauseSubjectStemsOf(
      clauseText.slice(prev ? prev.match.index + prev.match[0].length : 0, winEnd),
    ),
  );
  if (cur.qualifier !== undefined) {
    stems.delete(cur.qualifier);
    return { subjectStems: stems, tailStems: emptyStems };
  }
  if (
    prev?.qualifier &&
    !isDateJoiner(clauseText.slice(prev.match.index + prev.match[0].length, cur.match.index))
  ) {
    stems.add(prev.qualifier);
  }
  if (next?.qualifier && !isDateJoiner(clauseText.slice(after, next.match.index))) {
    stems.add(next.qualifier);
  }
  return {
    subjectStems: stems,
    tailStems:
      !next || next.qualifier ? extractScopeTailStems(clauseText, winEnd, nextIdx) : emptyStems,
  };
}

const mergeTail = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  b.size === 0 ? a : new Set([...a, ...b]);
const trailingAfterLastQual = (clauseText: string, last: MatchMeta | undefined) =>
  last?.qualifier
    ? extractScopeTailStems(
        clauseText,
        rightTailEnd(clauseText, last.match.index + last.match[0].length, clauseText.length),
        clauseText.length,
      )
    : emptyStems;

export function clauseNumberOccurrencesOf(clauseText: string): ReadonlyArray<NumberOccurrence> {
  const matches = [
    ...clauseText.matchAll(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)(%|°?[\p{L}]+|[℃℉])?(?![\p{L}\p{N}])/gu,
    ),
  ];
  const meta: MatchMeta[] = matches.map((match, idx) => {
    const [sign, head] = PrepGroundingRel.signOf(
      clauseText,
      match.index,
      matches[idx - 1]?.index ?? 0,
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
    const { subjectStems, tailStems } = buildMatchStems(clauseText, meta, idx);
    const aliasPairs: string[] = [];
    const nounPairs: string[] = [];
    if (attachedUnit) {
      aliasPairs.push(`${digits}|${attachedUnit}`);
    } else if (attached !== '' && !cur.qualifier) {
      aliasPairs.push(`${digits}|${stem(attached)}`);
    }
    if (
      !cur.qualifier &&
      (attached === '' || (attachedUnit && unitScaleAliases.has(attachedUnit)))
    ) {
      collectTailUnits(
        clauseText.slice(
          cur.match.index + cur.match[0].length,
          meta[idx + 1]?.match.index ?? clauseText.length,
        ),
        digits,
        aliasPairs,
        nounPairs,
      );
    }
    return {
      digits,
      plus: cur.sign === '+',
      rel: PrepGroundingRel.extractMetricRel(cur.head),
      ...(cur.qualifier ? { qualifier: cur.qualifier } : {}),
      aliasPairs,
      nounPairs,
      subjectStems,
      tailStems,
    };
  });
  const lastNonQual = occs.findLast((o) => o.qualifier === undefined);
  const sharedClauseTail = mergeTail(
    lastNonQual?.tailStems ?? emptyStems,
    trailingAfterLastQual(clauseText, meta.at(-1)),
  );
  return sharedClauseTail.size === 0
    ? occs
    : occs.map((occ) =>
        occ.qualifier === undefined
          ? { ...occ, tailStems: mergeTail(occ.tailStems, sharedClauseTail) }
          : occ,
      );
}

const isStrictSub = (sub: ReadonlySet<string>, sup: ReadonlySet<string>): boolean =>
  sub.size > 0 && sup.size > sub.size && [...sub].every((s) => sup.has(s));

/** Expands qualified resolved stems with matching carry or previous-sentence qualifiers. */
export function expandQualified(
  res: ReadonlySet<string>,
  carry: ReadonlySet<string>,
  sent: ReadonlySet<string>,
  prev: ReadonlySet<string>,
): ReadonlySet<string> {
  if (isStrictSub(res, carry)) {
    return carry;
  }
  if (carry.size > 0 || sent.size > 0) {
    return res;
  }
  if (isStrictSub(res, prev)) {
    return prev;
  }
  if (
    res.size > 0 &&
    prev.size > 0 &&
    [...prev].every(isQualifierStem) &&
    ![...res].some(isQualifierStem)
  ) {
    return new Set([...prev, ...res]);
  }
  return res;
}

/** Merges non-qualifier head nouns from `base` or `fallback` when `resolved` holds only qualifiers. */
export function mergeNonQualifiers(
  resolved: ReadonlySet<string>,
  base: ReadonlySet<string>,
  fallback?: ReadonlySet<string>,
): ReadonlySet<string> {
  if (resolved.size === 0 || ![...resolved].every(isShortOrPeriodQualifier)) {
    return resolved;
  }
  const srcBase = [...base].some((s) => !isShortOrPeriodQualifier(s)) ? base : (fallback ?? base);
  const nouns = [...srcBase].filter((s) => !isShortOrPeriodQualifier(s));
  return nouns.length > 0 ? new Set([...nouns, ...resolved]) : resolved;
}

export const numberClauseSplitRe =
  /([•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎…\u2012\u2015\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF]+|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?:={4,}|-{2,}>?|<-{2,}>?|<-+>|->|=>|>{2,}|<{2,}|≫{2,}|≪{2,}|&{2,})(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?!\++(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|<\/[a-z])(?:[<>+*/^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]|(?<!\d)%)[<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])=(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<!\s)\s+(?:=|\/{2,}|[#@^\\_]+|\++|\*+)\s+(?!\s|[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)|[>≫≪~≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬](?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|<(?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d))|>|\/?[a-z])|(?<!\?)\?+(?![?=])|(?<!!)!+(?![!=])|[;–—\n]+|[()[\]]+|(?<!\d)[.,]+|(?<=\d)[.,]+(?!\d)|(?<![\d:]):+(?![:=])|(?<=\d):+(?![\d:=])|(?<!\|)\|+(?![|=])|(?:(?![°©®™¦\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}){1,64}|(?:(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≢≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{Sm}){1,64}|(?<!\s)\s+&(?!&|=)\s+|(?<!\s)(?:\s+\/(?!=)\s*|\/(?:\s+|(?=[([])))|(?<=[)\]])\/\s*|(?:^|(?<=\s))-(?!\s*[\d$€£¥])\s*|(?<!\s)\s*-(?!\s*[\d$€£¥])(?=\s|$|[.,;:!?])|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|whenever|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b)/iu;
