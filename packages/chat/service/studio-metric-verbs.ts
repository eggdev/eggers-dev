/**
 * Syntactic predicate-verb detection so pre-nominal NP modifiers like
 * `my build automation` are not treated as finite action verbs in fronted chat scopes.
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

const chatSepAtomClass =
  ',:/|•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎…\\u2012-\\u2015\\u2190-\\u21FF\\u2280-\\u22FF\\u25A0-\\u27FF\\u2900-\\u297F\\u2B00-\\u2BFF';
const chatSepAtomOf = (extra = '') =>
  String.raw`[${extra}${chatSepAtomClass}]|(?![°©®™¦\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}|(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≢≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{Sm}|->?|=>`;
const chatSepOpAll = '<>+*/%^&|~!?@#\\\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-';
const chatSepOpNonQmEx = '<>+*/%^&|~@#\\\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-';
const chatSepOpRun = String.raw`[${chatSepOpNonQmEx}][${chatSepOpAll}]+|[?!]+[${chatSepOpNonQmEx}][${chatSepOpAll}]*|[=#@^\\_>≪≫<~*+≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬]+|[${chatSepAtomClass}]+`;
const chatSepRun = String.raw`(?:${chatSepOpRun}|(?:${chatSepAtomOf()})+)`;
const chatNpLeadDetRe = /^(?:my|our|the|a|an|this|that|these|those|his|her|their)\s+/iu;
export const chatFrontedSepRe = new RegExp(
  String.raw`^[)\]]*${chatSepRun}[([]*$|^[([]+[)\]]+[([]*$`,
  'u',
);
export const chatFrontedOpenSepRe = new RegExp(
  String.raw`^[)\]]*${chatSepRun}[([]*$|^[)\]]+[([]*$|^[([]+[)\]]+[([]*$`,
  'u',
);
export const chatTrailSepRe = new RegExp(String.raw`^[)\]]*${chatSepRun}$|^[)\]]+$`, 'u');
export const chatEmptyDelimSepRe = new RegExp(
  String.raw`^[([)\]]*${chatSepRun}[([]*$|^[([)\]]+$`,
  'u',
);
export const chatContSepRe = new RegExp(
  String.raw`^(?:[()[\]]*(?:${chatSepOpRun})[()[\]]*|(?:${chatSepAtomOf('()[\\]')})+)$`,
  'u',
);
const chatParenSepRe = /^[()[\]]+$/u;

export const isChatSubjectNpLead = (clause: string): boolean =>
  chatNpLeadDetRe.test(clause.trim()) || /^(?:i|we|they|he|she)\b/iu.test(clause.trim());

/** Whether `sep` opens or continues a fronted-scope subject chain in chat text. */
export const isChatFrontedSepLink = (sep: string, bridgeRe: RegExp, seen: boolean): boolean =>
  chatFrontedOpenSepRe.test(sep) || (seen && (bridgeRe.test(sep) || chatParenSepRe.test(sep)));

/** Whether `part` is followed by a fronted-scope delimiter, enclosed scope close, or inline modifier. */
export const isChatFrontedFollow = (
  part:
    | { readonly sep: string; readonly occs: ReadonlyArray<unknown>; readonly inParen?: boolean }
    | undefined,
  nextSep: string,
  sawDelim: boolean,
  inlineNext: boolean,
  closedParen = false,
): boolean =>
  sawDelim ||
  chatFrontedSepRe.test(nextSep) ||
  ((part?.occs.length ?? 0) === 0 &&
    (Boolean(part?.inParen) || /^[([]/u.test(part?.sep ?? '')) &&
    (closedParen || /^[)\]]+$/u.test(nextSep))) ||
  inlineNext;

export const chatParenBreakSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than|but|however|though|although|while|whilst|yet|except)$/iu;

export type ChatTailNode = {
  readonly stems: Set<string>;
  next?: ChatTailNode;
};

export type ChatClauseSpanCache = {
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
  tailNode: ChatTailNode | undefined;
  attachedTo: number;
};

type ChatSpanOcc = {
  readonly qualifier?: string;
  readonly rel: string;
  readonly subjectStems: ReadonlySet<string>;
  readonly tailStems: ReadonlySet<string>;
  readonly aliasPairs: ReadonlyArray<string>;
  readonly nounPairs: ReadonlyArray<string>;
  extraTail?: ReadonlySet<string>;
  tailNode?: ChatTailNode;
};

