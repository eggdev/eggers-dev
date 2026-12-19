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

/**
 * Linear-time clause-scoped directional metric extraction and conflict checking
 * with coordinated-object direction inheritance for Studio chat grounding.
 */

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
    const sep = parts[p] ?? '';
    const next = parts[p + 1] ?? '';
    if (boundBridgeSepRe.test(sep.trim())) {
      const cand1 = `${tail}${sep}${next}`;
      const end1 = chatBoundSpanCrossingEnd(cand1, tail.length);
      if (end1 >= 0) {
        curChunks.push(sep, next);
        tail = cand1.slice(end1 + 1);
        continue;
      }
      if (p + 3 < parts.length && boundBridgeSepRe.test((parts[p + 2] ?? '').trim())) {
        const sep2 = parts[p + 2] ?? '';
        const next2 = parts[p + 3] ?? '';
        const cand2 = `${cand1}${sep2}${next2}`;
        const end2 = chatBoundSpanCrossingEnd(cand2, tail.length);
        if (end2 >= 0) {
          curChunks.push(sep, next, sep2, next2);
          tail = cand2.slice(end2 + 1);
          p += 2;
          continue;
        }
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
type TokFn = (text: string) => ReadonlyArray<string>;
type DirCue = {
  readonly dir: Dir;
  readonly start: number;
  readonly end: number;
  readonly neg?: boolean;
};
type DirClause = {
  readonly dir: Dir;
  readonly targets: ReadonlySet<string>;
  readonly neg?: boolean;
  readonly inherited?: boolean;
  readonly firstTok?: string;
  readonly isNonAction?: boolean;
};
const nKeyOf = (first: string | undefined, s: ReadonlySet<string>): string =>
  first ? `${first}\0${keyOf(s)}` : '';
const isNeutralExempt = (
  c: DirClause,
  proj: ReadonlyArray<string>,
  inc: DirIndex,
  dec: DirIndex,
): boolean =>
  Boolean(c.firstTok) &&
  !c.isNonAction &&
  proj.length < c.targets.size &&
  !inc.byToken.has(c.firstTok ?? '') &&
  !dec.byToken.has(c.firstTok ?? '');
const cueHits = (seg: string, re: RegExp, dir: Dir): Array<DirCue> =>
  [...seg.matchAll(re)].map((m) => ({ dir, start: m.index, end: m.index + m[0].length }));
const cuesInSegment = (seg: string): ReadonlyArray<DirCue> =>
  [...cueHits(seg, increaseDirRe, 'increase'), ...cueHits(seg, decreaseDirRe, 'decrease')].toSorted(
    (a, b) => a.start - b.start,
  );

function emitMixedCues(
  seg: string,
  cues: ReadonlyArray<DirCue>,
  tokenize: TokFn,
  out: Array<DirClause>,
): void {
  const afterList = cues.map(
    (cue, i) => new Set(tokenize(seg.slice(cue.end, cues[i + 1]?.start ?? seg.length))),
  );
  for (const [i, cue] of cues.entries()) {
    const after = afterList[i] ?? new Set<string>();
    const nextEmpty = i + 1 < cues.length && (afterList[i + 1]?.size ?? 0) === 0;
    const before =
      after.size === 0 || nextEmpty
        ? new Set(tokenize(seg.slice(i === 0 ? 0 : (cues[i - 1]?.end ?? 0), cue.start)))
        : new Set<string>();
    out.push({
      dir: cue.dir,
      ...(cue.neg ? { neg: true } : {}),
      targets: after.size === 0 || before.size > 0 ? before : after,
    });
  }
}

function recordNoCueSeg(
  seg: string,
  lastDir: Dir | undefined,
  coordNeutral: boolean,
  tokenize: TokFn,
  out: Array<DirClause>,
  neutralKeys: Set<string> | undefined,
  isMetricLabel: boolean,
): { readonly lastDir: Dir | undefined; readonly inNeutral: boolean } {
  if (lastDir !== undefined && !dirCoordBreakRe.test(seg)) {
    const toks = tokenize(seg);
    const targets = new Set(toks);
    if (targets.size > 0) {
      out.push({
        dir: lastDir,
        targets,
        inherited: true,
        firstTok: toks[0],
        isNonAction: isMetricLabel || nonActionLeadRe.test(seg),
      });
    }
    return { lastDir, inNeutral: false };
  }
  if (seg.trim() === '') {
    return { lastDir, inNeutral: coordNeutral };
  }
  const hasSubjPron = subjPronLeadRe.test(seg);
  const normSeg = hasSubjPron ? seg.replace(subjPronLeadRe, '') : seg;
  if (
    !isMetricLabel &&
    !nonActionLeadRe.test(normSeg) &&
    (hasSubjPron ||
      unambiguousActionVerbRe.test(normSeg) ||
      ((coordNeutral || lowerLeadRe.test(normSeg)) && nounVerbActionRe.test(normSeg)))
  ) {
    const toks = tokenize(normSeg);
    const targets = new Set(toks);
    if (toks[0] && targets.size > 0) {
      neutralKeys?.add(nKeyOf(toks[0], targets));
    }
    return { lastDir: undefined, inNeutral: true };
  }
  return { lastDir: undefined, inNeutral: false };
}

const negCueFastRe = /\b(?:not|never|cannot|no|nor|neither)\b|['’]t\b/iu;
const cueNegPrefixRe =
  /(?:\b(?:not|never|cannot|nor|neither|no(?:\s+longer)?)|['’]t)(?!\s+(?:only|just|merely|simply|solely)\b)\s+(?:(?:[a-z]{3,}ly|even|ever|still|yet|further|farther|much|very|any|more|to|be|been|being|have|get|getting|got)\s+){0,3}$/iu;
const cueNegOrBridgeRe =
  /^\s*(?:or|nor)\s+(?:(?:[a-z]{3,}ly|even|ever|still|yet|further|farther|much|very|any|more|to|be|been|being|have|get|getting|got)\s+){0,3}$/iu;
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
  for (const c of raw) {
    if (spans.some(([s, e]) => c.start >= s && c.start < e)) {
      lastNegEnd = -1;
      continue;
    }
    const isNeg =
      hasNeg &&
      (cueNegPrefixRe.test(seg.slice(Math.max(0, c.start - 48), c.start)) ||
        (lastNegEnd >= 0 && cueNegOrBridgeRe.test(seg.slice(lastNegEnd, c.start))));
    out.push(isNeg ? { ...c, neg: true } : c);
    lastNegEnd = isNeg ? c.end : -1;
  }
  return out;
}

const emitSegCues = (
  seg: string,
  cues: ReadonlyArray<DirCue>,
  tokenize: TokFn,
  out: Array<DirClause>,
): Dir | undefined => {
  const hasInc = cues.some((c) => c.dir === 'increase');
  const hasDec = cues.some((c) => c.dir === 'decrease');
  const hasNeg = cues.some((c) => c.neg);
  if (hasInc === hasDec || (hasNeg && cues.some((c) => !c.neg))) {
    emitMixedCues(seg, cues, tokenize, out);
  } else {
    out.push({
      dir: hasInc ? 'increase' : 'decrease',
      ...(hasNeg ? { neg: true } : {}),
      targets: new Set(tokenize(seg.replaceAll(increaseDirRe, ' ').replaceAll(decreaseDirRe, ' '))),
    });
  }
  return hasNeg ? undefined : cues.at(-1)?.dir;
};
function dirClausesOf(
  texts: ReadonlyArray<string>,
  tokenize: TokFn,
  neutralKeys?: Set<string>,
): ReadonlyArray<DirClause> {
  const out: Array<DirClause> = [];
  for (const text of texts) {
    const parts = rejoinBoundSoParts(
      splitChatDelimKeepingAdverbialYet(stripListBullets(text), chatDirSplitGlobalRe),
    );
    const labelTails = computeChatMetricLabelTails(parts);
    let lastDir: Dir | undefined;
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
            tokenize,
            out,
            neutralKeys,
            hasChatInlineMetricLabel(seg) || labelTails[p] === 1,
          ));
        }
        continue;
      }
      lastDir = emitSegCues(seg, cues, tokenize, out);
      inNeutral = false;
    }
  }
  return out;
}

