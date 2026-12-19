import { stripListBullets } from '@repo/chat/service/studio-metric-rel';
import {
  addClauseToIndex,
  bestOverlapOf,
  chatBoundSpanCrossingEnd,
  chatNegatedCopulaBoundSpans,
  computeChatMetricLabelTails,
  hasChatInlineMetricLabel,
  isSmuggledFrom,
  keyOf,
  makeIndex,
  projOf,
} from '@repo/chat/service/studio-polarity-dir-index';
import type { Dir, DirIndex, UnmatchedMap } from '@repo/chat/service/studio-polarity-dir-index';
import { splitChatDelimKeepingAdverbialYet } from '@repo/chat/service/studio-polarity-frame';

/** Linear-time clause-scoped directional metric grounding for Studio chat. */

const chatDirSplitGlobalRe =
  /[•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎….\u2012\u2015\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF]+|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?:={4,}|-{2,}>?|<-{2,}>?|<-+>|->|=>|>{2,}|<{2,}|≫{2,}|≪{2,}|&{2,})(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?!\++(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|<\/[a-z])(?:[<>+*/^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]|(?<!\d)%)[<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])=(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<!\s)\s+(?:=|\/{2,}|[#@^\\_]+|\++|\*+)\s+(?!\s|[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)|[>≫≪~≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬](?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|<(?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d))|>|\/?[a-z])|(?<!\?)\?+(?![?=])|(?<!!)!+(?![!=])|[;,\n–—]+|(?<!\|)\|+(?![|=])|(?:(?![°©®™¦\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}){1,64}|(?:(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≢≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{Sm}){1,64}|(?<!\s)\s+&(?!&|=)\s+|(?<!\s)(?:\s+\/(?!=)\s*|\/(?:\s+|(?=[([])))|(?<=[)\]])\/\s*|\b(?:and|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b/giu;
const boundBridgeSepRe = /^(?:so|as)$/iu;

function rejoinBoundSoParts(parts: ReadonlyArray<string>): Array<string> {
  if (parts.length < 3) {
    return [...parts];
  }
  const out: Array<string> = [];
  let curChunks: Array<string> = [parts[0] ?? ''];
  let tail = parts[0] ?? '';
  for (let p = 1; p + 1 < parts.length; p += 2) {
    const [sep, next] = [parts[p] ?? '', parts[p + 1] ?? ''];
    if (boundBridgeSepRe.test(sep.trim())) {
      const cand1 = `${tail}${sep}${next}`;
      const end1 = chatBoundSpanCrossingEnd(cand1, tail.length);
      if (end1 >= 0) {
        curChunks.push(sep, next);
        tail = cand1.slice(end1 + 1);
        continue;
      }
      const [sep2, next2] = [parts[p + 2] ?? '', parts[p + 3] ?? ''];
      const cand2 =
        p + 3 < parts.length && boundBridgeSepRe.test(sep2.trim()) ? `${cand1}${sep2}${next2}` : '';
      const end2 = cand2 ? chatBoundSpanCrossingEnd(cand2, tail.length) : -1;
      if (end2 >= 0) {
        curChunks.push(sep, next, sep2, next2);
        tail = cand2.slice(end2 + 1);
        p += 2;
        continue;
      }
    }
    out.push(curChunks.length === 1 ? (curChunks[0] ?? '') : curChunks.join(''), sep);
    curChunks = [next];
    tail = next;
  }
  out.push(curChunks.length === 1 ? (curChunks[0] ?? '') : curChunks.join(''));
  return out;
}
const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop(?!-in\b)|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/giu;
const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth(?!-stage\b)|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|higher|slower|longer|larger)\b/giu;
const dirCoordDelimRe =
  /^(?:,|&|\+|and|or|plus|as\s+well\s+as|along\s+with|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|alongside|besides|also|additionally|furthermore|moreover|simultaneously|concurrently|then)$/iu;
const dirCoordBreakRe =
  /^\s*(?:i|we|you|they|he|she|it|there|not|no|never|without|to\s+[a-z]+)\b|\b(?:not|no|never|without|is|are|was|were|be|been|being|am|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must)\b/iu;
const advLeadExpr =
  '(?:(?!(?:early|family|daily|weekly|monthly|yearly|hourly|quarterly|only)\\b)[a-z]{3,}ly\\s+)?';
const unambiguousActionVerbRe = new RegExp(
  String.raw`^\s*${advLeadExpr}(?:(?!(?:[a-z]*(?:size|prize|aize|seize))\b)[a-z]{3,}ize|analy[sz]e|cataly[sz]e|(?!(?:[a-z]*(?:wise|noise|poise|praise|chaise|malaise|valise|sunrise|demise|premise|promise|surprise|exercise|enterprise|franchise|merchandise|expertise|paradise|treatise|tortoise|porpoise|turquoise|precise|concise|cruise|guise|size|prize))\b)[a-z]{3,}ise|(?!(?:spotify|shopify|netlify|passify)\b)[a-z]{2,}ify|track|observe|verify|inspect|evaluate|assess|validate|ensure|keep|maintain|preserve|sustain|protect|collect|manage|operate|explain|describe|mention|diagnose|troubleshoot|explore|examine|predict|recheck|retest|rerun|confirm|compare|correlate|calculate|calibrate|compute|tabulate|investigate|simulate|annotate|isolate|derive|reconcile|oversee|supervise)\b`,
  'iu',
);
const nounVerbActionRe = new RegExp(
  String.raw`^\s*${advLeadExpr}(?:monitor|test|record|display|report|trace|log|profile|graph|map|chart|plot|study|probe|model|sample|measure|benchmark|audit|review|watch|check|balance|show|surface|render|document|forecast|replay|triage|debug|aggregate|estimate|guard|hold|highlight|contrast|gauge|instrument|capture|cache|query|index|scan|ping|poll|stream|filter|sort|rank|score|tag|label|flag|mark|note|print|dump|export|import|fetch|store|save|archive|mirror|sync|diff|lint|parse|alert|project|group|list|schedule|trigger|route|proxy|relay|publish|emit|ingest|count)\b`,
  'iu',
);
const lowerLeadRe = /^\s*[a-z]/u;
const nonActionLeadRe =
  /^\s*(?:the|a|an|this|that|these|those|my|our|your|his|her|its|their|average|avg|mean|median|min|minimum|max|maximum|peak|tail|p\d+|total|overall|net|gross|raw|baseline|current|prior|previous|initial|final|typical|normal|daily|weekly|monthly|annual|quarterly)\b/iu;
const subjPronLeadRe = /^\s*(?:i|we|you|they|he|she)\s+/iu;
const negStripRe =
  /\b(?:not|never|cannot|no|nor|neither|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)\b/giu;
type TokFn = (text: string) => ReadonlyArray<string>;
type DirState = { dir: Dir; neg: boolean };
type DirCue = { dir: Dir; start: number; end: number; neg?: boolean };
type DirClause = {
  dir: Dir;
  targets: ReadonlySet<string>;
  neg?: boolean;
  inherited?: boolean;
  firstTok?: string;
  isNonAction?: boolean;
};
type ClauseCtx = { tokenize: TokFn; out: Array<DirClause>; neutralKeys?: Set<string> };
const nKeyOf = (f: string | undefined, s: ReadonlySet<string>) => (f ? `${f}\0${keyOf(s)}` : '');
const isNeutralExempt = (c: DirClause, p: ReadonlyArray<string>, i: DirIndex, d: DirIndex) =>
  Boolean(c.firstTok) &&
  !c.isNonAction &&
  p.length < c.targets.size &&
  !i.byToken.has(c.firstTok ?? '') &&
  !d.byToken.has(c.firstTok ?? '');
const cueHits = (seg: string, re: RegExp, dir: Dir): Array<DirCue> =>
  [...seg.matchAll(re)].map((m) => ({ dir, start: m.index, end: m.index + m[0].length }));
const cuesInSegment = (seg: string): ReadonlyArray<DirCue> =>
  [...cueHits(seg, increaseDirRe, 'increase'), ...cueHits(seg, decreaseDirRe, 'decrease')].toSorted(
    (a, b) => a.start - b.start,
  );
function emitMixedCues(seg: string, cues: ReadonlyArray<DirCue>, ctx: ClauseCtx): void {
  const toks = (s: string, neg?: boolean) => ctx.tokenize(neg ? s.replaceAll(negStripRe, ' ') : s);
  const afterList = cues.map((c, i) =>
    toks(seg.slice(c.end, cues[i + 1]?.start ?? seg.length), c.neg),
  );
  for (const [i, cue] of cues.entries()) {
    const after = new Set(afterList[i]);
    const nextEmpty = i + 1 < cues.length && (afterList[i + 1]?.length ?? 0) === 0;
    const prevEnd = i === 0 ? 0 : (cues[i - 1]?.end ?? 0);
    const before =
      after.size === 0 || nextEmpty
        ? new Set(toks(seg.slice(prevEnd, cue.start), cue.neg))
        : new Set<string>();
    const targets = after.size === 0 || before.size > 0 ? before : after;
    ctx.out.push({ dir: cue.dir, ...(cue.neg ? { neg: true } : {}), targets });
  }
}
function recordNoCueSeg(
  seg: string,
  lastDir: DirState | undefined,
  coordNeutral: boolean,
  ctx: ClauseCtx,
  isLabel: boolean,
): { lastDir: DirState | undefined; inNeutral: boolean } {
  if (lastDir !== undefined && !dirCoordBreakRe.test(seg)) {
    const toks = ctx.tokenize(seg);
    const targets = new Set(toks);
    if (targets.size > 0) {
      const neg = lastDir.neg ? { neg: true } : {};
      const isNonAction = isLabel || nonActionLeadRe.test(seg);
      ctx.out.push({
        dir: lastDir.dir,
        ...neg,
        targets,
        inherited: true,
        firstTok: toks[0],
        isNonAction,
      });
    }
    return { lastDir, inNeutral: false };
  }
  if (seg.trim() === '') {
    return { lastDir, inNeutral: coordNeutral };
  }
  const hasSubjPron = subjPronLeadRe.test(seg);
  const normSeg = hasSubjPron ? seg.replace(subjPronLeadRe, '') : seg;
  const isNeutral =
    !isLabel &&
    !nonActionLeadRe.test(normSeg) &&
    (hasSubjPron ||
      unambiguousActionVerbRe.test(normSeg) ||
      ((coordNeutral || lowerLeadRe.test(normSeg)) && nounVerbActionRe.test(normSeg)));
  if (isNeutral) {
    const toks = ctx.tokenize(normSeg);
    const targets = new Set(toks);
    if (toks[0] && targets.size > 0) {
      ctx.neutralKeys?.add(nKeyOf(toks[0], targets));
    }
    return { lastDir: undefined, inNeutral: true };
  }
  return { lastDir: undefined, inNeutral: false };
}

const negCueFastRe = /\b(?:not|never|cannot|no|nor|neither)\b|['’]t\b/iu;
const cueNegPrefixRe =
  /(?:\b(?:not|never|cannot|nor|neither|no(?:\s+longer)?)|['’]t)(?!\s+(?:only|just|merely|simply|solely)\b)\s+(?:(?:[a-z]{3,}ly|even|ever|still|yet|further|farther|much|very|any|more|to|be|been|being|have|get|getting|got)\s+){0,3}$/iu;
const cueNegOrBridgeRe =
  /^\s*(?:(?:(?!(?:but|however|yet|though|although|while|whereas|because|since|so|if|unless|that|which|who|when|where|i|we|you|they|he|she|it|there|is|are|was|were|has|have|had|do|does|did|will|would|can|could|may|might|must|shall)\b)[a-z0-9'’$€£¥%.\u2010\u2011-]+\s+){0,5})?(?:or|nor)\s+(?:(?:[a-z]{3,}ly|even|ever|still|yet|further|farther|much|very|any|more|to|be|been|being|have|get|getting|got)\s+){0,3}$/iu;
function classifyCues(
  seg: string,
  raw: ReadonlyArray<DirCue>,
  spans: ReadonlyArray<readonly [number, number]>,
): ReadonlyArray<DirCue> {
  const hasNeg = negCueFastRe.test(seg);
  if (spans.length === 0 && !hasNeg) {
    return raw;
  }
  const out: Array<DirCue> = [];
  let lastNegEnd = -1;
  let spIdx = 0;
  for (const c of raw) {
    while (spIdx < spans.length && (spans[spIdx]?.[1] ?? 0) <= c.start) {
      spIdx += 1;
    }
    const sp = spans[spIdx];
    if (sp && c.start >= sp[0] && c.start < sp[1]) {
      lastNegEnd = -1;
      continue;
    }
    const isNeg =
      hasNeg &&
      (cueNegPrefixRe.test(seg.slice(Math.max(0, c.start - 48), c.start)) ||
        (lastNegEnd >= 0 &&
          c.start - lastNegEnd <= 80 &&
          cueNegOrBridgeRe.test(seg.slice(lastNegEnd, c.start))));
    out.push(isNeg ? { ...c, neg: true } : c);
    lastNegEnd = isNeg ? c.end : -1;
  }
  return out;
}

const emitSegCues = (
  seg: string,
  cues: ReadonlyArray<DirCue>,
  ctx: ClauseCtx,
): DirState | undefined => {
  const hasInc = cues.some((c) => c.dir === 'increase');
  const hasDec = cues.some((c) => c.dir === 'decrease');
  const hasNeg = cues.some((c) => c.neg);
  if (hasInc === hasDec || (hasNeg && cues.some((c) => !c.neg))) {
    emitMixedCues(seg, cues, ctx);
  } else {
    const stripped = (hasNeg ? seg.replaceAll(negStripRe, ' ') : seg)
      .replaceAll(increaseDirRe, ' ')
      .replaceAll(decreaseDirRe, ' ');
    ctx.out.push({
      dir: hasInc ? 'increase' : 'decrease',
      ...(hasNeg ? { neg: true } : {}),
      targets: new Set(ctx.tokenize(stripped)),
    });
  }
  const last = cues.at(-1);
  return last ? { dir: last.dir, neg: Boolean(last.neg) } : undefined;
};
function dirClausesOf(
  texts: ReadonlyArray<string>,
  tokenize: TokFn,
  neutralKeys?: Set<string>,
): ReadonlyArray<DirClause> {
  const out: Array<DirClause> = [];
  const ctx: ClauseCtx = { tokenize, out, neutralKeys };
  for (const text of texts) {
    const parts = rejoinBoundSoParts(
      splitChatDelimKeepingAdverbialYet(stripListBullets(text), chatDirSplitGlobalRe),
    );
    const labelTails = computeChatMetricLabelTails(parts);
    let lastDir: DirState | undefined;
    let inNeutral = false;
    for (let p = 0; p < parts.length; p += 2) {
      const seg = parts[p] ?? '';
      const sep = p > 0 ? (parts[p - 1] ?? '').trim() : '';
      const coordCont = sep !== '' && dirCoordDelimRe.test(sep);
      if (sep !== '' && !coordCont) {
        lastDir = undefined;
        inNeutral = false;
      }
      const rawCues = cuesInSegment(seg);
      const negSpans =
        rawCues.length > 0 && /\d/u.test(seg) ? chatNegatedCopulaBoundSpans(seg) : [];
      const cues = classifyCues(seg, rawCues, negSpans);
      if (cues.length === 0) {
        if (rawCues.length > 0) {
          lastDir = undefined;
          inNeutral = false;
        } else {
          ({ lastDir, inNeutral } = recordNoCueSeg(
            seg,
            lastDir,
            inNeutral && coordCont,
            ctx,
            hasChatInlineMetricLabel(seg) || labelTails[p] === 1,
          ));
        }
        continue;
      }
      lastDir = emitSegCues(seg, cues, ctx);
      inNeutral = false;
    }
  }
  return out;
}

type IndexPair = readonly [DirIndex, DirIndex];
function hasOppConflict(
  dir: Dir,
  inh: boolean | undefined,
  proj: ReadonlyArray<string>,
  pair: IndexPair,
  cache: UnmatchedMap,
): boolean {
  const [same, opp] = dir === 'increase' ? pair : [pair[1], pair[0]];
  const bestSame = bestOverlapOf(proj, same);
  if (!inh && bestSame === 0) {
    return true;
  }
  if (!opp.hasAny) {
    return false;
  }
  const bestOpp = bestOverlapOf(proj, opp);
  return (
    (inh ? bestOpp > bestSame : bestOpp >= bestSame) ||
    isSmuggledFrom(proj, same, opp, dir === 'increase' ? 'decrease' : 'increase', cache)
  );
}
function applyInherited(
  srcs: ReadonlyArray<DirClause>,
  pair: IndexPair,
  neutralKeys: Set<string>,
): void {
  if (srcs.length === 0) {
    return;
  }
  const [inc, dec] = pair;
  const preCache: UnmatchedMap = new Map();
  const accepted: Array<DirClause> = [];
  for (const src of srcs) {
    const proj = projOf(src.targets, inc, dec);
    if (proj.length > 0 && hasOppConflict(src.dir, true, proj, pair, preCache)) {
      if (isNeutralExempt(src, proj, inc, dec)) {
        neutralKeys.add(nKeyOf(src.firstTok, src.targets));
      }
    } else {
      accepted.push(src);
    }
  }
  if (accepted.length > 0) {
    for (const idx of pair) {
      idx.overlapCache.clear();
      idx.freqCache.clear();
    }
    for (const src of accepted) {
      addClauseToIndex(src.dir === 'increase' ? inc : dec, src.targets);
    }
  }
}
function indexSourceClauses(sources: ReadonlyArray<string>, tokenize: TokFn) {
  const pos: IndexPair = [makeIndex(), makeIndex()];
  const neg: IndexPair = [makeIndex(), makeIndex()];
  const [neutralKeys, negNeutralKeys] = [new Set<string>(), new Set<string>()];
  const [posInh, negInh]: [Array<DirClause>, Array<DirClause>] = [[], []];
  for (const src of dirClausesOf(sources, tokenize, neutralKeys)) {
    if (src.inherited) {
      (src.neg ? negInh : posInh).push(src);
    } else {
      const pair = src.neg ? neg : pos;
      addClauseToIndex(src.dir === 'increase' ? pair[0] : pair[1], src.targets);
    }
  }
  applyInherited(posInh, pos, neutralKeys);
  applyInherited(negInh, neg, negNeutralKeys);
  return { pos, neg, neutralKeys, negNeutralKeys };
}
function isCandConflict(
  cand: DirClause,
  pair: IndexPair,
  keys: ReadonlySet<string>,
  cache: UnmatchedMap,
  checked: Set<string>,
): boolean {
  const [inc, dec] = pair;
  const same = cand.dir === 'increase' ? inc : dec;
  const proj = cand.targets.size === 0 ? [] : projOf(cand.targets, inc, dec);
  if (proj.length === 0) {
    return !cand.inherited && (cand.targets.size > 0 || !same.hasAny);
  }
  if (
    cand.inherited &&
    isNeutralExempt(cand, proj, inc, dec) &&
    keys.has(nKeyOf(cand.firstTok, cand.targets))
  ) {
    return false;
  }
  const memoKey = `${cand.neg ? 'n' : 'p'}\0${cand.dir}\0${cand.inherited ? '1' : '0'}\0${proj.join('\0')}`;
  if (checked.has(memoKey)) {
    return false;
  }
  const conflict = hasOppConflict(cand.dir, cand.inherited, proj, pair, cache);
  if (!conflict) {
    checked.add(memoKey);
  }
  return conflict;
}
/** Whether `candidate` binds a direction to an unsupported, swapped, or smuggled target in chat. */
export function hasChatDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
  tokenize: TokFn,
): boolean {
  const candClauses = dirClausesOf([candidate], tokenize);
  if (candClauses.length === 0) {
    return false;
  }
  const { pos, neg, neutralKeys, negNeutralKeys } = indexSourceClauses(sources, tokenize);
  const [posCache, negCache, checked] = [new Map(), new Map(), new Set<string>()];
  return candClauses.some((c) =>
    isCandConflict(
      c,
      c.neg ? neg : pos,
      c.neg ? negNeutralKeys : neutralKeys,
      c.neg ? negCache : posCache,
      checked,
    ),
  );
}
