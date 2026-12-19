import { stripListBullets } from '@repo/chat/service/studio-metric-rel';
import {
  addClauseToIndex,
  bestOverlapOf,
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
const dirApproxExpr =
  '(?:approx(?:imately)?\\.?|about|around|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)';
const dirNegExceedExpr =
  "(?:(?:(?:does|did|do|has|have|had|is|are|was|were|must|should|shall|will|would|can|could|may|might)\\s+)?(?:not(?:\\s+ever)?(?:\\s+to)?|never(?:\\s+to)?)|(?:cannot|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)(?:\\s+ever)?)\\s+exceed(?:s|ed|ing)?";
const boundAdvWordExpr =
  '(?:strictly|well|far|just|right|always|safely|reliably|consistently|comfortably|permanently|continuously|tightly|firmly|steadily|directly|exactly|precisely|slightly|significantly|substantially|considerably|marginally|barely|narrowly|closely|routinely|typically|normally|generally|usually|still|currently|presently|effectively|essentially|ideally)';
const optCopulaAdv = `(?:${boundAdvWordExpr}\\s+){0,2}`;
const singleCmpStickyRe = new RegExp(
  String.raw`(?:<=|>=|!==|===|!=|==|<>|[<>≤≥≦≧≠≢=~≈∼≃≅≡≲≳±∓]|(?:up|down)\s+to\b|(?:at|no)\s+(?:most|least)\b|at\s+or\s+(?:below|under|above|over)\b|(?:(?:no|not|never|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\s+)?(?:more|less|fewer|greater|higher|lower)\s+than\b|${dirNegExceedExpr}\b|exceed(?:s|ed|ing)?\b|beyond\b|short\s+of\b|under\b|below\b|over\b|above\b|within\b|${dirApproxExpr}(?:\s+equal\s+to)?\b|equal\s+to\b|plus(?:\s+or\s+|\s*[-/–—]\s*)minus\b|${boundAdvWordExpr}\b)\s*`,
  'iyu',
);
const signedNumStickyRe =
  /(?:(?:negative|minus)\s+(?:[$€£¥]\s*)?|[-+−]\s*(?:[$€£¥]\s*)?|[$€£¥]\s*(?:[-+−]\s*)?)?\d/iuy;
const passiveBoundExpr =
  '(?:kept|held|maintained|capped(?:\\s+at)?|limited(?:\\s+to)?|bounded(?:\\s+by)?|restricted(?:\\s+to)?|set(?:\\s+(?:to|at))?|fixed(?:\\s+at)?|pinned(?:\\s+(?:to|at))?|targeted(?:\\s+at)?|measured(?:\\s+at)?|recorded(?:\\s+at)?|reported(?:\\s+at)?|observed(?:\\s+at)?)';
const labelCopulaExpr = `(?:(?:(?:must|should|shall|will|would|can|could|may|might)\\s+${optCopulaAdv})?(?:be(?:\\s+${optCopulaAdv}${passiveBoundExpr})?|stay|remain)|(?:is|are|was|were)(?:\\s+${optCopulaAdv}${passiveBoundExpr})?|${optCopulaAdv}(?:stays|remains))`;
const labelCopulaStickyRe = new RegExp(String.raw`${labelCopulaExpr}\s+`, 'iyu');
const labelPrefixStickyRe = /\s*(?:(?:[:—–=([-]|->|=>)\s*){0,4}/uy;
const inlineLeadRe = new RegExp(
  String.raw`(?:[:—–=([]|(?<=\s)-)\s*|(?<![<>+*/%^&|~!?@#\\=:-])(?:<=|>=|!==|===|!=|==|<>|[<>≤≥≦≧≠≢=~≈∼≃≅≡≲≳±∓])\s*|(?:^|\s)${labelCopulaExpr}\s+`,
  'giu',
);
const metricLabelSepRe = /^(?:[:—–=([-]+|->|=>|::|:=)$/u;
const labelFillerRe = /^\s*(?:(?:[:—–=([-]|->|=>)\s*){0,4}$/u;
function peelCmpToNum(text: string, start: number) {
  let pos = start;
  while (pos < text.length) {
    signedNumStickyRe.lastIndex = pos;
    if (signedNumStickyRe.test(text)) {
      return { matched: true, end: pos };
    }
    singleCmpStickyRe.lastIndex = pos;
    if (!singleCmpStickyRe.test(text)) {
      return { matched: false, end: pos };
    }
    pos = singleCmpStickyRe.lastIndex;
  }
  return { matched: false, end: pos };
}
function isChatMetricLabelVal(val: string): boolean {
  if (!/\d/u.test(val)) {
    return false;
  }
  labelPrefixStickyRe.lastIndex = 0;
  labelPrefixStickyRe.exec(val);
  let pos = labelPrefixStickyRe.lastIndex;
  labelCopulaStickyRe.lastIndex = pos;
  if (labelCopulaStickyRe.test(val)) {
    pos = labelCopulaStickyRe.lastIndex;
  }
  return peelCmpToNum(val, pos).matched;
}
function hasChatInlineMetricLabel(clause: string): boolean {
  if (!/\d/u.test(clause)) {
    return false;
  }
  let checkedUntil = -1;
  for (const m of clause.matchAll(inlineLeadRe)) {
    const start = m.index + m[0].length;
    if (start <= checkedUntil) {
      continue;
    }
    const res = peelCmpToNum(clause, start);
    if (res.matched) {
      return true;
    }
    checkedUntil = res.end;
  }
  return false;
}
function computeChatMetricLabelTails(parts: ReadonlyArray<string>): Uint8Array {
  const hits = new Uint8Array(parts.length);
  let tailHit = false;
  for (let p = parts.length - 1; p >= 0; p -= 2) {
    if (p + 2 < parts.length) {
      const sep = (parts[p + 1] ?? '').trim();
      const val = parts[p + 2] ?? '';
      tailHit =
        metricLabelSepRe.test(sep) &&
        (isChatMetricLabelVal(val) || (tailHit && labelFillerRe.test(val)));
    } else {
      tailHit = false;
    }
    if (tailHit) {
      hits[p] = 1;
    }
  }
  return hits;
}
const nonActionLeadRe =
  /^\s*(?:the|a|an|this|that|these|those|my|our|your|his|her|its|their|average|avg|mean|median|min|minimum|max|maximum|peak|tail|p\d+|total|overall|net|gross|raw|baseline|current|prior|previous|initial|final|typical|normal|daily|weekly|monthly|annual|quarterly)\b/iu;
const subjPronLeadRe = /^\s*(?:i|we|you|they|he|she)\s+/iu;

type TokFn = (text: string) => ReadonlyArray<string>;
type DirCue = { readonly dir: Dir; readonly start: number; readonly end: number };
type DirClause = {
  readonly dir: Dir;
  readonly targets: ReadonlySet<string>;
  readonly inherited?: boolean;
  readonly firstTok?: string;
  readonly isNonAction?: boolean;
};

const nKeyOf = (first: string | undefined, s: ReadonlySet<string>): string =>
  first ? `${first}\0${keyOf(s)}` : '';
const isNeutralExempt = (
  firstTok: string | undefined,
  targets: ReadonlySet<string>,
  isNonAction: boolean | undefined,
  proj: ReadonlyArray<string>,
  inc: DirIndex,
  dec: DirIndex,
): boolean =>
  Boolean(firstTok) &&
  !isNonAction &&
  proj.length < targets.size &&
  !inc.byToken.has(firstTok ?? '') &&
  !dec.byToken.has(firstTok ?? '');
const cuesInSegment = (seg: string): ReadonlyArray<DirCue> =>
  [
    ...[...seg.matchAll(increaseDirRe)].map((m) => ({
      dir: 'increase' as const,
      start: m.index,
      end: m.index + m[0].length,
    })),
    ...[...seg.matchAll(decreaseDirRe)].map((m) => ({
      dir: 'decrease' as const,
      start: m.index,
      end: m.index + m[0].length,
    })),
  ].toSorted((a, b) => a.start - b.start);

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
    let targets = afterList[i] ?? new Set<string>();
    const nextEmpty = i + 1 < cues.length && (afterList[i + 1]?.size ?? 0) === 0;
    if (targets.size === 0 || nextEmpty) {
      const before = new Set(tokenize(seg.slice(i === 0 ? 0 : (cues[i - 1]?.end ?? 0), cue.start)));
      if (targets.size === 0 || before.size > 0) {
        targets = before;
      }
    }
    out.push({ dir: cue.dir, targets });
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
  if (!isMetricLabel) {
    const hasSubjPron = subjPronLeadRe.test(seg);
    const normSeg = hasSubjPron ? seg.replace(subjPronLeadRe, '') : seg;
    const isVerbLead =
      !nonActionLeadRe.test(normSeg) &&
      (hasSubjPron ||
        unambiguousActionVerbRe.test(normSeg) ||
        ((coordNeutral || lowerLeadRe.test(normSeg)) && nounVerbActionRe.test(normSeg)));
    if (isVerbLead) {
      const toks = tokenize(normSeg);
      const targets = new Set(toks);
      if (toks[0] && targets.size > 0) {
        neutralKeys?.add(nKeyOf(toks[0], targets));
      }
      return { lastDir: undefined, inNeutral: true };
    }
  }
  return { lastDir: undefined, inNeutral: false };
}

function dirClausesOf(
  texts: ReadonlyArray<string>,
  tokenize: TokFn,
  neutralKeys?: Set<string>,
): ReadonlyArray<DirClause> {
  const out: Array<DirClause> = [];
  for (const text of texts) {
    const parts = splitChatDelimKeepingAdverbialYet(stripListBullets(text), chatDirSplitGlobalRe);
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
      const cues = cuesInSegment(seg);
      if (cues.length === 0) {
        const isMetricLabel = hasChatInlineMetricLabel(seg) || labelTails[p] === 1;
        ({ lastDir, inNeutral } = recordNoCueSeg(
          seg,
          lastDir,
          inNeutral && coordCont,
          tokenize,
          out,
          neutralKeys,
          isMetricLabel,
        ));
        continue;
      }
      const hasInc = cues.some((cue) => cue.dir === 'increase');
      const hasDec = cues.some((cue) => cue.dir === 'decrease');
      if (hasInc === hasDec) {
        emitMixedCues(seg, cues, tokenize, out);
      } else {
        out.push({
          dir: hasInc ? 'increase' : 'decrease',
          targets: new Set(
            tokenize(seg.replaceAll(increaseDirRe, ' ').replaceAll(decreaseDirRe, ' ')),
          ),
        });
      }
      lastDir = cues.at(-1)?.dir;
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
  const same = dir === 'increase' ? inc : dec;
  const opp = dir === 'increase' ? dec : inc;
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
  const inc = makeIndex();
  const dec = makeIndex();
  const neutralKeys = new Set<string>();
  const inheritedSrcs: Array<DirClause> = [];
  for (const src of dirClausesOf(sources, tokenize, neutralKeys)) {
    if (src.inherited) {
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
      if (isNeutralExempt(src.firstTok, src.targets, src.isNonAction, proj, inc, dec)) {
        neutralKeys.add(nKeyOf(src.firstTok, src.targets));
      }
    } else {
      accepted.push(src);
    }
  }
  if (accepted.length > 0) {
    inc.overlapCache.clear();
    inc.freqCache.clear();
    dec.overlapCache.clear();
    dec.freqCache.clear();
    for (const src of accepted) {
      addClauseToIndex(src.dir === 'increase' ? inc : dec, src.targets);
    }
  }
  return { inc, dec, neutralKeys };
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
  if (cand.targets.size === 0) {
    return !cand.inherited && !same.hasAny;
  }
  const proj = projOf(cand.targets, inc, dec);
  if (proj.length === 0) {
    return !cand.inherited;
  }
  if (
    cand.inherited &&
    isNeutralExempt(cand.firstTok, cand.targets, cand.isNonAction, proj, inc, dec) &&
    neutralKeys.has(nKeyOf(cand.firstTok, cand.targets))
  ) {
    return false;
  }
  const memoKey = `${cand.dir}\0${cand.inherited ? '1' : '0'}\0${proj.join('\0')}`;
  if (checked.has(memoKey)) {
    return false;
  }
  if (hasOppConflict(cand.dir, cand.inherited, proj, inc, dec, cache)) {
    return true;
  }
  checked.add(memoKey);
  return false;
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
  const { inc, dec, neutralKeys } = indexSourceClauses(sources, tokenize);
  const cache: UnmatchedMap = new Map();
  const checked = new Set<string>();
  return candClauses.some((cand) => isCandConflict(cand, inc, dec, neutralKeys, cache, checked));
}