function hasOppConflict(
  dir: Dir,
  inherited: boolean | undefined,
  proj: ReadonlyArray<string>,
  inc: DirIndex,
  dec: DirIndex,
  cache: UnmatchedMap,
): boolean {
  const [same, opp] = dir === 'increase' ? [inc, dec] : [dec, inc];
  const bestSame = bestOverlapOf(proj, same);
  if (!inherited && bestSame === 0) {
    return true;
  }
  if (!opp.hasAny) {
    return false;
  }
  const bestOpp = bestOverlapOf(proj, opp);
  return (
    (inherited ? bestOpp > bestSame : bestOpp >= bestSame) ||
    isSmuggledFrom(proj, same, opp, dir === 'increase' ? 'decrease' : 'increase', cache)
  );
}

function indexSourceClauses(sources: ReadonlyArray<string>, tokenize: TokFn) {
  const [inc, dec, negInc, negDec] = [makeIndex(), makeIndex(), makeIndex(), makeIndex()];
  const neutralKeys = new Set<string>();
  const inheritedSrcs: Array<DirClause> = [];
  for (const src of dirClausesOf(sources, tokenize, neutralKeys)) {
    if (src.neg) {
      addClauseToIndex(src.dir === 'increase' ? negInc : negDec, src.targets);
    } else if (src.inherited) {
      inheritedSrcs.push(src);
    } else {
      addClauseToIndex(src.dir === 'increase' ? inc : dec, src.targets);
    }
  }
  const preCache: UnmatchedMap = new Map();
  const accepted: Array<DirClause> = [];
  for (const src of inheritedSrcs) {
    const proj = projOf(src.targets, inc, dec);
    if (proj.length > 0 && hasOppConflict(src.dir, true, proj, inc, dec, preCache)) {
      if (isNeutralExempt(src, proj, inc, dec)) {
        neutralKeys.add(nKeyOf(src.firstTok, src.targets));
      }
    } else {
      accepted.push(src);
    }
  }
  if (accepted.length > 0) {
    for (const idx of [inc, dec]) {
      idx.overlapCache.clear();
      idx.freqCache.clear();
    }
    for (const src of accepted) {
      addClauseToIndex(src.dir === 'increase' ? inc : dec, src.targets);
    }
  }
  return { inc, dec, negInc, negDec, neutralKeys };
}

