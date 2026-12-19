/**
 * Linear-time posting-list index and overlap helpers for directional metric
 * conflict checking in interview prep validation.
 */

export type Dir = 'increase' | 'decrease';
export type DirIndex = {
  hasAny: boolean;
  readonly unique: Array<ReadonlySet<string>>;
  readonly keys: Set<string>;
  readonly byToken: Map<string, Array<number>>;
  readonly overlapCache: Map<string, number>;
  readonly freqCache: Map<string, number>;
};
export type UnmatchedMap = Map<Dir, Map<string, Array<ReadonlySet<string>>>>;
const rareThreshold = 64;
export const keyOf = (s: ReadonlySet<string>): string => [...s].toSorted().join('\0');
export const projOf = (s: ReadonlySet<string>, inc: DirIndex, dec: DirIndex): Array<string> =>
  [...s].filter((t) => inc.byToken.has(t) || dec.byToken.has(t)).toSorted();

const pushList = <K, V>(map: Map<K, Array<V>>, key: K, val: V): void => {
  const list = map.get(key);
  if (list) {
    list.push(val);
  } else {
    map.set(key, [val]);
  }
};

const rarestToken = (tokens: ReadonlySet<string>, lenOf: (tok: string) => number): string => {
  let bestTok = '';
  let bestLen = Number.POSITIVE_INFINITY;
  for (const tok of tokens) {
    const len = lenOf(tok);
    if (len < bestLen) {
      bestLen = len;
      bestTok = tok;
    }
  }
  return bestLen === 0 ? '' : bestTok;
};

export const makeIndex = (): DirIndex => ({
  hasAny: false,
  unique: [],
  keys: new Set(),
  byToken: new Map(),
  overlapCache: new Map(),
  freqCache: new Map(),
});

export function addClauseToIndex(idx: DirIndex, targets: ReadonlySet<string>): void {
  idx.hasAny = true;
  const key = keyOf(targets);
  if (targets.size === 0 || idx.keys.has(key)) {
    return;
  }
  const id = idx.unique.length;
  idx.keys.add(key);
  idx.unique.push(targets);
  for (const tok of targets) {
    pushList(idx.byToken, tok, id);
  }
}

function isSetSubsetOf(sub: ReadonlySet<string>, sup: ReadonlySet<string>): boolean {
  if (sub.size > sup.size) {
    return false;
  }
  for (const tok of sub) {
    if (!sup.has(tok)) {
      return false;
    }
  }
  return true;
}

function isCoveredByIndex(targets: ReadonlySet<string>, other: DirIndex): boolean {
  if (other.keys.has(keyOf(targets))) {
    return true;
  }
  const tok = rarestToken(targets, (t) => other.byToken.get(t)?.length ?? 0);
  return (
    tok !== '' &&
    (other.byToken.get(tok) ?? []).some((id) => {
      const sup = other.unique[id];
      return sup !== undefined && isSetSubsetOf(targets, sup);
    })
  );
}

function buildUnmatchedByRarest(
  own: DirIndex,
  other: DirIndex,
): Map<string, Array<ReadonlySet<string>>> {
  const out = new Map<string, Array<ReadonlySet<string>>>();
  for (const targets of own.unique) {
    if (isCoveredByIndex(targets, other)) {
      continue;
    }
    const tok = rarestToken(
      targets,
      (t) => (own.byToken.get(t)?.length ?? 0) + (other.byToken.get(t)?.length ?? 0),
    );
    if (tok !== '') {
      pushList(out, tok, targets);
    }
  }
  return out;
}

function countTailHits(set: ReadonlySet<string>, ord: ReadonlyArray<string>, from: number) {
  let hits = 0;
  for (let k = from; k < ord.length; k += 1) {
    if (set.has(ord[k] ?? '')) {
      hits += 1;
    }
  }
  return hits;
}

function bestFreqOverlap(freq: ReadonlyArray<string>, idx: DirIndex): number {
  if (freq.length <= 1) {
    return freq.length;
  }
  const freqKey = freq.join('\0');
  const cached = idx.freqCache.get(freqKey);
  if (cached !== undefined) {
    return cached;
  }
  const ordered = freq.toSorted(
    (a, b) => (idx.byToken.get(a)?.length ?? 0) - (idx.byToken.get(b)?.length ?? 0),
  );
  let best = 1;
  for (let j = 0; j < ordered.length && ordered.length - j > best; j += 1) {
    const tok = ordered[j];
    for (const id of tok === undefined ? [] : (idx.byToken.get(tok) ?? [])) {
      const set = idx.unique[id];
      const hits = set ? 1 + countTailHits(set, ordered, j + 1) : 0;
      if (hits > best) {
        best = hits;
        if (best >= ordered.length - j) {
          break;
        }
      }
    }
  }
  idx.freqCache.set(freqKey, best);
  return best;
}

