import * as DateGrounding from '@/src/proposals/resume-workbench-date-grounding';

type Span = { readonly start: number; readonly end: number };
type EntityStatus = {
  readonly marker?: Span;
  readonly raw: string;
  readonly empKey: string;
  readonly status: 'past' | 'current';
};

const pastStatusPattern =
  /\b(?:former|formerly|previously|prior|past|ex|was|were|served(?:\s+as)?)\b/giu;
const currentStatusPattern =
  /\b(?:current|currently|present|presently|active|now|serves(?:\s+as)?|serving\s+as)\b/giu;
const soleRolePastMarkerPattern = /\b(?:former|formerly|previously|prior)\b/giu;
const soleRoleCurrentMarkerPattern = /\b(?:current|currently|presently|now)\b/giu;
const statusSwitchBreakPattern =
  /\b(?:while|now|current|currently|present|presently|serves|serving|former|formerly|previously|prior|past|served)\b/iu;

function collectMarkerStatuses(
  clause: string,
  offset: number,
  entities: ReadonlyArray<DateGrounding.EntitySpan>,
  out: EntityStatus[],
): void {
  const markers = [
    ...[...clause.matchAll(pastStatusPattern)].map((m) => ({
      word: m[0],
      pos: m.index ?? 0,
      status: 'past' as const,
    })),
    ...[...clause.matchAll(currentStatusPattern)].map((m) => ({
      word: m[0],
      pos: m.index ?? 0,
      status: 'current' as const,
    })),
  ];
  for (const marker of markers) {
    const start = offset + marker.pos;
    const span = { start, end: start + marker.word.length };
    const forwardEntities = entities.filter((e) => e.start > marker.pos);
    if (forwardEntities.length > 0) {
      for (const target of forwardEntities) {
        const between = clause.slice(marker.pos + marker.word.length, target.start);
        // A second marker may describe the same job ("previously served as").
        // Only stop carrying this one forward after binding the first employer.
        if (target !== forwardEntities[0] && statusSwitchBreakPattern.test(between)) {
          break;
        }
        out.push({
          marker: span,
          raw: clause.slice(marker.pos, target.end).trim(),
          empKey: target.key,
          status: marker.status,
        });
      }
      continue;
    }
    const leftEntity = entities.findLast((e) => e.end <= marker.pos);
    if (leftEntity && !/\b(?:and|or|while)\b/iu.test(clause.slice(leftEntity.end, marker.pos))) {
      out.push({
        marker: span,
        raw: clause.slice(leftEntity.start, marker.pos + marker.word.length).trim(),
        empKey: leftEntity.key,
        status: marker.status,
      });
    }
  }
}

function extractEntityStatuses(input: string): ReadonlyArray<EntityStatus> {
  const out: EntityStatus[] = [];
  for (const claim of DateGrounding.extractAllDateClaims(input)) {
    if (claim.kind === 'range' && claim.endSpec) {
      out.push({
        raw: claim.raw,
        empKey: claim.empKey,
        status: claim.endSpec.isPresent ? 'current' : 'past',
      });
    } else if (claim.kind === 'since') {
      out.push({ raw: claim.raw, empKey: claim.empKey, status: 'current' });
    } else if (claim.kind === 'untilEnd') {
      out.push({
        raw: claim.raw,
        empKey: claim.empKey,
        status: claim.startSpec.isPresent ? 'current' : 'past',
      });
    }
  }
  // Retain offsets into the original draft so the vocabulary check can skip
  // exactly the marker justified by this timeline, even after a date or number.
  let start = 0;
  for (const boundary of [...input.matchAll(DateGrounding.sentenceBreakPattern), null]) {
    const end = boundary?.index ?? input.length;
    const clauses = input.slice(start, end).split(',');
    let offset = start;
    for (const [i, clause] of clauses.entries()) {
      const next = clauses[i + 1];
      const text =
        next !== undefined && DateGrounding.extractEntities(clause).length === 0
          ? `${clause},${next}`
          : clause;
      collectMarkerStatuses(text, offset, DateGrounding.extractEntities(text), out);
      offset += clause.length + 1;
    }
    start = end + (boundary?.[0].length ?? 0);
  }
  return out;
}

function buildStatusSetMap(
  items: ReadonlyArray<EntityStatus>,
): Map<string, Set<'past' | 'current'>> {
  const map = new Map<string, Set<'past' | 'current'>>();
  for (const item of items) {
    const set = map.get(item.empKey) ?? new Set<'past' | 'current'>();
    set.add(item.status);
    map.set(item.empKey, set);
  }
  return map;
}

function isExclusiveStatus(
  set: ReadonlySet<'past' | 'current'> | undefined,
  only: 'past' | 'current',
): boolean {
  return Boolean(set && set.has(only) && set.size === 1);
}

function collectSoleRoleImplicitStatuses(
  trimmed: string,
  soleEmpKey: string,
  out: EntityStatus[],
): void {
  if (DateGrounding.extractEntities(trimmed).length > 0) {
    return;
  }
  for (const [pattern, status] of [
    [soleRolePastMarkerPattern, 'past'],
    [soleRoleCurrentMarkerPattern, 'current'],
  ] as const) {
    for (const m of trimmed.matchAll(pattern)) {
      const start = m.index ?? 0;
      out.push({
        raw: m[0],
        empKey: soleEmpKey,
        status,
        marker: { start, end: start + m[0].length },
      });
    }
  }
}

export function checkEmploymentStatus(
  trimmed: string,
  allowedCorpus: string,
  roleEmployerPairs: ReadonlyArray<{ readonly raw: string; readonly empKey: string }>,
  out: string[],
): ReadonlyArray<Span> {
  const attested = extractEntityStatuses(allowedCorpus);
  const attestedByEmp = buildStatusSetMap(attested);
  // Employment dates outrank incidental words in a bullet, e.g. "active properties".
  for (const [key, statuses] of buildStatusSetMap(attested.filter((item) => !item.marker))) {
    attestedByEmp.set(key, statuses);
  }
  if (attestedByEmp.size === 0) {
    return [];
  }
  const draftStatuses = [...extractEntityStatuses(trimmed)];
  if (attestedByEmp.size === 1) {
    for (const soleEmpKey of attestedByEmp.keys()) {
      collectSoleRoleImplicitStatuses(trimmed, soleEmpKey, draftStatuses);
    }
  }
  const draftByEmp = buildStatusSetMap(draftStatuses);
  const supportedMarkers: Span[] = [];
  for (const item of draftStatuses) {
    const allowed = attestedByEmp.get(item.empKey);
    if (!allowed || allowed.size !== 1) {
      continue;
    }
    if (!allowed.has(item.status) && !out.includes(item.raw)) {
      out.push(item.raw);
    }
    if (item.marker && allowed.has(item.status)) {
      supportedMarkers.push(item.marker);
    }
  }
  const entitiesWithPointDate = new Set(
    DateGrounding.extractAllDateClaims(trimmed)
      .filter((c) => c.kind === 'point')
      .map((c) => c.empKey),
  );
  for (const re of roleEmployerPairs) {
    const strictlyPast = isExclusiveStatus(attestedByEmp.get(re.empKey), 'past');
    const markedPast =
      (draftByEmp.get(re.empKey)?.has('past') ?? false) || entitiesWithPointDate.has(re.empKey);
    if (strictlyPast && !markedPast && !out.includes(re.raw)) {
      out.push(re.raw);
    }
  }
  return supportedMarkers;
}