function isCandConflict(
  cand: DirClause,
  inc: DirIndex,
  dec: DirIndex,
  neutralKeys: ReadonlySet<string>,
  cache: UnmatchedMap,
  checked: Set<string>,
): boolean {
  const same = cand.dir === 'increase' ? inc : dec;
  const proj = cand.targets.size === 0 ? [] : projOf(cand.targets, inc, dec);
  if (proj.length === 0) {
    return !cand.inherited && (cand.targets.size > 0 || !same.hasAny);
  }
  if (
    cand.inherited &&
    isNeutralExempt(cand, proj, inc, dec) &&
    neutralKeys.has(nKeyOf(cand.firstTok, cand.targets))
  ) {
    return false;
  }
  const memoKey = `${cand.neg ? 'n' : 'p'}\0${cand.dir}\0${cand.inherited ? '1' : '0'}\0${proj.join('\0')}`;
  if (checked.has(memoKey)) {
    return false;
  }
  const conflict = hasOppConflict(cand.dir, cand.inherited, proj, inc, dec, cache);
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
  const { inc, dec, negInc, negDec, neutralKeys } = indexSourceClauses(sources, tokenize);
  const emptyKeys = new Set<string>();
  const [posCache, negCache]: [UnmatchedMap, UnmatchedMap] = [new Map(), new Map()];
  const checked = new Set<string>();
  return candClauses.some((cand) =>
    cand.neg
      ? isCandConflict(cand, negInc, negDec, emptyKeys, negCache, checked)
      : isCandConflict(cand, inc, dec, neutralKeys, posCache, checked),
  );
}
