import * as PrepGroundingDirIndex from '@repo/jobs/contract/prep-grounding-dir-index';

/** Lexical patterns and clause-rejoining helpers for prep directional metric grounding. */

export const metricClauseSplitGlobalRe =
  /[•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎….\u2012\u2015\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF]+|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?:={4,}|-{2,}>?|<-{2,}>?|<-+>|->|=>|>{2,}|<{2,}|≫{2,}|≪{2,}|&{2,})(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?!\++(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|<\/[a-z])(?:[<>+*/^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]|(?<!\d)%)[<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])=(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<!\s)\s+(?:=|\/{2,}|[#@^\\_]+|\++|\*+)\s+(?!\s|[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)|[>≫≪~≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬](?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|<(?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d))|>|\/?[a-z])|(?<!\?)\?+(?![?=])|(?<!!)!+(?![!=])|[;,\n–—]+|(?<!\|)\|+(?![|=])|(?:(?![°©®™¦\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}){1,64}|(?:(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≢≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{Sm}){1,64}|(?<!\s)\s+&(?!&|=)\s+|(?<!\s)(?:\s+\/(?!=)\s*|\/(?:\s+|(?=[([])))|(?<=[)\]])\/\s*|\b(?:and|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b/giu;
const boundBridgeSepRe = /^(?:so|as)$/iu;

/** Rejoins bound clauses split on `so` or `as` when a negated numeric bound crosses the separator. */
export function rejoinBoundSoParts(parts: ReadonlyArray<string>): string[] {
  if (parts.length < 3) {
    return [...parts];
  }
  const out: string[] = [];
  let curChunks: string[] = [parts[0] ?? ''];
  let tail = parts[0] ?? '';
  for (let p = 1; p + 1 < parts.length; p += 2) {
    const [sep, next] = [parts[p] ?? '', parts[p + 1] ?? ''];
    if (boundBridgeSepRe.test(sep.trim())) {
      const cand1 = `${tail}${sep}${next}`;
      const end1 = PrepGroundingDirIndex.boundSpanCrossingEnd(cand1, tail.length);
      if (end1 >= 0) {
        curChunks.push(sep, next);
        tail = cand1.slice(end1 + 1);
        continue;
      }
      const [sep2, next2] = [parts[p + 2] ?? '', parts[p + 3] ?? ''];
      const cand2 =
        p + 3 < parts.length && boundBridgeSepRe.test(sep2.trim()) ? `${cand1}${sep2}${next2}` : '';
      const end2 = cand2 ? PrepGroundingDirIndex.boundSpanCrossingEnd(cand2, tail.length) : -1;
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

export const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop(?!-in\b)|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/giu;
export const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth(?!-stage\b)|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|higher|slower|longer|larger)\b/giu;
export const dirCoordDelimRe =
  /^(?:,|&|\+|and|or|plus|as\s+well\s+as|along\s+with|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|alongside|besides|also|additionally|furthermore|moreover|simultaneously|concurrently|then)$/iu;
export const dirCoordBreakRe =
  /^\s*(?:i|we|you|they|he|she|it|there|not|no|never|without|to\s+[a-z]+)\b|\b(?:not|no|never|without|is|are|was|were|be|been|being|am|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must)\b/iu;
const advLeadExpr =
  '(?:(?:even|ever|still|also|just|only|really|yet|actually|merely|simply|(?!(?:early|family|daily|weekly|monthly|yearly|hourly|quarterly|only)\\b)[a-z]{3,}ly)\\s+){0,2}';
const unambiguousActionVerbRe = new RegExp(
  String.raw`^\s*${advLeadExpr}(?:(?!(?:[a-z]*(?:size|prize|aize|seize))\b)[a-z]{3,}ize|analy[sz]e|cataly[sz]e|(?!(?:[a-z]*(?:wise|noise|poise|praise|chaise|malaise|valise|sunrise|demise|premise|promise|surprise|exercise|enterprise|franchise|merchandise|expertise|paradise|treatise|tortoise|porpoise|turquoise|precise|concise|cruise|guise|size|prize))\b)[a-z]{3,}ise|(?!(?:spotify|shopify|netlify|passify)\b)[a-z]{2,}ify|track|observe|verify|inspect|evaluate|assess|validate|ensure|keep|maintain|preserve|sustain|protect|collect|manage|operate|explain|describe|mention|diagnose|troubleshoot|explore|examine|predict|recheck|retest|rerun|confirm|compare|correlate|calculate|calibrate|compute|tabulate|investigate|simulate|annotate|isolate|derive|reconcile|oversee|supervise)\b`,
  'iu',
);
const nounVerbActionRe = new RegExp(
  String.raw`^\s*${advLeadExpr}(?:monitor|test|record|display|report|trace|log|profile|graph|map|chart|plot|study|probe|model|sample|measure|benchmark|audit|review|watch|check|balance|show|surface|render|document|forecast|replay|triage|debug|aggregate|estimate|guard|hold|highlight|contrast|gauge|instrument|capture|cache|query|index|scan|ping|poll|stream|filter|sort|rank|score|tag|label|flag|mark|note|print|dump|export|import|fetch|store|save|archive|mirror|sync|diff|lint|parse|alert|project|group|list|schedule|trigger|route|proxy|relay|publish|emit|ingest|count)\b`,
  'iu',
);
const nounCompoundModRe =
  /^\s*(?:(?:even|also|still|just|only)\s+)?(?:cache\s+(?:miss(?:es)?(?:\s+(?:rates?|ratios?|counts?|penalt(?:y|ies)))?|hits?(?:\s+(?:rates?|ratios?|counts?))?|churn|pressure|evictions?|staleness|invalidations?|sizes?|latenc(?:y|ies)|overhead|costs?|usage|bloat|thrashing|contention|pollution|errors?|failures?|(?:lookup|warmup|warm-up|access|load|fill|rebuild|eviction|fetch)\s+(?:times?|latenc(?:y|ies)|costs?|overhead|rates?))|log\s+(?:volumes?|noise|spam|sizes?|overhead|ingestion|storage|costs?|growth|churn|latenc(?:y|ies)|bloat|retention|lines?|files?|entries|rates?|(?:processing|parsing|ingestion|indexing|query|search|write|flush|rotation|delivery|shipping)\s+(?:times?|latenc(?:y|ies)|costs?|overhead|lag|rates?|volumes?))|query\s+(?:latenc(?:y|ies)|times?|durations?|costs?|loads?|volumes?|overhead|plans?|failures?|errors?|timeouts?|counts?|rates?|queues?|contention|complexity|(?:response|execution|planning|run|processing|parse|compile|eval|evaluation|fetch|wait|queue|round-?trip|tail)\s+(?:times?|latenc(?:y|ies)|durations?|costs?|overhead|rates?))|model\s+(?:latenc(?:y|ies)|sizes?|drift|overhead|costs?|loads?|memory|footprint|errors?|failures?|bias|variance|(?:inference|training|load|loading|startup|eval|evaluation|serving|prediction|scoring|response|execution|run)\s+(?:times?|latenc(?:y|ies)|costs?|overhead|memory|errors?|rates?))|test\s+(?:failures?|errors?|flakiness|runtimes?|durations?|times?|overhead|noise|costs?|counts?|cases?|runs?|suites?|execution|debt|(?:execution|run|build|setup|teardown|startup|wait|feedback|cycle)\s+(?:times?|durations?|latenc(?:y|ies)|costs?|overhead|rates?)|failure\s+(?:rates?|counts?))|alert\s+(?:fatigue|noise|spam|storms?|volumes?|counts?|rates?|latenc(?:y|ies)|overhead|load|churn|(?:storm|noise|delivery|response)\s+(?:rates?|counts?|times?|latenc(?:y|ies)|volumes?))|trace\s+(?:overhead|volumes?|sizes?|latenc(?:y|ies)|noise|costs?|storage|bloat|(?:sampling|collection|ingestion|export|processing)\s+(?:overhead|costs?|times?|latenc(?:y|ies)|volumes?|rates?))|(?:index|render|route|proxy|stream|filter|sort|schedule|trigger)\s+(?:latenc(?:y|ies)|times?|sizes?|overhead|costs?|bloat|lag|jitter|drift|noise|churn|blocking|errors?|failures?|counts?|rates?|(?:build|rebuild|update|lookup|refresh|blocking|processing|execution|response|wait|queue|delivery|dispatch)\s+(?:times?|latenc(?:y|ies)|costs?|overhead|lag|rates?)))\b/iu;
const coordPastActionRe =
  /^\s*(?:(?!(?:early|family|daily|weekly|monthly|yearly|hourly|quarterly|only)\b)[a-z]{3,}ly\s+)?(?:built|shipped|wrote|created|designed|developed|implemented|deployed|launched|led|managed|owned|ran|delivered|migrated|refactored|configured|provisioned|automated|integrated|fixed|resolved|helped|mentored|trained|supported|collaborated|partnered|worked|served)\b/iu;
const coordPastNeutralVerbRe = new RegExp(
  String.raw`^\s*${advLeadExpr}(?:[a-z]{3,}ized|[a-z]{3,}ised|[a-z]{2,}ified|analy[sz]ed|cataly[sz]ed|measured|monitored|tracked|tested|benchmarked|observed|verified|inspected|evaluated|assessed|validated|audited|reviewed|watched|checked|investigated|examined|compared|calculated|computed|debugged|triaged|probed|studied|instrumented|documented|replayed|reported|recorded|displayed|counted|profiled|sampled|charted|graphed|plotted|mapped|traced|logged|captured|highlighted|contrasted|gauged|forecast(?:ed)?|published|emitted|ingested|explained|described|mentioned|diagnosed|troubleshot|explored|predicted|rechecked|retested|reran|confirmed|correlated|calibrated|tabulated|simulated|annotated|isolated|derived|reconciled|oversaw|supervised|collected|operated|maintained|preserved|sustained|protected|ensured|kept|showed|surfaced|alerted|noted|modeled|modelled|balanced|rendered|aggregated|estimated|guarded|held|cached|queried|indexed|scanned|pinged|polled|streamed|filtered|sorted|ranked|scored|tagged|labeled|labelled|flagged|marked|printed|dumped|exported|imported|fetched|stored|saved|archived|mirrored|synced|diffed|linted|parsed|projected|grouped|listed|scheduled|triggered|routed|proxied|relayed)\b`,
  'iu',
);
export const leadOrNorRe =
  /^\s*(?:or|nor)\s+(?:(?:even|ever|still|also|just|only|really|yet|actually|merely|simply)\s+){0,2}/iu;
const neutralAuxNegLeadRe =
  /^\s*(?:(?:(?:do|does|did|will|would|can|could|may|might|shall|should|must|have|has|had|am|is|are|was|were)\s+)?(?:(?:not|never|no\s+longer)\s+)|(?:don|doesn|didn|won|can|shouldn|wouldn|couldn|mustn|haven|hasn|hadn|isn|aren|wasn|weren)['’]t\s+|cannot\s+)(?:(?:also|still|only|just|ever|even|really|regularly|continuously|[a-z]{3,}ly)\s+){0,2}/iu;
const neutralPosLeadRe =
  /^\s*(?:(?:will|would|can|could|may|might|shall|should|must|have|has|had|do|does|did|am|is|are|was|were)\s+)?(?:(?:also|still|only|just|always|often|regularly|continuously|[a-z]{3,}ly)\s+){0,2}/iu;
const lowerLeadRe = /^\s*[a-z]/u;
export const nonActionLeadRe =
  /^\s*(?:the|a|an|this|that|these|those|my|our|your|his|her|its|their|average|avg|mean|median|min|minimum|max|maximum|peak|tail|p\d+|total|overall|net|gross|raw|baseline|current|prior|previous|initial|final|typical|normal|daily|weekly|monthly|annual|quarterly)\b/iu;
const subjPronLeadRe = /^\s*(?:i|we|you|they|he|she)\s+/iu;
export const negStripRe =
  /\b(?:not|never|cannot|no|nor|neither|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)\b/giu;
const negCueFastRe = /\b(?:not|never|cannot|no|nor|neither)\b|['’]t\b/iu;
const cueNegPrefixRe =
  /(?:\b(?:not|never|cannot|nor|neither|no(?:\s+longer)?)|['’]t)(?!\s+(?:only|just|merely|simply|solely)\b)\s+(?:(?:[a-z]{3,}ly|even|ever|still|yet|further|farther|much|very|any|more|to|be|been|being|have|get|getting|got)\s+){0,3}$/iu;
const cueNegOrBridgeRe =
  /^\s*(?:(?:(?!(?:but|however|yet|though|although|while|whereas|because|since|so|if|unless|that|which|who|when|where|i|we|you|they|he|she|it|there|is|are|was|were|has|have|had|do|does|did|will|would|can|could|may|might|must|shall)\b)[a-z0-9'’$€£¥%.\u2010\u2011-]+\s+){0,5})?(?:or|nor)\s+(?:(?:[a-z]{3,}ly|even|ever|still|yet|further|farther|much|very|any|more|to|be|been|being|have|get|getting|got)\s+){0,3}$/iu;
const leadNegOrBridgeRe =
  /^\s*(?:or|nor)\s+(?:(?:[a-z]{3,}ly|even|ever|still|yet|further|farther|much|very|any|more|to|be|been|being|have|get|getting|got)\s+){0,3}$/iu;
export const isCoordActionLead = (seg: string): boolean =>
  !nonActionLeadRe.test(seg) &&
  !nounCompoundModRe.test(seg) &&
  (unambiguousActionVerbRe.test(seg) ||
    nounVerbActionRe.test(seg) ||
    coordPastActionRe.test(seg) ||
    coordPastNeutralVerbRe.test(seg));

export function classifyNeutralSeg(
  body: string,
  coordNeutral: boolean,
): { readonly normSeg: string; readonly isNegNeutral: boolean } | undefined {
  const hasSubjPron = subjPronLeadRe.test(body);
  const afterSubj = hasSubjPron ? body.replace(subjPronLeadRe, '') : body;
  const negLead = neutralAuxNegLeadRe.exec(afterSubj);
  const isNegNeutral = negLead !== null;
  const normSeg = isNegNeutral
    ? afterSubj.slice(negLead[0].length)
    : afterSubj.replace(neutralPosLeadRe, '');
  if (nonActionLeadRe.test(normSeg)) {
    return undefined;
  }
  const ok =
    hasSubjPron ||
    isNegNeutral ||
    unambiguousActionVerbRe.test(normSeg) ||
    coordPastActionRe.test(normSeg) ||
    ((coordNeutral || lowerLeadRe.test(normSeg)) && nounVerbActionRe.test(normSeg));
  return ok ? { normSeg, isNegNeutral } : undefined;
}

function addNeutralTargets(
  map: Map<string, Set<string>> | undefined,
  firstTok: string | undefined,
  targets: ReadonlySet<string>,
): void {
  if (!map || !firstTok || targets.size === 0) {
    return;
  }
  let set = map.get(firstTok);
  if (!set) {
    set = new Set<string>();
    map.set(firstTok, set);
  }
  for (const t of targets) {
    set.add(t);
  }
}

export function addTokens(set: Set<string>, tokens: Iterable<string>): void {
  for (const t of tokens) {
    set.add(t);
  }
}

export function recordNeutral(
  keys: Set<string>,
  map: Map<string, Set<string>>,
  other: Set<string>,
  key: string,
  firstTok: string | undefined,
  targets: ReadonlySet<string>,
): void {
  keys.add(key);
  addNeutralTargets(map, firstTok, targets);
  addTokens(other, targets);
}

export type NeutralLookup = {
  keys: ReadonlySet<string>;
  verbTargets: ReadonlyMap<string, ReadonlySet<string>>;
  otherSourceTokens: ReadonlySet<string>;
};
export const neutralLookupOf = (n: NeutralState, neg: boolean): NeutralLookup => ({
  keys: neg ? n.negNeutralKeys : n.neutralKeys,
  verbTargets: neg ? n.negNeutralTargets : n.neutralTargets,
  otherSourceTokens: n.otherSourceTokens,
});
export function isZeroProjConflict(
  cand: DirClause,
  sameHasAny: boolean,
  lookup: NeutralLookup,
): boolean {
  if (!cand.inherited) {
    return cand.targets.size > 0 || !sameHasAny;
  }
  if (cand.targets.size === 0) {
    return false;
  }
  if (!cand.isAction) {
    return true;
  }
  const supported = cand.firstTok ? lookup.verbTargets.get(cand.firstTok) : undefined;
  if (supported && [...cand.targets].every((t) => supported.has(t))) {
    return false;
  }
  return [...cand.targets].some((t) => lookup.otherSourceTokens.has(t));
}

export type DirClause = {
  dir: 'increase' | 'decrease';
  targets: ReadonlySet<string>;
  neg?: boolean;
  inherited?: boolean;
  firstTok?: string | undefined;
  isNonAction?: boolean;
  isAction?: boolean;
};
export type NeutralState = {
  neutralKeys: Set<string>;
  negNeutralKeys: Set<string>;
  neutralTargets: Map<string, Set<string>>;
  negNeutralTargets: Map<string, Set<string>>;
  otherSourceTokens: Set<string>;
};
export const makeNeutralState = (): NeutralState => ({
  neutralKeys: new Set<string>(),
  negNeutralKeys: new Set<string>(),
  neutralTargets: new Map<string, Set<string>>(),
  negNeutralTargets: new Map<string, Set<string>>(),
  otherSourceTokens: new Set<string>(),
});

export type DirCue = { dir: 'increase' | 'decrease'; start: number; end: number; neg?: boolean };
export const orNorSplitRe =
  /\b(?:or|nor)\b(?:\s+(?:even|ever|still|also|just|only|really|yet|actually|merely|simply)\b){0,2}/giu;

const enDashUpperClauseRe =
  /(?<!\b(?:non|pro|anti|ex|mid|pre|post|sub|co|re|un|self|cross|multi|trans|pan|neo|pseudo|semi|quasi|proto))(?<=\p{Ll})\u2013(?=\p{Lu})/gu;
const enDashStarterClauseRe =
  /(?<!\b(?:do|must|to))(?<=\p{L})\u2013(?=(?:i|we|you|they|he|she|it|there|my|our|your|their|his|her|now|then|today|currently|recently|lately|actually|instead|however|but|yet|still|though|although|while|whilst|whereas|because|since|so|if|unless|when|whenever|where|wherever|not|no|never|neither|nor|without|don['’]t|do\s+not|did|didn['’]t|haven['’]t|has|hasn['’]t|had|hadn['’]t|will|won['’]t|would|wouldn['’]t|can|can['’]t|cannot|could|couldn['’]t|should|shouldn['’]t|must|prefer\w*|want\w*|lov(?:e[sd]?|ing)|enjoy\w*|seek\w*|avoid\w*|skip\w*|hat(?:e[sd]?|ing)|dislik(?:e[sd]?|ing)|refus(?:e[sd]?|ing)|reject\w*)\b)/giu;
const enDashEntityClauseRe =
  /(?<=\b(?:companies|startups|firms|orgs|organizations|employers|agencies))\u2013(?=\p{L})/giu;
const enDashRepeatClauseRe = /\b(\p{L}{2,}(?:\s+\p{L}{2,})?)\u2013(?=\1\b)/giu;

/** Splits clause-boundary en dashes while keeping compound-word en dashes intact. */
export function normalizeClauseEnDashes(text: string): string {
  if (!text.includes('\u2013')) {
    return text;
  }
  return text
    .replaceAll(enDashUpperClauseRe, ' \u2014 ')
    .replaceAll(enDashStarterClauseRe, ' \u2014 ')
    .replaceAll(enDashEntityClauseRe, ' \u2014 ')
    .replaceAll(enDashRepeatClauseRe, '$1 \u2014 ');
}
export const orNorTestRe = /\b(?:or|nor)\b/iu;
const cueHits = (seg: string, re: RegExp, dir: 'increase' | 'decrease'): DirCue[] =>
  [...seg.matchAll(re)].map((m) => ({ dir, start: m.index, end: m.index + m[0].length }));
export const cuesInSegment = (seg: string): ReadonlyArray<DirCue> =>
  [...cueHits(seg, increaseDirRe, 'increase'), ...cueHits(seg, decreaseDirRe, 'decrease')].toSorted(
    (a, b) => a.start - b.start,
  );
const isCueNeg = (
  seg: string,
  start: number,
  hasNeg: boolean,
  prevNeg: boolean,
  lastNegEnd: number,
  isFirst: boolean,
): boolean => {
  if (isFirst && prevNeg && start <= 80 && leadNegOrBridgeRe.test(seg.slice(0, start))) {
    return true;
  }
  if (hasNeg && cueNegPrefixRe.test(seg.slice(Math.max(0, start - 48), start))) {
    return true;
  }
  return (
    (hasNeg || prevNeg) &&
    lastNegEnd >= 0 &&
    start - lastNegEnd <= 80 &&
    cueNegOrBridgeRe.test(seg.slice(lastNegEnd, start))
  );
};
export function classifyCues(
  seg: string,
  raw: ReadonlyArray<DirCue>,
  spans: ReadonlyArray<readonly [number, number]>,
  prevNeg = false,
): ReadonlyArray<DirCue> {
  const hasNeg = negCueFastRe.test(seg);
  if (spans.length === 0 && !hasNeg && !prevNeg) {
    return raw;
  }
  const out: DirCue[] = [];
  let lastNegEnd = -1;
  let spIdx = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw[i];
    if (!c) {
      continue;
    }
    while (spIdx < spans.length && (spans[spIdx]?.[1] ?? 0) <= c.start) {
      spIdx += 1;
    }
    const sp = spans[spIdx];
    if (sp && c.start >= sp[0] && c.start < sp[1]) {
      lastNegEnd = -1;
      continue;
    }
    const neg = isCueNeg(seg, c.start, hasNeg, prevNeg, lastNegEnd, i === 0);
    out.push(neg ? { ...c, neg: true } : c);
    lastNegEnd = neg ? c.end : -1;
  }
  return out;
}