export function bestOverlapOf(proj: ReadonlyArray<string>, idx: DirIndex): number {
  if (!idx.hasAny) {
    return 0;
  }
  const present = proj.filter((tok) => idx.byToken.has(tok));
  if (present.length === 0) {
    return 0;
  }
  const key = present.join('\0');
  const cached = idx.overlapCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  if (idx.keys.has(key)) {
    idx.overlapCache.set(key, present.length);
    return present.length;
  }
  const rare: Array<string> = [];
  const freq: Array<string> = [];
  for (const tok of present) {
    ((idx.byToken.get(tok)?.length ?? 0) <= rareThreshold ? rare : freq).push(tok);
  }
  let best = 0;
  if (rare.length > 0) {
    const counts = new Map<number, number>();
    for (const tok of rare) {
      for (const id of idx.byToken.get(tok) ?? []) {
        const next = (counts.get(id) ?? 0) + 1;
        const total =
          next +
          (next === 1 && freq.length > 0 ? freq.filter((f) => idx.unique[id]?.has(f)).length : 0);
        counts.set(id, total);
        best = Math.max(best, total);
      }
    }
  }
  if (best < freq.length) {
    best = Math.max(best, bestFreqOverlap(freq, idx));
  }
  idx.overlapCache.set(key, best);
  return best;
}

export function isSmuggledFrom(
  proj: ReadonlyArray<string>,
  same: DirIndex,
  opp: DirIndex,
  oppDir: Dir,
  cache: UnmatchedMap,
): boolean {
  let oppUnmatched = cache.get(oppDir);
  if (!oppUnmatched) {
    oppUnmatched = buildUnmatchedByRarest(opp, same);
    cache.set(oppDir, oppUnmatched);
  }
  const projSet = new Set(proj);
  return proj.some((t) =>
    (oppUnmatched.get(t) ?? []).some((u) => u.size <= proj.length && isSetSubsetOf(u, projSet)),
  );
}

const dirApproxExpr =
  '(?:approx(?:imately)?\\.?|about|around|roughly|nearly|almost|circa|(?:an\\s+)?estimated(?:\\s+(?:at|to\\s+be))?)';
const boundAdvCore =
  'strictly|well|far|safely|reliably|consistently|comfortably|permanently|continuously|tightly|firmly|steadily|directly|exactly|precisely|slightly|somewhat|minimally|comparatively|relatively|incrementally|excessively|unduly|dangerously|critically|extremely|exceedingly|exceptionally|remarkably|decidedly|distinctly|measurably|significantly|substantially|considerably|marginally|barely|narrowly|closely|much|very|quite|pretty|fairly|rather|really|truly|greatly|vastly|heavily|deeply|strongly|seriously|severely|materially|noticeably|markedly|meaningfully|dramatically|drastically|sharply|steeply|wildly|hugely|massively|notably|appreciably|modestly|moderately|mildly|lightly|faintly|hardly|scarcely|fractionally|nominally|virtually|practically|further|farther';
const thresholdAdvExtra =
  'rapidly|quickly|swiftly|fast|abruptly|suddenly|gradually|slowly|easily|readily|cleanly|neatly|briefly|momentarily|temporarily|frequently|often|regularly|repeatedly|constantly|continually|persistently|habitually|chronically|rarely|seldom|infrequently|occasionally|sporadically|intermittently|periodically|gently|softly|widely|broadly|fully|wholly|completely|entirely|totally|utterly|thoroughly|loosely';
const boundAdvTail =
  'just|right|only|merely|simply|purely|solely|always|routinely|typically|normally|generally|usually|still|currently|presently|effectively|essentially|ideally|way|any|ever|even|too|so';
