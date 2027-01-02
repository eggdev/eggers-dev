import * as DateGrounding from '@/src/proposals/resume-workbench-date-grounding';

const irregularWordRoots: Readonly<globalThis.Record<string, string>> = {
  built: 'build',
  building: 'build',
  builds: 'build',
  kept: 'keep',
  keeping: 'keep',
  keeps: 'keep',
  led: 'lead',
  leading: 'lead',
  leads: 'lead',
  ran: 'run',
  running: 'run',
  runs: 'run',
  wrote: 'write',
  written: 'write',
  writing: 'write',
  notify: 'notif',
  notified: 'notif',
  reconcile: 'reconcil',
  reconciled: 'reconcil',
  reconciling: 'reconcil',
};

const roleTitleRoots = new Set([
  'co',
  'founder',
  'lead',
  'director',
  'senior',
  'principal',
  'staff',
  'manager',
  'head',
  'chief',
  'vp',
  'president',
  'architect',
  'intern',
]);

const pastStatusPattern =
  /\b(?:former|formerly|previously|prior|past|ex|was|were|served(?:\s+as)?)\b/giu;
const currentStatusPattern =
  /\b(?:current|currently|present|presently|active|now|serves(?:\s+as)?|serving(?:\s+as)?)\b/giu;

export function wordRoot(word: string): string {
  const irregular = irregularWordRoots[word];
  if (irregular !== undefined) {
    return irregular;
  }
  if ((word.endsWith('ies') || word.endsWith('ied')) && word.length > 5) {
    return `${word.slice(0, -3)}y`;
  }
  for (const suffix of ['ing', 'ed', 'es', 's'] as const) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 4) {
      let stem = word.slice(0, -suffix.length);
      // `-ing` forms carry a silent `i` the `-ed` form drops: `reconciling`
      // stems to `reconcili` while `reconciled` stems to `reconcil`.
      if (suffix === 'ing' && stem.endsWith('i')) {
        stem = stem.slice(0, -1);
      }
      return stem.replace(/([bcdfghjklmnpqrstvwxz])\1$/u, '$1');
    }
  }
  return word;
}

type RoleEmployerPair = {
  readonly raw: string;
  readonly roleRoots: ReadonlyArray<string>;
  readonly empKey: string;
};

type EntityStatus = {
  readonly raw: string;
  readonly empKey: string;
  readonly status: 'past' | 'current';
};

function appendConjoinedRoleEmployers(
  sentence: string,
  entities: ReadonlyArray<DateGrounding.EntitySpan>,
  chosen: DateGrounding.EntitySpan,
  rightBound: boolean,
  spanStart: number,
  spanEnd: number,
  root: string,
  out: RoleEmployerPair[],
): void {
  if (rightBound) {
    let prev = chosen;
    for (const next of entities) {
      if (next.start <= prev.end) {
        continue;
      }
      const gap = sentence.slice(prev.end, next.start);
      if (!/^(?:[\s,]+|[\s,]*\b(?:and|or)\b[\s,]*(?:at|for|with|on)?[\s,]*)$/iu.test(gap)) {
        break;
      }
      out.push({
        raw: sentence.slice(spanStart, next.end).trim(),
        roleRoots: [root],
        empKey: next.key,
      });
      prev = next;
    }
    return;
  }
  let nextRight = chosen;
  for (const prev of entities.toReversed()) {
    if (prev.end >= nextRight.start) {
      continue;
    }
    const gap = sentence.slice(prev.end, nextRight.start);
    if (!/^(?:[\s,]+|[\s,]*\b(?:and|or)\b[\s,]*)$/iu.test(gap)) {
      break;
    }
    out.push({
      raw: sentence.slice(prev.start, spanEnd).trim(),
      roleRoots: [root],
      empKey: prev.key,
    });
    nextRight = prev;
  }
}

function extractRoleEmployerPairs(input: string): ReadonlyArray<RoleEmployerPair> {
  const out: RoleEmployerPair[] = [];
  for (const sentence of input.split(DateGrounding.sentenceBreakPattern)) {
    const entities = DateGrounding.extractEntities(sentence);
    if (entities.length === 0) {
      continue;
    }
    for (const tokenMatch of sentence.matchAll(/[A-Za-z]{2,}/gu)) {
      const rawWord = tokenMatch[0];
      const root = wordRoot(rawWord.toLowerCase());
      if (!roleTitleRoots.has(root)) {
        continue;
      }
      const pos = tokenMatch.index ?? 0;
      const rightEntity = entities.find((e) => e.start > pos);
      const leftEntity = entities.findLast((e) => e.end <= pos);
      let chosen = rightEntity ?? leftEntity;
      if (rightEntity && leftEntity) {
        const betweenLeft = sentence.slice(leftEntity.end, pos);
        const hasBreak = /[,()–—]|\b(?:and|or|previously|former|while)\b/iu.test(betweenLeft);
        chosen = hasBreak ? rightEntity : leftEntity;
      }
      if (chosen !== undefined) {
        const spanStart = Math.min(pos, chosen.start);
        const spanEnd = Math.max(pos + rawWord.length, chosen.end);
        out.push({
          raw: sentence.slice(spanStart, spanEnd).trim(),
          roleRoots: [root],
          empKey: chosen.key,
        });
        appendConjoinedRoleEmployers(
          sentence,
          entities,
          chosen,
          rightEntity !== undefined && rightEntity === chosen,
          spanStart,
          spanEnd,
          root,
          out,
        );
      }
    }
  }
  return out;
}

