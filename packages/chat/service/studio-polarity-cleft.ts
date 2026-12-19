import {
  isChatBareDateLead,
  isChatDateTimeCont,
  nextChatDelimAtDepth0,
  stripChatDateTimePunct,
} from '@repo/chat/service/studio-polarity-dates';
import type { ChatDelimHit } from '@repo/chat/service/studio-polarity-dates';

/**
 * Linear-time cleft/relative-clause negation checker with lazy break-chunk caching
 * for Studio chat polarity grounding.
 */

export const copulaRe = /\b(?:is|are|was|were|seems?|feels?)\b/iu;
export const relOrPronRe = /\b(?:that|which)\b|\b(?=(?:i|we)\b)/iu;
const relOrPronSpanRe = /\b(?:(that|which)|(?:i|we))\b/giu;
const cleftBreakInLeftRe =
  /\b(?:and|but|however|because|since|when|where|if|unless|until|before|after|so|while|whilst|though|although)\b/iu;
const cleftBreakGlobalRe =
  /[.!?;,\n—]+|(?<!\b(?:pay|work|billing|fiscal|calendar|school|academic|tax|business|trading|market|sprint|release|budget|shift|rotation|grace|trial|probation|notice|lockup|vesting|cooling|waiting|holding|quiet|blackout|early|late|mid|pre|post|seed|growth|full|part|long|short|half|quarter|self|co|non|cross|multi|inter|intra|in|on|off|sub|re|un|de|over|under|out|up|back|front|end|real|run|build|compile|client|server|user|rent|debt|risk|error|bug|zero|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|day|week|month|year|hour|bi|tri|semi))–|–(?!(?:periods?|weeks?|months?|years?|days?|hours?|cycles?|terms?|sprints?|quarters?|halves?|stages?|time|times|term|size|sized|profit|profits|employed|founder|founders|founded|founding|worker|workers|functional|house|site|office|call|facing|free|stack|end|source|line|scale|based|led|first|only|wide|long|round|day|week|month|year)\b)|\b(?:but|however|though|although|whereas)\b/giu;
const cleftOwnerRefRe = /\b(?:i|we|me|us|my|our)\b/iu;
const cleftOwnerRefGlobalRe = /\b(?:i|we|me|us|my|our)\b/giu;
export const cleftDoubleNegRe = /\b(?:don['’]t|do\s+not)\s+mind\b|\b(?:can['’]t|cannot)\s+wait\b/iu;
const cleftDoubleNegGlobalRe = new RegExp(cleftDoubleNegRe.source, 'giu');
export const cleftImpersonalNegRe =
  /\b(?:not|never|no\s+longer|hardly|barely|rarely|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot)\b[^.!?;,\n]{0,32}\b(?:for\s+(?:me|us)|a\s+(?:fit|match|priority|preference|goal)|my\s+(?:preference|goal|priority|style)|work\s+for\s+(?:me|us))\b/iu;
const cleftImpersonalNegGlobalRe = new RegExp(cleftImpersonalNegRe.source, 'giu');
const andOrRe = /\b(?:and|or)\b/iu;
const positivePrefVerbRe =
  /\b(?:prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|prioriti[sz](?:e|es|ed|ing)|focus(?:es|ed|ing)?|valu(?:e|es|ed|ing)|target(?:s|ed|ing)?)\b/iu;

type Span = readonly [number, number];

export type TailPos = {
  readonly conjEnds: ReadonlyArray<number>;
  readonly posSpans: ReadonlyArray<Span>;
  cIdx: number;
  pIdx: number;
  lastConjEnd: number;
  latestPosStart: number;
};

type ChunkCache = {
  readonly doubleNeg: Span | undefined;
  readonly ownerRef: Span | undefined;
  readonly negCue: Span | undefined;
  readonly impNeg: Span | undefined;
};

export const spanHits = (seg: string, re: RegExp): Array<Span> =>
  [...seg.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);

export function countRunsAtMost(
  runs: ReadonlyArray<Span>,
  cur: { i: number },
  from: number,
  to: number,
) {
  while (cur.i < runs.length && (runs[cur.i]?.[1] ?? 0) <= from) {
    cur.i += 1;
  }
  let count = 0;
  for (let k = cur.i; k < runs.length && (runs[k]?.[0] ?? to) < to; k += 1) {
    count += 1;
    if (count > 8) {
      return false;
    }
  }
  return true;
}