const boundAdvWordExpr = `(?:${boundAdvCore}|${boundAdvTail})`;
const cmpBoundAdvExpr = `(?:${boundAdvCore}|${thresholdAdvExtra}|${boundAdvTail})`;
const optCopulaAdv = `(?:${boundAdvWordExpr}\\s+){0,2}`;
const cmpDegreePhraseExpr =
  'an?\\s+(?:(?:very|quite|really|fairly|rather|pretty|so|too|super|extra|extremely|slightly|somewhat|relatively|vanishingly)\\s+)?(?:(?:tiny|small|slight|wee|teeny|modest|good|fair|great|whole|huge|massive|large|big|wide|narrow|thin|slim|significant|substantial|considerable|meaningful|noticeable|sizable|sizeable|incremental|appreciable)\\s+)?(?:little(?:\\s+bit)?|bit|tad|touch|hair|shade|fraction|amount|margin|degree|step|notch|deal|lot|ton|ways?)';
const thresholdVerbExpr =
  '(?:exceed(?:s|ed|ing)?|cross(?:es|ed|ing)?|breach(?:es|ed|ing)?|surpass(?:es|ed|ing)?|pass(?:es|ed|ing)?|top(?:s|ped|ping)?|reach(?:es|ed|ing)?|hit(?:s|ting)?|break(?:s|ing)?|broke|broken|beat(?:s|ing)?|clear(?:s|ed|ing)?|violat(?:e|es|ed|ing)|outstrip(?:s|ped|ping)?|outgrow(?:s|n|ing)?|outgrew)';
const dirNegExceedExpr = String.raw`(?:(?:(?:does|did|do|has|have|had|is|are|was|were|must|should|shall|will|would|can|could|may|might)\s+)?(?:not(?:\s+ever)?(?:\s+to)?|never(?:\s+to)?)|(?:cannot|(?:isn|aren|wasn|weren|doesn|didn|don|won|can|shouldn|wouldn|couldn|mustn|hasn|haven|hadn)['’]t)(?:\s+ever)?)\s+(?:${cmpBoundAdvExpr}\s+)?${thresholdVerbExpr}`;
const boundValNounExpr =
  '(?:(?:a|an|any|the)\\s+)?(?:(?:upper|lower|max(?:imum)?|min(?:imum)?|target|peak|average|mean|median|baseline|total|net|gross|raw|exact|nominal|effective|observed|measured|reported|expected|estimated|projected|allowable|allowed|acceptable|permissible|safe|hard|soft|critical|warning|alert|sla|slo|p\\d{2})\\s+){0,2}(?:values?|levels?|points?|numbers?|figures?|rates?|thresholds?|limits?|amounts?|readings?|metrics?|marks?|caps?|ceilings?|floors?|bounds?|boundar(?:y|ies)|max(?:imum)?s?|min(?:imum)?s?|highs?|lows?|targets?|averages?|means?|medians?|peaks?|baselines?|budgets?|quotas?|ranges?|anything|something|anywhere|somewhere)';
const singleCmpStickyRe = new RegExp(
  String.raw`(?:<=|>=|!==|===|!=|==|<>|[<>≤≥≦≧≠≢=~≈∼≃≅≡≲≳±∓]|(?:up|down)\s+(?:to|past|above|over|below|under|beyond)\b|(?:at|no)\s+(?:most|least)\b|(?:at|to|equal\s+to)\s+or(?=\s+[a-z<>≤≥≦≧≠≢=~≈∼≃≅≡≲≳±∓])|(?:(?:no|not|never|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\s+)?(?:more|less|fewer|greater|higher|lower|further|farther)\s+than(?:\s+or\s+equal(?:\s+to)?)?\b|(?:(?:so|as)\s+)?(?:much|far|high|low|close|near)\s+as\b|${cmpBoundAdvExpr}\b|${dirNegExceedExpr}\b|${thresholdVerbExpr}\b|in\s+excess\s+of\b|beyond\b|past\b|${boundValNounExpr}(?:\s+of|\s+(?:that|which)(?:\s+(?:is|are|was|were|has|have|had|does|did|do|will|would|shall|should|can|could|may|might|must)(?:\s+(?:be|have(?:\s+been)?|been))?)?)?\b|(?:north|south|ahead)\s+of\b|short\s+of\b|close\s+to\b|(?:under|below|over|above)(?:\s+or\s+equal(?:\s+to)?)?\b|within\b|${dirApproxExpr}(?:\s+equal\s+to)?\b|equal\s+to\b|equal(?:s|l?ed|l?ing)?\b|approach(?:es|ed|ing)?\b|near(?:s|ed|ing)?\b|plus(?:\s+or\s+|\s*[-/–—]\s*)minus\b|(?:to|at)\b|${cmpDegreePhraseExpr}\b)\s*`,
  'iyu',
);
const signedNumStickyRe =
  /(?:(?:negative|minus)\s+(?:[$€£¥]\s*)?|[-+−]\s*(?:[$€£¥]\s*)?|[$€£¥]\s*(?:[-+−]\s*)?)?\d/iuy;
