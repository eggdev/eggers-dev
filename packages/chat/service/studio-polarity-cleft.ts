/**
 * Linear-time cleft/relative-clause negation checker with lazy break-chunk caching
 * for Studio chat polarity grounding.
 */

export const copulaRe = /\b(?:is|are|was|were|seems?|feels?)\b/iu;
export const relOrPronRe = /\b(?:that|which)\b|\b(?=(?:i|we)\b)/iu;
const relOrPronSpanRe = /\b(?:(that|which)|(?:i|we))\b/giu;
const cleftBreakInLeftRe =
  /\b(?:and|but|however|because|since|when|where|if|unless|until|before|after|so|while|whilst|though|although)\b/iu;
const cleftBreakGlobalRe = /[.!?;,\n–—]+|\b(?:but|however|though|although|whereas)\b/giu;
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