export function hasPosVerbInTailBefore(s: TailPos, start: number): boolean {
  while (s.cIdx < s.conjEnds.length && (s.conjEnds[s.cIdx] ?? 0) <= start) {
    s.lastConjEnd = s.conjEnds[s.cIdx++] ?? 0;
  }
  while (s.pIdx < s.posSpans.length && (s.posSpans[s.pIdx]?.[1] ?? 0) <= start) {
    s.latestPosStart = s.posSpans[s.pIdx++]?.[0] ?? -1;
  }
  return s.latestPosStart >= s.lastConjEnd;
}

function lastSpanIn(text: string, offset: number, re: RegExp): Span | undefined {
  let last: Span | undefined;
  for (const m of text.matchAll(re)) {
    last = [offset + m.index, offset + m.index + m[0].length];
  }
  return last;
}

function buildChunks(seg: string): ReadonlyArray<Span> {
  const chunks: Array<Span> = [];
  let start = 0;
  for (const m of seg.matchAll(cleftBreakGlobalRe)) {
    chunks.push([start, m.index]);
    start = m.index + m[0].length;
  }
  chunks.push([start, seg.length]);
  return chunks;
}

function hasFromRelEnd(
  seg: string,
  last: Span | undefined,
  relEnd: number,
  chunkEnd: number,
  singleRe: RegExp,
): boolean {
  if (!last || last[1] <= relEnd) {
    return false;
  }
  if (last[0] >= relEnd) {
    return true;
  }
  return singleRe.test(seg.slice(relEnd, chunkEnd));
}

export function createCleftChecker(
  seg: string,
  tail: TailPos,
  runs: ReadonlyArray<Span>,
  negationCueRe: RegExp,
  negationCueGlobalRe: RegExp,
) {
  const relHits = [...seg.matchAll(relOrPronSpanRe)].map((m) => ({
    start: m.index,
    end: m[1] === undefined ? m.index : m.index + m[0].length,
  }));
  const chunks = buildChunks(seg);
  const chunkInfo = Array.from<ChunkCache | undefined>({ length: chunks.length });
  const cache = Array.from<boolean | undefined>({ length: relHits.length });
  const rwCursor = { i: 0 };
  let rIdx = 0;
  let bIdx = 0;
  const relClauseNeg = (idx: number): boolean => {
    if (cache[idx] !== undefined) {
      return cache[idx];
    }
    const relEnd = relHits[idx]?.end ?? seg.length;
    while (bIdx < chunks.length - 1 && (chunks[bIdx]?.[1] ?? 0) < relEnd) {
      bIdx += 1;
    }
    const [cStart, cEnd] = chunks[bIdx] ?? [0, seg.length];
    let info = chunkInfo[bIdx];
    if (!info) {
      const slice = seg.slice(cStart, cEnd);
      info = {
        doubleNeg: lastSpanIn(slice, cStart, cleftDoubleNegGlobalRe),
        ownerRef: lastSpanIn(slice, cStart, cleftOwnerRefGlobalRe),
        negCue: lastSpanIn(slice, cStart, negationCueGlobalRe),
        impNeg: lastSpanIn(slice, cStart, cleftImpersonalNegGlobalRe),
      };
      chunkInfo[bIdx] = info;
    }
    const hasDouble = hasFromRelEnd(seg, info.doubleNeg, relEnd, cEnd, cleftDoubleNegRe);
    const hasOwner = hasFromRelEnd(seg, info.ownerRef, relEnd, cEnd, cleftOwnerRefRe);
    const hasNeg = hasFromRelEnd(seg, info.negCue, relEnd, cEnd, negationCueRe);
    const hasImp = hasFromRelEnd(seg, info.impNeg, relEnd, cEnd, cleftImpersonalNegRe);
    const neg = !hasDouble && ((hasOwner && hasNeg) || hasImp);
    cache[idx] = neg;
    return neg;
  };
  return (start: number, end: number): boolean => {
    while (rIdx < relHits.length && (relHits[rIdx]?.start ?? 0) < end) {
      rIdx += 1;
    }
    const hit = relHits[rIdx];
    if (!hit || !countRunsAtMost(runs, rwCursor, end, hit.start)) {
      return false;
    }
    const leftOfRel = seg.slice(end, hit.start);
    const copulaHit = copulaRe.exec(leftOfRel);
    return (
      copulaHit !== null &&
      !positivePrefVerbRe.test(leftOfRel.slice(0, copulaHit.index)) &&
      !(hasPosVerbInTailBefore(tail, start) && andOrRe.test(leftOfRel)) &&
      !cleftBreakInLeftRe.test(leftOfRel.slice(copulaHit.index)) &&
      relClauseNeg(rIdx)
    );
  };
}

