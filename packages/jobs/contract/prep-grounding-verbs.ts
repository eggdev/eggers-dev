/**
 * Syntactic predicate-verb detection so pre-nominal NP modifiers like
 * `my build automation` are not treated as finite action verbs in fronted scopes.
 */

const agentNounExpr =
  'teams?|squads?|groups?|orgs?|organizations?|units?|divisions?|depts?|departments?|crews?|pods?|guild|staff|engineers?|developers?|architects?|leads?|managers?|directors?|founders?|partners?|colleagues?|peers?|coworkers?|members?|analysts?|scientists?|researchers?|designers?|sres?|ops|devops';

const npDetEndRe = /(?:^|[\s(])(?:my|our|the|a|an|this|that|these|those|his|her|their)$|['’]s?$/iu;
const npHeadNounRe = new RegExp(String.raw`^(?:${agentNounExpr})$`, 'iu');
const subjAgentEndRe = new RegExp(
  String.raw`\b(?:i|we|you|they|he|she|devs?|people|${agentNounExpr})$`,
  'iu',
);
const pluralSubjEndRe =
  /\b(?:i|we|you|they|teams|squads|groups|orgs|organizations|units|divisions|departments|crews|pods|staff|engineers|developers|architects|leads|managers|directors|founders|partners|colleagues|peers|coworkers|members|analysts|scientists|researchers|designers|sres|devs|people)$/iu;
const npBreakWordRe =
  /^(?:my|our|the|a|an|this|that|these|those|his|her|their|i|we|you|they|he|she|to|for|in|at|on|from|with|by|into|onto|across|during|over|under|is|are|was|were|be|been|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must)$/iu;
const pastFiniteActionRe =
  /^(?:cut|ran|led|drove|grew|fell|shrank|shrunk|built|kept|driven|grown|fallen)$/iu;

const sepAtomClass =
  ',:/|•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎…\\u2012-\\u2015\\u2190-\\u21FF\\u2280-\\u22FF\\u25A0-\\u27FF\\u2900-\\u297F\\u2B00-\\u2BFF';
const sepAtomOf = (extra = '') =>
  String.raw`[${extra}${sepAtomClass}]|(?![°©®™¦\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}|(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≢≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{Sm}|->?|=>`;
const sepOpAll = '<>+*/%^&|~!?@#\\\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-';
const sepOpNonQmEx = '<>+*/%^&|~@#\\\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-';
const sepOpRun = String.raw`[${sepOpNonQmEx}][${sepOpAll}]+|[?!]+[${sepOpNonQmEx}][${sepOpAll}]*|[=#@^\\_>≪≫<~*+≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬]+|[${sepAtomClass}]+`;
const sepRun = String.raw`(?:${sepOpRun}|(?:${sepAtomOf()})+)`;
export const npLeadDetRe = /^(?:my|our|the|a|an|this|that|these|those|his|her|their)\s+/iu;
export const frontedSepRe = new RegExp(String.raw`^[)\]]*${sepRun}[([]*$|^[([]+[)\]]+[([]*$`, 'u');
export const frontedOpenSepRe = new RegExp(
  String.raw`^[)\]]*${sepRun}[([]*$|^[)\]]+[([]*$|^[([]+[)\]]+[([]*$`,
  'u',
);
export const trailSepRe = new RegExp(String.raw`^[)\]]*${sepRun}$|^[)\]]+$`, 'u');
export const emptyDelimSepRe = new RegExp(String.raw`^[([)\]]*${sepRun}[([]*$|^[([)\]]+$`, 'u');
export const contDelimSepRe = new RegExp(
  String.raw`^(?:[()[\]]*(?:${sepOpRun})[()[\]]*|(?:${sepAtomOf('()[\\]')})+)$`,
  'u',
);
export const parenSepRe = /^[()[\]]+$/u;

export const isSubjectNpLead = (clause: string): boolean =>
  npLeadDetRe.test(clause.trim()) || /^(?:i|we|they|he|she)\b/iu.test(clause.trim());

/** Whether `sep` opens or continues a fronted-scope subject chain. */
export const isFrontedSepLink = (sep: string, bridgeRe: RegExp, seen: boolean): boolean =>
  frontedOpenSepRe.test(sep) || (seen && (bridgeRe.test(sep) || parenSepRe.test(sep)));

/** Whether an enclosed non-metric clause like `(At Beta Cloud)` closes before a fronted scope. */
export const isEnclosedFrontedClose = (
  partSep: string,
  partHasOccs: boolean,
  nextSep: string,
  partInParen = false,
  closedParen = false,
): boolean =>
  !partHasOccs &&
  (partInParen || /^[([]/u.test(partSep)) &&
  (closedParen || /^[)\]]+$/u.test(nextSep));

export const parenBreakSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than|but|however|though|although|while|whilst|yet|except)$/iu;

export type TailNode = {
  readonly stems: Set<string>;
  next?: TailNode;
};

export type ClauseSpanCache = {
  start: number;
  scannedTo: number;
  hasUnqual: boolean;
  hasTail: boolean;
  hasFrom: boolean;
  hasTo: boolean;
  allowsFrom: boolean;
  readonly subjs: Set<string>;
  readonly quals: Set<string>;
  readonly units: Set<string>;
  tailNode: TailNode | undefined;
  attachedTo: number;
};

type SpanOcc = {
  readonly qualifier?: string;
  readonly rel: string;
  readonly subjectStems: ReadonlySet<string>;
  readonly tailStems: ReadonlySet<string>;
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
  extraTail?: ReadonlySet<string>;
  tailNode?: TailNode;
};

export const createSpanCache = (): ClauseSpanCache => ({
  start: -1,
  scannedTo: 0,
  hasUnqual: false,
  hasTail: false,
  hasFrom: false,
  hasTo: false,
  allowsFrom: false,
  subjs: new Set(),
  quals: new Set(),
  units: new Set(),
  tailNode: undefined,
  attachedTo: 0,
});

export function resetSpanCache(span: ClauseSpanCache): void {
  span.start = -1;
  span.scannedTo = 0;
  span.hasUnqual = false;
  span.hasTail = false;
  span.hasFrom = false;
  span.hasTo = false;
  span.allowsFrom = false;
  span.subjs.clear();
  span.quals.clear();
  span.units.clear();
  span.tailNode = undefined;
  span.attachedTo = 0;
}

/** Incrementally scans only unseen occurrences in `[start .. out.length)` into `span`. */
export function syncClauseSpan<T extends SpanOcc>(
  span: ClauseSpanCache,
  out: ReadonlyArray<T>,
  start: number,
  qualKindOf: (tok: string) => '' | 'period' | 'region',
  unitTagsOf: (occ: T) => ReadonlyArray<string>,
): void {
  if (span.start !== start || span.scannedTo > out.length) {
    resetSpanCache(span);
    span.start = start;
    span.scannedTo = start;
    span.attachedTo = start;
  }
  for (let k = span.scannedTo; k < out.length; k += 1) {
    const occ = out[k];
    if (!occ || occ.qualifier !== undefined) {
      continue;
    }
    span.hasUnqual = true;
    span.hasTail ||= occ.tailStems.size > 0;
    span.hasFrom ||= occ.rel === 'from';
    span.hasTo ||= occ.rel === 'to';
    span.allowsFrom ||= occ.rel === 'to' || occ.rel === 'at' || occ.rel === '';
    for (const s of occ.subjectStems) {
      span.subjs.add(s);
      if (qualKindOf(s) !== '') {
        span.quals.add(s);
      }
    }
    for (const s of occ.tailStems) {
      if (qualKindOf(s) !== '') {
        span.quals.add(s);
      }
    }
    for (const u of unitTagsOf(occ)) {
      span.units.add(u);
    }
  }
  span.scannedTo = out.length;
}

const addMissingStems = (acc: ReadonlySet<string>, src: ReadonlySet<string>) => {
  for (const s of src) {
    if (!acc.has(s)) {
      const next = new Set(acc);
      for (const t of src) {
        next.add(t);
      }
      return next;
    }
  }
  return acc;
};
const addExtraQuals = (
  span: ClauseSpanCache,
  extra: ReadonlySet<string>,
  qualKindOf: (tok: string) => '' | 'period' | 'region',
  dst?: Set<string>,
): boolean => {
  let changed = false;
  for (const s of extra) {
    if (dst) {
      if (dst.has(s)) {
        continue;
      }
      dst.add(s);
    }
    if (qualKindOf(s) !== '' && !span.quals.has(s)) {
      span.quals.add(s);
      changed = true;
    }
  }
  return changed;
};

/** Attaches `extra` stems to `[start .. end)` in amortized `O(1)` using a shared `TailNode` chain. */
export function appendSpanTail(
  span: ClauseSpanCache,
  out: ReadonlyArray<SpanOcc>,
  start: number,
  end: number,
  extra: ReadonlySet<string>,
  qualKindOf: (tok: string) => '' | 'period' | 'region',
): { readonly attached: boolean; readonly qualsChanged: boolean } {
  if (end <= start) {
    return { attached: false, qualsChanged: false };
  }
  if (span.attachedTo > end) {
    const node: TailNode = { stems: new Set(extra) };
    let attached = false;
    for (let k = start; k < end; k += 1) {
      const occ = out[k];
      if (!occ || occ.qualifier !== undefined) {
        continue;
      }
      attached = true;
      occ.tailNode = occ.tailNode ? { stems: new Set(extra), next: occ.tailNode } : node;
    }
    const qualsChanged = attached && addExtraQuals(span, extra, qualKindOf);
    span.hasTail ||= attached;
    return { attached, qualsChanged };
  }
  if (span.attachedTo < end) {
    const nextNode: TailNode = { stems: new Set() };
    let found = false;
    for (let k = span.attachedTo; k < end; k += 1) {
      const occ = out[k];
      if (occ && occ.qualifier === undefined) {
        occ.tailNode = nextNode;
        found = true;
      }
    }
    if (found) {
      if (span.tailNode) {
        span.tailNode.next = nextNode;
      }
      span.tailNode = nextNode;
    }
    span.attachedTo = end;
  }
  if (!span.tailNode) {
    return { attached: false, qualsChanged: false };
  }
  const qualsChanged = addExtraQuals(span, extra, qualKindOf, span.tailNode.stems);
  span.hasTail = true;
  return { attached: true, qualsChanged };
}

function resolveNodeSet(start: TailNode, cache: Map<TailNode, ReadonlySet<string>>) {
  const hit = cache.get(start);
  if (hit) {
    return hit;
  }
  if (!start.next) {
    cache.set(start, start.stems);
    return start.stems;
  }
  const chain: Array<TailNode> = [];
  let cur: TailNode | undefined = start;
  while (cur && !cache.has(cur)) {
    chain.push(cur);
    cur = cur.next;
  }
  let acc: ReadonlySet<string> = cur ? (cache.get(cur) ?? new Set()) : new Set();
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const node = chain[i];
    if (node) {
      acc = addMissingStems(acc, node.stems);
      cache.set(node, acc);
    }
  }
  return acc;
}