function collectMarkerStatuses(
  clause: string,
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
    const forwardEntities = entities.filter((e) => e.start > marker.pos);
    if (forwardEntities.length > 0) {
      for (const target of forwardEntities) {
        const between = clause.slice(marker.pos + marker.word.length, target.start);
        if (/\b(?:while|now|currently|presently)\b/iu.test(between)) {
          break;
        }
        out.push({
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
  for (const sentence of input.split(DateGrounding.sentenceBreakPattern)) {
    const clauses = sentence.split(/,/u);
    for (const [i, clause] of clauses.entries()) {
      const entities = DateGrounding.extractEntities(clause);
      if (entities.length > 0) {
        collectMarkerStatuses(clause, entities, out);
        continue;
      }
      // A status marker in its own comma clause ("Former Lead Software
      // Engineer, Bar Savvy" or "Current Director ..., LV Collective") binds
      // the entity in the next clause.
      const next = clauses[i + 1];
      if (
        next !== undefined &&
        (new RegExp(pastStatusPattern.source, 'iu').test(clause) ||
          new RegExp(currentStatusPattern.source, 'iu').test(clause)) &&
        DateGrounding.extractEntities(next).length > 0
      ) {
        const merged = `${clause}, ${next}`;
        collectMarkerStatuses(merged, DateGrounding.extractEntities(merged), out);
      }
    }
  }
  return out;
}

function checkRoleEmployerMismatch(trimmed: string, allowedCorpus: string, out: string[]): void {
  const attestedRolesByEmp = new Map<string, Set<string>>();
  for (const re of extractRoleEmployerPairs(allowedCorpus)) {
    const set = attestedRolesByEmp.get(re.empKey) ?? new Set<string>();
    for (const r of re.roleRoots) {
      set.add(r);
    }
    attestedRolesByEmp.set(re.empKey, set);
  }
  if (attestedRolesByEmp.size === 0) {
    return;
  }
  for (const re of extractRoleEmployerPairs(trimmed)) {
    const allowedRoles = attestedRolesByEmp.get(re.empKey);
    const mismatch = !allowedRoles || re.roleRoots.some((r) => !allowedRoles.has(r));
    if (mismatch && !out.includes(re.raw)) {
      out.push(re.raw);
    }
  }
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

function checkEmploymentStatusMismatch(
  trimmed: string,
  allowedCorpus: string,
  out: string[],
): void {
  const attestedByEmp = buildStatusSetMap(extractEntityStatuses(allowedCorpus));
  if (attestedByEmp.size === 0) {
    return;
  }
  const draftStatuses = extractEntityStatuses(trimmed);
  const draftByEmp = buildStatusSetMap(draftStatuses);
  for (const item of draftStatuses) {
    const allowed = attestedByEmp.get(item.empKey);
    const mismatch =
      (isExclusiveStatus(allowed, 'current') && item.status === 'past') ||
      (isExclusiveStatus(allowed, 'past') && item.status === 'current');
    if (mismatch && !out.includes(item.raw)) {
      out.push(item.raw);
    }
  }
  const entitiesWithPointDate = new Set(
    DateGrounding.extractAllDateClaims(trimmed)
      .filter((c) => c.kind === 'point')
      .map((c) => c.empKey),
  );
  for (const re of extractRoleEmployerPairs(trimmed)) {
    const strictlyPast = isExclusiveStatus(attestedByEmp.get(re.empKey), 'past');
    const markedPast =
      (draftByEmp.get(re.empKey)?.has('past') ?? false) || entitiesWithPointDate.has(re.empKey);
    if (strictlyPast && !markedPast && !out.includes(re.raw)) {
      out.push(re.raw);
    }
  }
}

export function checkRoleAndStatusViolations(
  trimmed: string,
  allowedCorpus: string,
  out: string[],
): void {
  checkRoleEmployerMismatch(trimmed, allowedCorpus, out);
  DateGrounding.checkEntityDateMismatch(trimmed, allowedCorpus, out);
  checkEmploymentStatusMismatch(trimmed, allowedCorpus, out);
}