const chatParenDelimRe = /,|—|(?<!\p{L})–|–(?!\p{L})|\(|\)|\[|\]|--|(?<=\s)-(?=\s)/gu;
const chatAsYetParenRe = /^as\s+(?:of\s+)?yet$/iu;
const leftChatParenNegRe =
  /(?:\b(?:no(?:\s+longer)?|not|never|nor|neither|cannot|hardly|barely|scarcely|rarely|seldom|without|avoid(?:s|ed|ing)?|skip(?:s|ped)?|reject(?:s|ed)?|refuse(?:s|d)?|oppose(?:s|d)?|dislike(?:s|d)?|hate(?:s|d)?)|n['’]t)(?:\s+(?:yet|ever|even|still|really|actually|quite|fully|truly|once|longer|been|be|being|[a-z'’-]{3,}ly)){0,2}\s*$/iu;
const leftChatParenAuxRe =
  /(?:\b(?:am|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must)|(?:i|we|you|they|he|she)['’](?:m|re|s|ve|d|ll))\s*$/iu;
const rightChatParenCtxRe =
  /^\s*(?:not|never|nor|neither|cannot|hardly|barely|scarcely|rarely|seldom|without|yet\s+to|am|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must|avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|reject(?:s|ed|ing)?|refuse(?:s|d|ing)?|oppose(?:s|d|ing)?|dislike(?:s|d|ing)?|hate(?:s|d|ing)?|rul(?:e|es|ed|ing)|filter(?:s|ed|ing)?|screen(?:s|ed|ing)?|weed(?:s|ed|ing)?|turn(?:s|ed|ing)?|pass(?:es|ed|ing)?|cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|exclud(?:e|es|ed|ing)|dismiss(?:es|ed|ing)?|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|against|uninterested|disinterested|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|shouldn['’]t|couldn['’]t|mustn['’]t|doesn['’]t|don['’]t|didn['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const chatParenInsertLeadRe =
  /^(?:as|in|on|at|for|to|by|of|from|until|till|up|so|with|without|despite|during|after|before|over|under|through|throughout|beyond|between|within|across|around|about|since|per|via|given|barring|pending|regarding|concerning|regardless|irrespective|contrary|according|right|even|still|now|then|today|tonight|tomorrow|yesterday|currently|presently|lately|recently|nowadays|these|this|that|however|though|although|instead|otherwise|meanwhile|indeed|anyway|anyhow|nonetheless|nevertheless|furthermore|moreover|besides|frankly|honestly|personally|officially|formally|technically|actually|really|truly|sadly|unfortunately|luckily|fortunately|obviously|clearly|naturally|admittedly|literally|virtually|practically|strictly|broadly|generally|basically|essentially|typically|usually|normally|mostly|largely|mainly|primarily|effectively|historically|traditionally|ideally|hopefully|presumably|apparently|seemingly|allegedly|reportedly|supposedly|needless|believe|truth|all|if|when|while|quite|very|most|more|just|only|almost|nearly|no\s+matter)\b|^(?!early\b|family\b)[a-z'’-]{3,}ly\b/iu;
const chatParenHardBlockedRe =
  /\b(?:and|or|but|is|are|was|were|am|has|have|had|do|does|did|will|would|can|could|may(?=\s+[a-z]{2,}\b)(?!\s+(?:first|second|third|fourth|fifth|tenth|fifteenth|twentieth|thirtieth|last|next|this)\b)|might|shall|should|must|prefer\w*|want\w*|like(?:s|d)?|love\w*|enjoy\w*|target\w*|seek\w*|cut|cuts|reduc\w*|lower\w*|increas\w*|rais\w*|improv\w*|achiev\w*|ship\w*|built|build\w*|public|early(?!\s+(?:jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*|q[1-4]|h[12]|fy\d|(?:19|20)\d{2}|this|next|last|week|month|year|quarter|spring|summer|fall|autumn|winter)\b)|growth|seed|startup\w*|enterprise\w*|agenc\w*|remote|hybrid|on-?site|sustainable|intense|crunch|weekends?|996)\b/iu;
const chatParenNegBlockedRe =
  /\b(?:not|never|neither|nor|none|nothing|hardly|barely|scarcely|rarely|seldom|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t|avoid\w*|skip\w*|refuse\w*|reject\w*|oppose\w*|dislike\w*|hate\w*|without(?!\s+(?:a\s+)?(?:doubt|question|exception|hesitation|fail|reserve)\b)|no(?!\s+matter\b))\b/iu;
const chatMetricUnitParenRe =
  /\d\s*(?:%|ms\b|bps?\b|sec\b|secs?\b|seconds?\b|mins?\b|minutes?\b|hrs?\b|hours?\b|regions?\b|kb\b|mb\b|gb\b|tb\b|pb\b|rps\b|qps\b|tps\b|us\b|ns\b|hz\b|khz\b|mhz\b|ghz\b|requests?\b|users?\b|customers?\b|clients?\b|orders?\b|rows?\b|items?\b|bytes?\b|cars?\b|units?\b|tickets?\b|dollars?\b|millions?\b|billions?\b|days?\b|weeks?\b|months?\b|years?\b)|\d\s+s\b|\b\d{1,3}s\b/iu;
const chatCloseDelimMap: Readonly<Record<string, string>> = { '(': ')', '[': ']' };

type ChatParenSegKind = '' | 'drop' | 'asYet';

function chatParenSegKind(trimmed: string, leftHasNeg: boolean): ChatParenSegKind {
  const clean = stripChatDateTimePunct(trimmed);
  if (
    clean === '' ||
    clean.length > 64 ||
    /[.!?;:\n%()[\]]/u.test(clean) ||
    chatMetricUnitParenRe.test(trimmed)
  ) {
    return '';
  }
  if (chatAsYetParenRe.test(clean)) {
    return 'asYet';
  }
  return clean.split(/\s+/u).length <= 10 &&
    chatParenInsertLeadRe.test(clean) &&
    !chatParenHardBlockedRe.test(clean) &&
    (leftHasNeg || !chatParenNegBlockedRe.test(clean))
    ? 'drop'
    : '';
}

type ChatParenSpan = { readonly endIdx: number; readonly replacement: string | null };

function evalChatEnclosedInner(inner: string, leftHasNeg: boolean) {
  const kept: Array<string> = [];
  let hasAsYet = false;
  let validLead = false;
  for (const [p, raw] of inner.split(',').entries()) {
    const seg = raw.trim();
    if (seg === '') {
      return { ok: false, kept, hasAsYet };
    }
    if (validLead && isChatDateTimeCont(seg, chatMetricUnitParenRe.test(seg))) {
      continue;
    }
    const kind = chatParenSegKind(seg, leftHasNeg);
    if (kind === '') {
      if (p === 0 && isChatBareDateLead(seg, chatMetricUnitParenRe.test(seg))) {
        validLead = true;
        continue;
      }
      return { ok: false, kept, hasAsYet };
    }
    validLead = true;
    if (kind === 'asYet') {
      kept.push(seg);
      hasAsYet = true;
    }
  }
  return { ok: validLead, kept, hasAsYet };
}

function findChatEnclosedParenSpan(
  text: string,
  hits: ReadonlyArray<ChatDelimHit>,
  i: number,
  closeCh: string,
  leftHasNeg: boolean,
  leftCtx: boolean,
): ChatParenSpan | null {
  const open = hits[i];
  if (!open) {
    return null;
  }
  const allowInnerParen = open.ch !== '(' && open.ch !== '[';
  let depth = 0;
  for (let k = i + 1; k < hits.length; k += 1) {
    const h = hits[k];
    if (!h || h.start - open.end > 160) {
      return null;
    }
    if (h.ch === closeCh && depth === 0) {
      const inner = text.slice(open.end, h.start).trim();
      const { ok, kept, hasAsYet } = evalChatEnclosedInner(inner, leftHasNeg);
      if (
        !ok ||
        (!hasAsYet && !leftCtx && !rightChatParenCtxRe.test(text.slice(h.end, h.end + 40)))
      ) {
        return null;
      }
      return { endIdx: k, replacement: kept.length > 0 ? ` ${kept.join(' ')} ` : ' ' };
    }
    if (allowInnerParen && h.ch === '(' && depth === 0) {
      depth = 1;
    } else if (allowInnerParen && h.ch === ')' && depth === 1) {
      depth = 0;
    } else if (h.ch !== ',') {
      return null;
    }
  }
  return null;
}

function collectChatDelimChain(
  text: string,
  hits: ReadonlyArray<ChatDelimHit>,
  i: number,
  openCh: string,
  leftHasNeg: boolean,
) {
  const kept: Array<string> = [];
  let hasAsYet = false;
  let endIdx = i;
  for (let segs = 0; ; segs += 1) {
    const nextIdx = nextChatDelimAtDepth0(hits, endIdx, openCh);
    const cur = hits[endIdx];
    const next = hits[nextIdx];
    if (nextIdx < 0 || !cur || !next) {
      break;
    }
    const seg = text.slice(cur.end, next.start).trim();
    const hm = chatMetricUnitParenRe.test(seg);
    if ((segs > 0 ? isChatDateTimeCont : isChatBareDateLead)(seg, hm)) {
      endIdx = nextIdx;
      continue;
    }
    const kind = chatParenSegKind(seg, leftHasNeg);
    if (kind === '') {
      break;
    }
    if (kind === 'asYet') {
      kept.push(seg);
      hasAsYet = true;
    }
    endIdx = nextIdx;
  }
  return { endIdx, kept, hasAsYet };
}

function findChatParenSpan(
  text: string,
  hits: ReadonlyArray<ChatDelimHit>,
  i: number,
): ChatParenSpan | null {
  const open = hits[i];
  if (!open || open.ch === ')' || open.ch === ']') {
    return null;
  }
  const left = text.slice(Math.max(0, open.start - 40), open.start);
  const leftHasNeg = leftChatParenNegRe.test(left);
  const leftCtx = leftHasNeg || leftChatParenAuxRe.test(left);
  if (open.ch !== ',') {
    return findChatEnclosedParenSpan(
      text,
      hits,
      i,
      chatCloseDelimMap[open.ch] ?? open.ch,
      leftHasNeg,
      leftCtx,
    );
  }
  const { endIdx, kept, hasAsYet } = collectChatDelimChain(text, hits, i, open.ch, leftHasNeg);
  const close = endIdx > i ? hits[endIdx] : undefined;
  if (!close) {
    return null;
  }
  if (!hasAsYet && !leftCtx && !rightChatParenCtxRe.test(text.slice(close.end, close.end + 40))) {
    return { endIdx, replacement: null };
  }
  return { endIdx, replacement: kept.length > 0 ? ` ${kept.join(' ')} ` : ' ' };
}

/** Flattens parenthetical temporal/discourse interruptions so chat clause splits keep aux+negation intact. */
export function flattenChatParentheticalHedges(text: string): string {
  const hits: Array<ChatDelimHit> = [...text.matchAll(chatParenDelimRe)].map((m) => ({
    ch: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  if (hits.length < 2) {
    return text;
  }
  let out = '';
  let cursor = 0;
  let i = 0;
  while (i < hits.length - 1) {
    const span = findChatParenSpan(text, hits, i);
    const open = hits[i];
    const close = span ? hits[span.endIdx] : undefined;
    if (span && span.replacement !== null && open && close) {
      out += text.slice(cursor, open.start) + span.replacement;
      cursor = close.end;
      i = span.endIdx + 1;
    } else {
      i = span ? Math.max(i + 1, span.endIdx) : i + 1;
    }
  }
  return cursor === 0 ? text : out + text.slice(cursor);
}