/** Materializes `TailNode` chains iteratively into shared read-only `extraTail` sets. */
export function resolveTailNodes(out: ReadonlyArray<SpanOcc>): void {
  const cache = new Map<TailNode, ReadonlySet<string>>();
  for (const occ of out) {
    if (occ.tailNode) {
      occ.extraTail = resolveNodeSet(occ.tailNode, cache);
    }
  }
}

/** Inserts every stem from unique `extraTail` set references across `occs` into `target`. */
export function collectExtraTailStems(
  occs: ReadonlyArray<{ readonly extraTail?: ReadonlySet<string> }>,
  target: Set<string>,
): void {
  const seen = new Set<ReadonlySet<string>>();
  for (const occ of occs) {
    const extra = occ.extraTail;
    if (!extra || seen.has(extra)) {
      continue;
    }
    seen.add(extra);
    for (const s of extra) {
      target.add(s);
    }
  }
}

const nonAuxFiniteRe =
  /\b(?:became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;
const endsWithAuxRe =
  /\b(?:have|has|had|am|is|are|was|were|be|been|do|does|did|will|would|can|could|may|might|shall|should|must)$/iu;
const pronounActionRe = /\b(?:i|we|they|he|she)\s+[a-z'’-]{3,}(?:ed|ing)\b/iu;

/** Whether `clause` contains a completed finite predicate rather than a bare dangling auxiliary. */
export const hasCompletedClauseVerb = (clause: string, finiteVerbRe: RegExp): boolean =>
  pronounActionRe.test(clause) ||
  (finiteVerbRe.test(clause) &&
    (nonAuxFiniteRe.test(clause) || !endsWithAuxRe.test(clause.trim())));

function isPreNominalModifier(before: string, trimmedClause: string, end: number): boolean {
  if (
    subjAgentEndRe.test(before) ||
    end >= trimmedClause.length ||
    trimmedClause.length - end > 120
  ) {
    return false;
  }
  const afterWords = trimmedClause.slice(end).trim().split(/\s+/u).filter(Boolean);
  return (
    afterWords.length >= 1 &&
    afterWords.length <= 6 &&
    npHeadNounRe.test(afterWords.at(-1) ?? '') &&
    afterWords.every((w) => !npBreakWordRe.test(w))
  );
}

/** Whether `clause` contains a real action predicate rather than an NP modifier like `my build automation`. */
export function hasClauseActionVerb(clause: string, actionGlobalRe: RegExp): boolean {
  const trimmedClause = clause.trimEnd();
  for (const m of clause.matchAll(actionGlobalRe)) {
    const end = m.index + m[0].length;
    if (clause[m.index - 1] === '-' || clause[end] === '-') {
      continue;
    }
    const word = m[0].toLowerCase();
    if (word.endsWith('ing')) {
      continue;
    }
    const before = clause.slice(Math.max(0, m.index - 32), m.index).trimEnd();
    if (npDetEndRe.test(before) || isPreNominalModifier(before, trimmedClause, end)) {
      continue;
    }
    const isPastOrThirdSg =
      pastFiniteActionRe.test(word) ||
      word.endsWith('ed') ||
      (word.endsWith('s') && !word.endsWith('ss'));
    if (isPastOrThirdSg || (end < trimmedClause.length && pluralSubjEndRe.test(before))) {
      return true;
    }
  }
  return false;
}

/** Whether an un-prepositioned clause can open or chain a bare fronted scope without seizing `my ...` NPs. */
export const isBareFrontedScope = (
  clause: string,
  stemCount: number,
  idx: number,
  scopePending: boolean,
  frontedSepSeen: boolean,
  nextSep = '',
  inParen = false,
  parenHasMetric = false,
  allGenericAgent = false,
): boolean => {
  const leadDet = npLeadDetRe.test(clause.trim());
  return (
    stemCount <= 3 &&
    ((idx === 0 && (!leadDet || frontedSepRe.test(nextSep))) ||
      (scopePending && !frontedSepSeen && !leadDet) ||
      (inParen && !parenHasMetric && !leadDet && !allGenericAgent))
  );
};
