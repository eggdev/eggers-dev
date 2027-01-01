const knownEmployerPattern =
  /\b(?:bar\s+savvy|lv\s+collective|warner\s+bros(?:\.\s*discovery)?|nba\.com|league\s+pass)\b/giu;
export const sentenceBreakPattern = /(?<!\bNBA|\bBros)[.!?]+(?=\s|$)|;/giu;

const monthTokenSource = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*';
const datePointSource = `(?:${monthTokenSource}\\s+)?\\d{4}`;
const dateRangeGlobalPattern = new RegExp(
  `(?:\\bfrom\\s+)?(${datePointSource})\\s*(?:[–—-]|\\bto\\b|\\bthrough\\b|\\buntil\\b)\\s*(Present|${datePointSource})\\b|\\bbetween\\s+(${datePointSource})\\s+and\\s+(Present|${datePointSource})\\b`,
  'giu',
);
const sinceDateGlobalPattern = new RegExp(`\\bsince\\s+(${datePointSource})\\b`, 'giu');
const fromStartGlobalPattern = new RegExp(
  `\\b(?:from|starting(?:\\s+in)?|began(?:\\s+in)?|joined(?:\\s+in)?)\\s+(${datePointSource})\\b`,
  'giu',
);
const untilEndGlobalPattern = new RegExp(
  `\\b(?:until|through)\\s+(Present|${datePointSource})\\b`,
  'giu',
);
const pointDateGlobalPattern = new RegExp(
  `(?:\\b(?:in|during)\\s+|\\(\\s*|,\\s*)(${datePointSource})(?=\\s*\\)|\\b)(?!\\s*(?:[–—-]|\\bto\\b|\\bthrough\\b|\\buntil\\b))`,
  'giu',
);
const immediateDateBridgePattern =
  /^(?:\s*(?:&|and)\s*(?:league\s+pass|nba\.com))?\s*(?:,\s*)?\(?$/iu;
const careerWideBridgePattern = /\b(?:roles|software|experience|systems|applications)\b/iu;

const monthIndexByPrefix: Readonly<globalThis.Record<string, number>> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

export type EntitySpan = {
  readonly raw: string;
  readonly key: string;
  readonly start: number;
  readonly end: number;
};

type ParsedDateSpec = {
  readonly minYm: number;
  readonly maxYm: number;
  readonly isPresent: boolean;
  readonly hasMonth: boolean;
};

export type EntityDateClaim = {
  readonly raw: string;
  readonly empKey: string;
  readonly startSpec: ParsedDateSpec;
  readonly endSpec: ParsedDateSpec | undefined;
  readonly kind: 'range' | 'since' | 'fromStart' | 'untilEnd' | 'point';
  readonly absStart: number;
  readonly absEnd: number;
};

type AttestedTimeline = {
  readonly startYm: number;
  readonly endYm: number;
  readonly openEnded: boolean;
};

function canonicalEmployerKey(raw: string): string {
  const low = raw.toLowerCase();
  if (low.startsWith('bar')) {
    return 'bar';
  }
  if (low.startsWith('lv')) {
    return 'lv';
  }
  if (low.startsWith('warner') || low.startsWith('nba') || low.startsWith('league')) {
    return 'nba';
  }
  return low.split(/\s+/u)[0] ?? low;
}

export function extractEntities(text: string): ReadonlyArray<EntitySpan> {
  return [...text.matchAll(knownEmployerPattern)].map((m) => ({
    raw: m[0],
    key: canonicalEmployerKey(m[0]),
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
  }));
}

function parseDateSpec(raw: string): ParsedDateSpec | undefined {
  const trimmed = raw.trim().toLowerCase().replaceAll(/\s+/gu, ' ');
  if (trimmed === 'present') {
    return { minYm: 9999 * 12, maxYm: 9999 * 12, isPresent: true, hasMonth: true };
  }
  const parts = trimmed.split(' ');
  if (parts.length === 1) {
    const yr = Number(parts[0]);
    return Number.isInteger(yr)
      ? { minYm: yr * 12 + 1, maxYm: yr * 12 + 12, isPresent: false, hasMonth: false }
      : undefined;
  }
  const mIdx = monthIndexByPrefix[(parts[0] ?? '').slice(0, 3)];
  const yr = Number(parts[1]);
  if (mIdx !== undefined && Number.isInteger(yr)) {
    const ym = yr * 12 + mIdx;
    return { minYm: ym, maxYm: ym, isPresent: false, hasMonth: true };
  }
  return undefined;
}

function resolveDateOwner(
  sentence: string,
  entities: ReadonlyArray<EntitySpan>,
  dStart: number,
  dEnd: number,
): EntitySpan | undefined {
  const left = entities.findLast((e) => e.end <= dStart);
  const right = entities.find((e) => e.start >= dEnd);
  if (left) {
    const betweenLeft = sentence.slice(left.end, dStart);
    if (!betweenLeft.includes(',') || immediateDateBridgePattern.test(betweenLeft)) {
      return left;
    }
    if (right && !sentence.slice(dEnd, right.start).includes(',')) {
      return right;
    }
    return careerWideBridgePattern.test(betweenLeft) ? undefined : left;
  }
  if (right) {
    const beforeRight = sentence.slice(0, right.start);
    const hasCareerLead = beforeRight.includes(',') && careerWideBridgePattern.test(beforeRight);
    return hasCareerLead ? undefined : right;
  }
  return undefined;
}

function addSingleSpecClaims(
  sentence: string,
  sentOffset: number,
  entities: ReadonlyArray<EntitySpan>,
  pattern: RegExp,
  kind: 'since' | 'fromStart' | 'untilEnd' | 'point',
  covered: { s: number; e: number }[],
  out: EntityDateClaim[],
): void {
  for (const m of sentence.matchAll(pattern)) {
    const s = m.index ?? 0;
    const e = s + m[0].length;
    if (covered.some((sp) => s < sp.e && e > sp.s)) {
      continue;
    }
    covered.push({ s, e });
    const owner = resolveDateOwner(sentence, entities, s, e);
    const spec = m[1] ? parseDateSpec(m[1]) : undefined;
    if (owner && spec) {
      const spanStart = Math.min(owner.start, s);
      const spanEnd = Math.max(owner.end, e);
      out.push({
        raw: sentence
          .slice(spanStart, spanEnd)
          .replace(/[);,.]+$/u, '')
          .trim(),
        empKey: owner.key,
        startSpec: spec,
        endSpec: kind === 'since' ? parseDateSpec('present') : undefined,
        kind,
        absStart: sentOffset + s,
        absEnd: sentOffset + e,
      });
    }
  }
}

