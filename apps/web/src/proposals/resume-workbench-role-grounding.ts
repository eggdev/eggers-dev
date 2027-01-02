import * as DateGrounding from '@/src/proposals/resume-workbench-date-grounding';
import * as StatusGrounding from '@/src/proposals/resume-workbench-status-grounding';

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

function checkRoleEmployerMismatch(
  draftPairs: ReadonlyArray<RoleEmployerPair>,
  allowedCorpus: string,
  out: string[],
): void {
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
  for (const re of draftPairs) {
    const allowedRoles = attestedRolesByEmp.get(re.empKey);
    const mismatch = !allowedRoles || re.roleRoots.some((r) => !allowedRoles.has(r));
    if (mismatch && !out.includes(re.raw)) {
      out.push(re.raw);
    }
  }
}

export function checkRoleAndStatusViolations(
  trimmed: string,
  allowedCorpus: string,
  out: string[],
) {
  const draftPairs = extractRoleEmployerPairs(trimmed);
  checkRoleEmployerMismatch(draftPairs, allowedCorpus, out);
  DateGrounding.checkEntityDateMismatch(trimmed, allowedCorpus, out);
  return StatusGrounding.checkEmploymentStatus(trimmed, allowedCorpus, draftPairs, out);
}