export const createChatSpanCache = (): ChatClauseSpanCache => ({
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

export function resetChatSpanCache(span: ChatClauseSpanCache): void {
  Object.assign(span, {
    start: -1,
    scannedTo: 0,
    hasUnqual: false,
    hasTail: false,
    hasFrom: false,
    hasTo: false,
    allowsFrom: false,
    tailNode: undefined,
    attachedTo: 0,
  });
  span.subjs.clear();
  span.quals.clear();
  span.units.clear();
}

/** Incrementally scans only unseen chat occurrences in `[start .. out.length)` into `span`. */
export function syncChatClauseSpan<T extends ChatSpanOcc>(
  span: ChatClauseSpanCache,
  out: ReadonlyArray<T>,
  start: number,
  qualKindOf: (tok: string) => '' | 'period' | 'region',
  unitTagsOf: (occ: T) => ReadonlyArray<string>,
): void {
  if (span.start !== start || span.scannedTo > out.length) {
    resetChatSpanCache(span);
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
  span: ChatClauseSpanCache,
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

/** Attaches `extra` stems to `[start .. end)` in amortized `O(1)` using a shared `ChatTailNode` chain. */
export function appendChatSpanTail(
  span: ChatClauseSpanCache,
  out: ReadonlyArray<ChatSpanOcc>,
  start: number,
  end: number,
  extra: ReadonlySet<string>,
  qualKindOf: (tok: string) => '' | 'period' | 'region',
): { readonly attached: boolean; readonly qualsChanged: boolean } {
  if (end <= start) {
    return { attached: false, qualsChanged: false };
  }
  if (span.attachedTo > end) {
    const node: ChatTailNode = { stems: new Set(extra) };
    let attached = false;
    for (let k = start; k < end; k += 1) {
      const occ = out[k];
      if (occ && occ.qualifier === undefined) {
        attached = true;
        occ.tailNode = occ.tailNode ? { stems: new Set(extra), next: occ.tailNode } : node;
      }
    }
    span.hasTail ||= attached;
    return { attached, qualsChanged: attached && addExtraQuals(span, extra, qualKindOf) };
  }
  if (span.attachedTo < end) {
    const nextNode: ChatTailNode = { stems: new Set() };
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
  span.hasTail = true;
  return {
    attached: true,
    qualsChanged: addExtraQuals(span, extra, qualKindOf, span.tailNode.stems),
  };
}

function resolveChatNodeSet(start: ChatTailNode, cache: Map<ChatTailNode, ReadonlySet<string>>) {
  const hit = cache.get(start);
  if (hit) {
    return hit;
  }
  if (!start.next) {
    cache.set(start, start.stems);
    return start.stems;
  }
  const chain: Array<ChatTailNode> = [];
  let cur: ChatTailNode | undefined = start;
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

/** Materializes `ChatTailNode` chains iteratively into shared read-only `extraTail` sets. */
export function resolveChatTailNodes(out: ReadonlyArray<ChatSpanOcc>): void {
  const cache = new Map<ChatTailNode, ReadonlySet<string>>();
  for (const occ of out) {
    if (occ.tailNode) {
      occ.extraTail = resolveChatNodeSet(occ.tailNode, cache);
    }
  }
}

/** Inserts every stem from unique `extraTail` set references across `occs` into `target`. */
export function collectExtraChatTailStems(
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
export function hasChatClauseActionVerb(clause: string, actionGlobalRe: RegExp): boolean {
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

const chatNonAuxFiniteRe =
  /\b(?:became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;
const chatEndsWithAuxRe =
  /\b(?:have|has|had|am|is|are|was|were|be|been|do|does|did|will|would|can|could|may|might|shall|should|must)$/iu;
const chatPronounActionRe = /\b(?:i|we|they|he|she)\s+[a-z'’-]{3,}(?:ed|ing)\b/iu;

/** Whether `clause` contains a completed finite predicate rather than a bare dangling auxiliary. */
export const hasCompletedChatClauseVerb = (clause: string, finiteVerbRe: RegExp): boolean =>
  chatPronounActionRe.test(clause) ||
  (finiteVerbRe.test(clause) &&
    (chatNonAuxFiniteRe.test(clause) || !chatEndsWithAuxRe.test(clause.trim())));

/** Whether an un-prepositioned clause can open or chain a bare fronted scope without seizing `my ...` NPs. */
export const isBareChatFrontedScope = (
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
  const leadDet = chatNpLeadDetRe.test(clause.trim());
  return (
    stemCount <= 3 &&
    ((idx === 0 && (!leadDet || chatFrontedSepRe.test(nextSep))) ||
      (scopePending && !frontedSepSeen && !leadDet) ||
      (inParen && !parenHasMetric && !leadDet && !allGenericAgent))
  );
};