function extractSentenceDateClaims(
  sentence: string,
  sentOffset: number,
  entities: ReadonlyArray<EntitySpan>,
): ReadonlyArray<EntityDateClaim> {
  const out: EntityDateClaim[] = [];
  const covered: { s: number; e: number }[] = [];
  for (const m of sentence.matchAll(dateRangeGlobalPattern)) {
    const s = m.index ?? 0;
    const e = s + m[0].length;
    covered.push({ s, e });
    const owner = resolveDateOwner(sentence, entities, s, e);
    const rawStart = m[1] ?? m[3];
    const rawEnd = m[2] ?? m[4];
    const startSpec = rawStart ? parseDateSpec(rawStart) : undefined;
    const endSpec = rawEnd ? parseDateSpec(rawEnd) : undefined;
    if (owner && startSpec && endSpec) {
      const spanStart = Math.min(owner.start, s);
      const spanEnd = Math.max(owner.end, e);
      out.push({
        raw: sentence
          .slice(spanStart, spanEnd)
          .replace(/[);,.]+$/u, '')
          .trim(),
        empKey: owner.key,
        startSpec,
        endSpec,
        kind: 'range',
        absStart: sentOffset + s,
        absEnd: sentOffset + e,
      });
    }
  }
  addSingleSpecClaims(
    sentence,
    sentOffset,
    entities,
    sinceDateGlobalPattern,
    'since',
    covered,
    out,
  );
  addSingleSpecClaims(
    sentence,
    sentOffset,
    entities,
    fromStartGlobalPattern,
    'fromStart',
    covered,
    out,
  );
  addSingleSpecClaims(
    sentence,
    sentOffset,
    entities,
    untilEndGlobalPattern,
    'untilEnd',
    covered,
    out,
  );
  addSingleSpecClaims(
    sentence,
    sentOffset,
    entities,
    pointDateGlobalPattern,
    'point',
    covered,
    out,
  );
  return out;
}