const passiveBoundExpr =
  '(?:kept|held|maintained|capped(?:\\s+at)?|limited(?:\\s+to)?|bounded(?:\\s+by)?|restricted(?:\\s+to)?|set(?:\\s+(?:to|at))?|fixed(?:\\s+at)?|pinned(?:\\s+(?:to|at))?|targeted(?:\\s+at)?|measured(?:\\s+at)?|recorded(?:\\s+at)?|reported(?:\\s+at)?|observed(?:\\s+at)?|allowed|permitted|let|pushed|driven|raised|lifted|lowered|dropped|reduced|cut|brought|moved|shifted|forced|squeezed|constrained(?:\\s+(?:to|by))?|clamped(?:\\s+(?:to|at))?|throttled(?:\\s+(?:to|at))?|locked(?:\\s+(?:to|at))?|tuned(?:\\s+(?:to|at))?|configured(?:\\s+(?:to|at))?|budgeted(?:\\s+(?:to|at))?|allocated(?:\\s+(?:to|at))?|expected|estimated(?:\\s+at)?|projected(?:\\s+at)?|forecast(?:ed)?(?:\\s+at)?|seen(?:\\s+at)?|found(?:\\s+(?:at|to\\s+be))?|gauged(?:\\s+at)?|benchmarked(?:\\s+at)?|timed(?:\\s+at)?|sized(?:\\s+at)?|priced(?:\\s+at)?|rated(?:\\s+at)?|scored(?:\\s+at)?|graded(?:\\s+at)?|ranked(?:\\s+at)?)';
const boundMotionBase =
  '(?:(?:end|wind|finish|level|bottom|max|min|cap|ramp|scale|trend|come|go)\\s+(?:up|down|out|off|in)|increase|decrease|decline|reduce|lower|raise|expand|contract|escalate|degrade|worsen|improve|elevate|inflate|deflate|balloon|skyrocket|explode|crater|tank|fluctuate|vary|oscillate|deviate|diverge|stray|wander|trend|stay|remain|go|head|veer|slide|float|bounce|swing|rise|climb|drop|fall|dip|drift|creep|spike|jump|surge|slip|sink|grow|shrink|move|shift|tick|edge|inch|push|shoot|soar|plunge|plummet|tumble|sit|stand|land|settle|hover|hold|keep|get|become|turn|run|average|peak)';
const boundMotionProg =
  '(?:(?:ending|winding|finishing|levell?ing|bottoming|maxing|minning|capping|ramping|scaling|trending|coming|going)\\s+(?:up|down|out|off|in)|increasing|decreasing|declining|reducing|lowering|raising|expanding|contracting|escalating|degrading|worsening|improving|elevating|inflating|deflating|ballooning|skyrocketing|exploding|cratering|tanking|fluctuating|varying|oscillating|deviating|diverging|straying|wandering|trending|staying|remaining|going|heading|veering|sliding|floating|bouncing|swinging|rising|climbing|dropping|falling|dipping|drifting|creeping|spiking|jumping|surging|slipping|sinking|growing|shrinking|moving|shifting|ticking|edging|inching|pushing|shooting|soaring|plunging|plummeting|tumbling|sitting|standing|landing|settling|hovering|holding|keeping|getting|becoming|turning|running|averaging|peaking)';
const boundMotionFinite =
  '(?:(?:ends?|ended|winds?|wound|finish(?:es|ed)?|level(?:s|l?ed)?|bottom(?:s|ed)?|max(?:es|ed)?|min(?:s|ned)?|cap(?:s|ped)?|ramp(?:s|ed)?|scal(?:es?|ed)|trend(?:s|ed)?|comes?|came|go(?:es)?|went)\\s+(?:up|down|out|off|in)|increas(?:es?|ed)|decreas(?:es?|ed)|declin(?:es?|ed)|reduc(?:es?|ed)|lower(?:s|ed)?|rais(?:es?|ed)|expand(?:s|ed)?|contract(?:s|ed)?|escalat(?:es?|ed)|degrad(?:es?|ed)|worsen(?:s|ed)?|improv(?:es?|ed)|elevat(?:es?|ed)|inflat(?:es?|ed)|deflat(?:es?|ed)|balloon(?:s|ed)?|skyrocket(?:s|ed)?|explod(?:es?|ed)|crater(?:s|ed)?|tank(?:s|ed)?|fluctuat(?:es?|ed)|var(?:y|ies|ied)|oscillat(?:es?|ed)|deviat(?:es?|ed)|diverg(?:es?|ed)|stray(?:s|ed)?|wander(?:s|ed)?|trend(?:s|ed)?|stays?|stayed|remains?|remained|go(?:es)?|went|head(?:s|ed)?|veer(?:s|ed)?|slid(?:es?)?|float(?:s|ed)?|bounc(?:es?|ed)|swing(?:s)?|swung|rises?|risen|rose|climb(?:s|ed)?|drop(?:s|ped)?|fall(?:s|en)?|fell|dips?|dipped|drift(?:s|ed)?|creeps?|crept|spik(?:es?|ed)|jump(?:s|ed)?|surg(?:es?|ed)|slips?|slipped|sinks?|sank|sunk|grow(?:s|n)?|grew|shrinks?|shrank|shrunk|mov(?:es?|ed)|shift(?:s|ed)?|tick(?:s|ed)?|edg(?:es?|ed)|inch(?:es|ed)?|push(?:es|ed)?|shoots?|shot|soar(?:s|ed)?|plung(?:es?|ed)|plummet(?:s|ed)?|tumbl(?:es?|ed)|sits?|sat|stands?|stood|land(?:s|ed)?|settl(?:es?|ed)|hover(?:s|ed)?|holds?|held|keeps?|kept|gets?|got|gotten|become(?:s)?|became|turn(?:s|ed)?|runs?|ran|averag(?:es?|ed)|peak(?:s|ed)?)';
const boundMotionPart =
  '(?:(?:ended|wound|finished|levell?ed|bottomed|maxed|minned|capped|ramped|scaled|trended|come|gone)\\s+(?:up|down|out|off|in)|increased|decreased|declined|reduced|lowered|raised|expanded|contracted|escalated|degraded|worsened|improved|elevated|inflated|deflated|ballooned|skyrocketed|exploded|cratered|tanked|fluctuated|varied|oscillated|deviated|diverged|strayed|wandered|trended|stayed|remained|gone|headed|veered|slid|floated|bounced|swung|risen|climbed|dropped|fallen|dipped|drifted|crept|spiked|jumped|surged|slipped|sunk|grown|shrunk|moved|shifted|ticked|edged|inched|pushed|shot|soared|plunged|plummeted|tumbled|sat|stood|landed|settled|hovered|held|kept|gotten|got|become|turned|run|averaged|peaked)';
const optNegAdv = '(?:(?:not(?:\\s+ever)?|never|ever)\\s+)?';
const pureModalExpr =
  "(?:(?:must|should|shall|will|would|can|could|may|might)(?:\\s+(?:not(?:\\s+ever)?|never))?|cannot(?:\\s+ever)?|(?:mustn|shouldn|wouldn|couldn|won|can)['’]t(?:\\s+ever)?)";
const doAuxLead =
  "(?:(?:(?:does|did|do)(?:\\s+(?:not(?:\\s+ever)?|never))?|(?:doesn|didn|don)['’]t(?:\\s+ever)?)\\s+)?";
const beAuxLead =
  "(?:(?:is|are|was|were)(?:\\s+(?:not(?:\\s+ever)?|never))?|(?:isn|aren|wasn|weren)['’]t(?:\\s+ever)?)";
const haveBeenExprBase = String.raw`(?:(?:has|have|had)(?:\s+(?:not(?:\s+ever)?|never))?|(?:hasn|haven|hadn)['’]t(?:\s+ever)?)\s+${optCopulaAdv}been`;
const semiParticipleExpr =
  '(?:expected|required|supposed|meant|designed|configured|intended|scheduled|set|guaranteed|bound|going|projected|slated|likely|unlikely|able|unable|allowed|permitted|forced|obligated)';