export function extractAllDateClaims(input: string): ReadonlyArray<EntityDateClaim> {
  const out: EntityDateClaim[] = [];
  let cursor = 0;
  for (const m of input.matchAll(/(?<!\bNBA|\bBros)[.!?]+(?=\s|$)|;/giu)) {
    const end = m.index ?? cursor;
    const sentence = input.slice(cursor, end);
    const entities = extractEntities(sentence);
    if (entities.length > 0) {
      out.push(...extractSentenceDateClaims(sentence, cursor, entities));
    }
    cursor = end + m[0].length;
  }
  if (cursor < input.length) {
    const sentence = input.slice(cursor);
    const entities = extractEntities(sentence);
    if (entities.length > 0) {
      out.push(...extractSentenceDateClaims(sentence, cursor, entities));
    }
  }
  return out;
}

function matchesStart(spec: ParsedDateSpec, startYm: number): boolean {
  return spec.hasMonth ? spec.minYm === startYm : spec.minYm <= startYm && startYm <= spec.maxYm;
}

function matchesEnd(spec: ParsedDateSpec, att: AttestedTimeline): boolean {
  if (spec.isPresent) {
    return att.openEnded;
  }
  if (att.openEnded) {
    return false;
  }
  return spec.hasMonth
    ? spec.maxYm === att.endYm
    : spec.minYm <= att.endYm && att.endYm <= spec.maxYm;
}

function buildAttestedTimelines(allowedCorpus: string): {
  readonly map: ReadonlyMap<string, AttestedTimeline>;
  readonly presentCapYm: number;
} {
  const map = new Map<string, AttestedTimeline>();
  let maxFiniteYm = 2026 * 12 + 12;
  for (const c of extractAllDateClaims(allowedCorpus)) {
    if (c.kind === 'range' && c.endSpec) {
      if (!c.endSpec.isPresent && c.endSpec.maxYm > maxFiniteYm) {
        maxFiniteYm = c.endSpec.maxYm;
      }
      map.set(c.empKey, {
        startYm: c.startSpec.minYm,
        endYm: c.endSpec.maxYm,
        openEnded: c.endSpec.isPresent,
      });
    }
  }
  return { map, presentCapYm: maxFiniteYm };
}

function isDateClaimValid(
  c: EntityDateClaim,
  att: AttestedTimeline,
  presentCapYm: number,
): boolean {
  if (c.kind === 'range' && c.endSpec) {
    return matchesStart(c.startSpec, att.startYm) && matchesEnd(c.endSpec, att);
  }
  if (c.kind === 'since') {
    return att.openEnded && matchesStart(c.startSpec, att.startYm);
  }
  if (c.kind === 'fromStart') {
    return matchesStart(c.startSpec, att.startYm);
  }
  if (c.kind === 'untilEnd') {
    return matchesEnd(c.startSpec, att);
  }
  const effectiveEnd = att.openEnded ? presentCapYm : att.endYm;
  return c.startSpec.hasMonth
    ? c.startSpec.minYm >= att.startYm && c.startSpec.maxYm <= effectiveEnd
    : c.startSpec.maxYm >= att.startYm && c.startSpec.minYm <= effectiveEnd;
}

export function validatedDateSpans(
  trimmed: string,
  allowedCorpus: string,
): ReadonlyArray<{ readonly start: number; readonly end: number }> {
  const { map, presentCapYm } = buildAttestedTimelines(allowedCorpus);
  if (map.size === 0) {
    return [];
  }
  return extractAllDateClaims(trimmed)
    .filter((c) => {
      const att = map.get(c.empKey);
      return att ? isDateClaimValid(c, att, presentCapYm) : false;
    })
    .map((c) => ({ start: c.absStart, end: c.absEnd }));
}

export function checkEntityDateMismatch(
  trimmed: string,
  allowedCorpus: string,
  out: string[],
): void {
  const { map, presentCapYm } = buildAttestedTimelines(allowedCorpus);
  if (map.size === 0) {
    return;
  }
  for (const c of extractAllDateClaims(trimmed)) {
    const att = map.get(c.empKey);
    if (att && !isDateClaimValid(c, att, presentCapYm) && !out.includes(c.raw)) {
      out.push(c.raw);
    }
  }
}