const semiBeLead = `(?:${beAuxLead}|${haveBeenExprBase})`;
const semiModalExpr = `(?:${doAuxLead}(?:has|have|had|needs?|needed|ought|oughtn['’]t(?:\\s+ever)?|aims?|aimed|tends?|tended|continues?|continued)\\s+${optNegAdv}${optCopulaAdv}to|${semiBeLead}\\s+${optCopulaAdv}${semiParticipleExpr}\\s+${optNegAdv}${optCopulaAdv}to)`;
const modalLeadExpr = `(?:${pureModalExpr}(?:\\s+${optCopulaAdv}(?:(?:be|have\\s+${optCopulaAdv}been)\\s+${optCopulaAdv}${semiParticipleExpr}|(?:have\\s+${optCopulaAdv})?(?:had|needed|continued|aimed|tended)|have|need|continue)\\s+${optNegAdv}${optCopulaAdv}to)?|${semiModalExpr})`;
const copulaStateCore = `(?:be(?:\\s+${optCopulaAdv}(?:being\\s+${optCopulaAdv})?(?:${passiveBoundExpr}|${boundMotionProg}))?|have\\s+${optCopulaAdv}(?:been(?:\\s+${optCopulaAdv}(?:${boundMotionProg}|${passiveBoundExpr}))?|${boundMotionPart})|${boundMotionBase})`;
const copulaChainBridge = `(?:(?:be\\s+${optCopulaAdv}${semiParticipleExpr}|have|need|continue|aim|tend)\\s+${optNegAdv}${optCopulaAdv}to\\s+${optNegAdv}${optCopulaAdv})`;
const copulaStateExpr = `(?:${copulaChainBridge}?${copulaStateCore})`;
const beFiniteExpr = `${beAuxLead}(?:\\s+${optCopulaAdv}(?:${boundMotionProg}|(?:being\\s+${optCopulaAdv})?${passiveBoundExpr}))?`;
const haveBeenExpr = `${haveBeenExprBase}(?:\\s+${optCopulaAdv}(?:${boundMotionProg}|${passiveBoundExpr}))?`;
const stateFiniteExpr = `(?:${doAuxLead}${optNegAdv}${optCopulaAdv}${boundMotionFinite})`;
const bareInfStateExpr = `(?:(?:not(?:\\s+ever)?|never)\\s+)?to\\s+${optNegAdv}${optCopulaAdv}${copulaStateExpr}`;
const labelCopulaExpr = `(?:${modalLeadExpr}(?:\\s+${optNegAdv}${optCopulaAdv}${copulaStateExpr})?|${bareInfStateExpr}|${copulaStateExpr}|${beFiniteExpr}|${haveBeenExpr}|${stateFiniteExpr})`;
const labelCopulaStickyRe = new RegExp(String.raw`${labelCopulaExpr}\s+`, 'iyu');
const labelCopulaGlobalRe = new RegExp(String.raw`(?:^|\s)${labelCopulaExpr}\s+`, 'giu');
const negTokenRe = /\b(?:not|never|cannot)\b|['’]t\b/iu;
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

function isMetricLabelVal(val: string): boolean {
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

const postBoundClauseVerbRe =
  /^(?:(?:negative|minus)\s+(?:[$€£¥]\s*)?|[-+−]\s*(?:[$€£¥]\s*)?|[$€£¥]\s*(?:[-+−]\s*)?)?\d+(?:[.,]\d+)?%?(?:(?:\s+(?!(?:ms|µs|us|ns|s|sec|secs|seconds?|min|mins|minutes?|hr|hrs|hours?|kb|mb|gb|tb|bytes?|bps|kbps|mbps|gbps|rps|qps|tps|hz|khz|mhz|ghz|px|em|rem|pt|%|percent|pct|ops|pts|pcs|tens?|hundreds?|thousands?|millions?|billions?|trillions?|dozens?|scores?|under|over|above|below|in|on|at|for|from|with|without|by|of|to|into|onto|during|after|before|across|through|per|via|against|given|despite|near|around|within|between|among|throughout|beyond|past|until|till)\b)[a-z0-9'’\u2010\u2011-]+){1,5}\s+(?:increas(?:es?|ed)|decreas(?:es?|ed)|declin(?:es?|ed)|reduc(?:es?|ed)|lower(?:s|ed)?|rais(?:es?|ed)|grew|grow(?:s|n)?|fell|drop(?:s|ped)?|cut|cuts|rose|risen|rises?|spik(?:es?|ed)|doubl(?:es?|ed)|tripl(?:es?|ed)|improv(?:es?|ed)|degrad(?:es?|ed)|worsen(?:s|ed)?|shrinks?|shrank|shrunk|expand(?:s|ed)?|boost(?:s|ed)?|slash(?:es|ed)?|halv(?:es?|ed)|minimi[sz](?:es?|ed)|maximi[sz](?:es?|ed)|eliminat(?:es?|ed))(?=$|[.,!?;)\]\n]|\s+(?:by|to|from|in|on|at|for|with|under|over|above|below|during|after|before|across|through|per|into|out|up|down|significantly|dramatically|sharply|rapidly|quickly|steadily|slightly|greatly|markedly|notably|substantially|considerably|fast|further|more|less)\b)|(?:\s+(?!(?:ms|µs|us|ns|s|sec|secs|seconds?|min|mins|minutes?|hr|hrs|hours?|kb|mb|gb|tb|bytes?|bps|kbps|mbps|gbps|rps|qps|tps|hz|khz|mhz|ghz|px|em|rem|pt|%|percent|pct|ops|pts|pcs|tens?|hundreds?|thousands?|millions?|billions?|trillions?|dozens?|scores?|under|over|above|below|in|on|at|for|from|with|without|by|of|to|into|onto|during|after|before|across|through|per|via|against|given|despite|near|around|within|between|among|throughout|beyond|past|until|till)\b)[a-z0-9'’\u2010\u2011-]+){0,4}\s+(?!(?:ms|µs|us|ns|s|sec|secs|seconds?|min|mins|minutes?|hr|hrs|hours?|kb|mb|gb|tb|bytes?|bps|kbps|mbps|gbps|rps|qps|tps|hz|khz|mhz|ghz|px|em|rem|pt|%|percent|pct|ops|pts|pcs|tens?|hundreds?|thousands?|millions?|billions?|trillions?|dozens?|scores?|always|across|perhaps|sometimes|nowadays|series|species|status|plus|minus|thus|excess|access|ingress|egress|process|success|progress|address|business|class|loss|pass|cross|mass|gas|bias|alias|focus|nexus|campus|consensus|redis|postgres|kubernetes|kinesis|databricks|jenkins|travis|windows|macos|ios|aws|gcs|dns|tls|https?|sqs|sns|rds|ecs|eks|ebs|ses|kms|nats|chaos|bios|chassis|debris|basis|crisis|axis|analysis|thesis|synthesis|diagnosis|hypothesis|centos|nixos|rtos|efs|cors|ddos|dos|prometheus|atlas|canvas|axios|devops|mlops|gitops|secops|finops|sysops|netops|aiops|dataops|iops|mips|flops|saas|paas|iaas|faas|baas|daas|pos|qos|sos|fips|ldaps|smtps|imaps|ftps|solaris|workos|faiss|keras|polars|[a-z]+(?:less|ness|ous))\b)((?:[a-z]{2,}[^su\s]s|[a-z]+(?:ses|xes|zes|ches|shes|ies)|people|men|women|children|staff|personnel))\s+(?:increas(?:es?|ed)|decreas(?:es?|ed)|declin(?:es?|ed)|reduc(?:es?|ed)|lower(?:s|ed)?|rais(?:es?|ed)|grew|grow(?:s|n)?|fell|drop(?:s|ped)?|cut|cuts|rose|risen|rises?|spik(?:es?|ed)|doubl(?:es?|ed)|tripl(?:es?|ed)|improv(?:es?|ed)|degrad(?:es?|ed)|worsen(?:s|ed)?|shrinks?|shrank|shrunk|expand(?:s|ed)?|boost(?:s|ed)?|slash(?:es|ed)?|halv(?:es?|ed)|minimi[sz](?:es?|ed)|maximi[sz](?:es?|ed)|eliminat(?:es?|ed))\b)/iu;
const nonPluralTechRe =
  /^(?:[^aeiouy]+|[a-z0-9]+(?:js|dns)|[a-z]*[^aeioulfr]fs|rdbms|dbms|cms|kms|jms|sms|wms|tms|nms|vms|dms|ims|ems|bms|mems|rails|emacs|thanos|doris|sas|(?:dev|ml|llm|ai|git|sec|fin|sys|net|data|db|it|prod|test|chat|biz|rev|cloud|web|app|no|k8s|io|fl|kfl|mfl|gfl|tfl|pfl|efl|kilo|mega|giga|tera|peta|exa|nano|micro|milli|ki|mi|gi|ti|pi|ei|model|prompt|agent|plat|platform|infra|design|research|people|sales|support|legal|content|event|field|fleet|edge|iot|bot|doc|docs|api|mesh|kube|cluster|storage|cache|search|stream|log|metric|trace|alert|incident|chaos|sre|qa|release|build|deploy|run|service|product|growth|revenue|finance|green|gov|compliance|trust|privacy|risk|cyber|threat|soc|noc|dc|gpu|hpc|ad|cs|cx|ux|dx|hr|info|tech|graph|auth|sql|mail|email|vm|iam|cdn|vpn|auto|zero|geo|bio|seo|sso|macro|crypto|rust|host|cost|sync|hub|lab|job|team|system|tool|backup|http|ldap|map|gcp|aws|s|k|v|q|g){1,3}ops|apns|cifs|ipvs|socks|rados|afs|ufs|vfs|ocfs|ipfs|tmpfs|sysfs|procfs|devfs|sshfs|cephfs|unionfs|overlayfs|squashfs|reiserfs|glusterfs|lustrefs|beegfs|ubifs|kerberos|nagios|chronos|mesos|dcos|junos|coreos|webos|tvos|watchos|ipados|visionos|illumos|freertos|netbios|modbus|canbus|profibus|dbus|jwks|whois|radius|tacacs|isis|ospfs|amqps|coaps|snmps|icmps|igmps|arps|dhcps|rtsps|xmpps|pkcs|pandas|polars|keras|faiss)$/iu;
const isPostBoundClause = (slice: string): boolean => {
  const m = postBoundClauseVerbRe.exec(slice);
  const w = m?.[1];
  return (
    m !== null &&
    (w === undefined || (!nonPluralTechRe.test(w) && (!/[A-Z]/u.test(w) || /[A-Z]s$/u.test(w))))
  );
};

/** Returns character spans where a negated copula/motion bound governs a numeric comparison. */
function scanNegBounds(text: string, maxIdx: number, onHit: (s: number, e: number) => boolean) {
  let checkedUntil = -1;
  for (const m of text.matchAll(labelCopulaGlobalRe)) {
    if (m.index >= maxIdx) {
      break;
    }
    const start = m.index + m[0].length;
    if (start <= checkedUntil) {
      continue;
    }
    const res = peelCmpToNum(text, start);
    checkedUntil = res.end;
    if (res.matched && negTokenRe.test(text.slice(m.index, res.end)) && onHit(m.index, res.end)) {
      return;
    }
  }
}
export function negatedCopulaBoundSpans(clause: string): ReadonlyArray<readonly [number, number]> {
  const spans: Array<readonly [number, number]> = [];
  scanNegBounds(clause, Number.POSITIVE_INFINITY, (s, e) => {
    spans.push([s, e]);
    return false;
  });
  return spans;
}
export function boundSpanCrossingEnd(text: string, crossIdx: number): number {
  let hit = -1;
  if (/\d/u.test(text) && negTokenRe.test(text)) {
    scanNegBounds(text, crossIdx, (_s, e) => {
      if (e > crossIdx && !isPostBoundClause(text.slice(e))) {
        hit = e;
        return true;
      }
      return false;
    });
  }
  return hit;
}

export const hasBoundSpanCrossing = (text: string, crossIdx: number): boolean =>
  boundSpanCrossingEnd(text, crossIdx) >= 0;

/** Whether `clause` contains an inline metric-label assignment like `latency — has to stay below 28 ms`. */
export function hasInlineMetricLabel(clause: string): boolean {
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

/** Marks clause positions whose trailing separator chains into a metric-label numeric value. */
export function computeMetricLabelTails(parts: ReadonlyArray<string>): Uint8Array {
  const hits = new Uint8Array(parts.length);
  let tailHit = false;
  for (let p = parts.length - 1; p >= 0; p -= 2) {
    const nextVal = p + 2 < parts.length ? (parts[p + 2] ?? '') : undefined;
    tailHit =
      nextVal !== undefined &&
      metricLabelSepRe.test((parts[p + 1] ?? '').trim()) &&
      (isMetricLabelVal(nextVal) || (tailHit && labelFillerRe.test(nextVal)));
    hits[p] = tailHit ? 1 : 0;
  }
  return hits;
}
