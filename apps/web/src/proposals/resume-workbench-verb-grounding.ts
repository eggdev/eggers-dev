import * as ActorGrounding from '@/src/proposals/resume-workbench-actor-grounding';
import * as CadenceGrounding from '@/src/proposals/resume-workbench-cadence-grounding';
import * as RoleGrounding from '@/src/proposals/resume-workbench-role-grounding';

/**
 * Pure English function/stop words ONLY — zero action verbs, domain nouns, or
 * adjectives, so every action verb (`replaced`, `eliminated`, `indexes`, etc.),
 * its direct object, role-at-employer bindings, employment statuses, and cadence
 * targets must be attested in the cited source corpus.
 */
export const glueWords = new Set(
  'a an and are as at be been by for from in into is it its of on or so that the their them these they this through to via was were which while with within'.split(
    ' ',
  ),
);

const articleWords = new Set(['a', 'an', 'the']);
const verbParticles = new Set(['out', 'up']);
const softClauseSplit = /,\s*(?:and|or)\b|,|\b(?:and|or)\b/giu;
const frontedPrepPattern =
  /^\s*(?:without|with|in|on|at|for|from|by|after|before|during|under|over|across|through|despite|instead\s+of|rather\s+than)\b/iu;
const negatedVerbClausePattern =
  /\b(?:instead\s+of|rather\s+than|without|no\s+longer|no|none|not|never|neither|nor|stop|stopped|stopping|avoid|avoided|avoiding|prevent|prevented|preventing|[a-z]+n['’]t)\b/iu;
const passiveAuxTailPattern =
  /^(?<subject>[\s\S]*?)\b(?:(?:has|have|had|will|would|can|could|may|might|must|should)\s+(?:not\s+|never\s+)?)?(?:(?:is|are|was|were|be|been|being|get|gets|got|gotten)(?:\s+(?:not|never|no\s+longer|also|already|still|fully|automatically|manually|directly|strictly|being))*)\s*$/iu;
const segmentCoordSplit = /,\s*(?:and|or)\b|(?<!\d),(?!\d)|\b(?:and|or)\b/iu;
const subjectModifierBoundary =
  /(?<!-)\b(?:with|without|across|into|from|for|by|on|in|at|to|as|of|under|below|within|over|above|during|instead|via|through|between|among)\b(?!-)/iu;

export const actionVerbSource =
  'added|architected|architecting|architects|automate|automated|automates|automating|built|builds|building|cover|covering|covers|cut|deliver|delivered|delivering|delivers|designed|developed|directed|drove|eliminate|eliminated|eliminates|eliminating|enabled|enforced|engineered|improved|include|includes|including|index|indexed|indexes|indexing|keep|keeping|keeps|led|made|maintained|managed|notified|notify|notifying|owned|ran|reconcile|reconciled|reconciles|reconciling|reduced|replace|replaced|replaces|replacing|reviewed|rolled|run|running|runs|served|serving|shipped|ships|shipping|supported|unified|unifies|unify|unifying|used|uses|using|writes|writing|wrote';
export const clauseVerbSource = `are|is|${actionVerbSource}`;

const comparatorNumberPattern =
  /(?:(?:sub-|under\s+|below\s+|within\s+|over\s+|above\s+|[<>]=?\s*))?\d+(?:,\d{3})*(?:\.\d+)?(?:%\+|%|\+|ms|[mMkK]\b)?/giu;
// No hyphen guards: cadence words bind inside compounds too ("monthly-permits",
// "month-over-month"), so a hyphenated cadence cannot smuggle an unbound target.
const cadenceWordPattern =
  /\b(?:hourly|hour|daily|day|weekly|biweekly|week|monthly|month|quarterly|quarter|yearly|annual|annually|year)\b/giu;
const actionVerbGlobalPattern = new RegExp(`(?<!-)\\b(${actionVerbSource})\\b(?!-)`, 'giu');
const objectStopPrepSource =
  'with|without|across|into|from|for|by|on|in|at|to|as|of|under|below|within|over|above|during|instead|via|while|so|that|which|where|when|because|after|before';
const objectBoundaryPattern = new RegExp(
  `(?<!\\bNBA|\\bBros)[.!?]+(?=\\s|$)|[;()–—]|(?<!-)\\b(?:${objectStopPrepSource})\\b(?!-)|,\\s*(?:and|or|but)\\b(?=(?:\\s+(?!(?:${objectStopPrepSource})\\b)[A-Za-z0-9'-]+)+\\s+(?:${clauseVerbSource})\\b)|,\\s*(?=(?:${clauseVerbSource})\\b)|\\b(?:and|or|but)\\s+(?=(?:${clauseVerbSource})\\b)|\\b(?=(?:indexing|covering|keeping|replacing|eliminating|notifying|serving|reconciling|shipping|using)\\b)`,
  'iu',
);

export function buildAllowedRoots(allowedWords: ReadonlySet<string>): ReadonlySet<string> {
  const roots = new Set<string>();
  for (const word of allowedWords) {
    const r = RoleGrounding.wordRoot(word);
    roots.add(r);
    if (r.endsWith('e') && r.length >= 5) {
      roots.add(r.slice(0, -1));
    }
  }
  return roots;
}

export function matchesCorpusWord(
  word: string,
  allowedWords: ReadonlySet<string>,
  allowedRoots: ReadonlySet<string>,
): boolean {
  if (allowedWords.has(word) || glueWords.has(word)) {
    return true;
  }
  const r = RoleGrounding.wordRoot(word);
  if (allowedRoots.has(r)) {
    return true;
  }
  return r.endsWith('e') && r.length >= 5 && allowedRoots.has(r.slice(0, -1));
}

type ExtractedVerbObject = {
  readonly verbRaw: string;
  readonly verbRoot: string;
  readonly polarity: 'pos' | 'neg';
  readonly actorKey: string;
  readonly actorRaw: string;
  readonly npRaw: string;
  readonly headRoot: string;
  readonly modifierRoots: ReadonlyArray<string>;
  readonly sharedHeadRoot?: string | undefined;
};

const leadingDeterminerOrNumberPattern =
  /^\s*(?:a|an|the|one|two|three|each|every|all|both)\b|(?:sub-|under\s+|below\s+|within\s+|over\s+|above\s+|[<>]=?\s*)?\d/iu;
const leadingArticlePattern = /^\s*(?:a|an|the)\b/iu;
const nonPluralSEndingPattern = /(?:ss|us|is|os|as|ios|postgres)$/iu;

const standaloneNumberPattern =
  /(?<![A-Za-z])(?:(?:sub-|under\s+|below\s+|within\s+|over\s+|above\s+|[<>]=?\s*))?\d+(?:,\d{3})*(?:\.\d+)?(?:%\+|%|\+|ms|[mMkK]\b)?/giu;

function contentTokensOfSegment(seg: string): ReadonlyArray<string> {
  const cleaned = seg.replaceAll(comparatorNumberPattern, ' ').replaceAll(cadenceWordPattern, ' ');
  return (cleaned.match(/[A-Za-z]+(?:-[A-Za-z]+)*/gu) ?? [])
    .map((t) => t.toLowerCase())
    .filter((t) => t.length >= 2 && !glueWords.has(t) && !t.endsWith('ly'));
}

function expandedModifierRoots(seg: string, dropTrailingHead: boolean): ReadonlyArray<string> {
  const rawTokens = (
    seg.replaceAll(standaloneNumberPattern, ' ').match(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/gu) ?? []
  )
    .map((t) => t.toLowerCase())
    .filter((t) => t.length >= 2 && !articleWords.has(t) && !glueWords.has(t));
  const slice = dropTrailingHead ? rawTokens.slice(0, -1) : rawTokens;
  return slice.flatMap((tok) =>
    tok
      .split('-')
      .filter((p) => p.length >= 2 && !glueWords.has(p))
      .map((p) => RoleGrounding.wordRoot(p)),
  );
}

function headRootOfTokens(tokens: ReadonlyArray<string>): string | undefined {
  const last = tokens.at(-1);
  if (last === undefined) {
    return undefined;
  }
  const lastPart = last.includes('-') ? (last.split('-').at(-1) ?? last) : last;
  return RoleGrounding.wordRoot(lastPart);
}

function headRootOfSegment(seg: string): string | undefined {
  return headRootOfTokens(contentTokensOfSegment(seg));
}

function isPluralCountWord(word: string): boolean {
  const part = word.includes('-') ? (word.split('-').at(-1) ?? word) : word;
  return part.length >= 4 && part.endsWith('s') && !nonPluralSEndingPattern.test(part);
}

function canShareTrailingHead(seg: string, finalSeg: string): boolean {
  if (leadingDeterminerOrNumberPattern.test(seg) || leadingArticlePattern.test(finalSeg)) {
    return false;
  }
  const segTokens = contentTokensOfSegment(seg);
  const lastToken = segTokens.at(-1);
  if (lastToken === undefined || isPluralCountWord(lastToken)) {
    return false;
  }
  return contentTokensOfSegment(finalSeg).length >= 2;
}

function clausePrefixBeforeVerb(input: string, vStart: number): string {
  const clauseVerbTest = new RegExp(`\\b(?:${clauseVerbSource})\\b`, 'iu');
  const sentSeg = input.slice(0, vStart).split(ActorGrounding.clauseBreakSplitPattern).at(-1) ?? '';
  let start = 0;
  for (const m of sentSeg.matchAll(softClauseSplit)) {
    const idx = m.index ?? 0;
    const left = sentSeg.slice(start, idx);
    if (clauseVerbTest.test(left) || (m[0].startsWith(',') && frontedPrepPattern.test(left))) {
      start = idx + m[0].length;
    }
  }
  return sentSeg.slice(start);
}

function pushCoordinatedSegments(
  segments: ReadonlyArray<string>,
  verbMeta: {
    readonly verbRaw: string;
    readonly verbRoot: string;
    readonly polarity: 'pos' | 'neg';
    readonly actorKey: string;
    readonly actorRaw: string;
  },
  npLabelForSeg: (seg: string) => string,
  emptyFallbackHead: string,
  emptyFallbackRaw: string,
  pairs: ExtractedVerbObject[],
): void {
  const trimmedSegs = segments.map((s) => s.trim()).filter((s) => s !== '');
  const finalSeg = trimmedSegs.at(-1);
  const finalHeadChunk = finalSeg ? (finalSeg.split(subjectModifierBoundary)[0] ?? '').trim() : '';
  const finalTokens = contentTokensOfSegment(finalHeadChunk);
  const finalHead = headRootOfTokens(finalTokens);

  let pushed = 0;
  for (const [idx, seg] of trimmedSegs.entries()) {
    const isLast = idx === trimmedSegs.length - 1;
    const headChunk = (seg.split(subjectModifierBoundary)[0] ?? '').trim();
    const headRoot = headRootOfSegment(headChunk);
    if (headRoot === undefined) {
      continue;
    }
    const sharesFinal =
      !isLast &&
      finalSeg !== undefined &&
      finalHead !== undefined &&
      canShareTrailingHead(headChunk, finalHeadChunk);
    pairs.push({
      ...verbMeta,
      npRaw: npLabelForSeg(seg),
      headRoot,
      modifierRoots: expandedModifierRoots(headChunk, !sharesFinal),
      sharedHeadRoot: sharesFinal ? finalHead : undefined,
    });
    pushed += 1;
  }
  if (pushed === 0) {
    pairs.push({
      ...verbMeta,
      npRaw: emptyFallbackRaw,
      headRoot: emptyFallbackHead,
      modifierRoots: [],
    });
  }
}

function stripVerbParticle(afterRaw: string): string {
  const firstWord = (afterRaw.match(/^[A-Za-z]+/u)?.[0] ?? '').toLowerCase();
  return verbParticles.has(firstWord) ? afterRaw.slice(firstWord.length).trimStart() : afterRaw;
}

type PrevSegVerb = {
  readonly segStart: number;
  readonly verbEnd: number;
  readonly actor: ActorGrounding.ResolvedActor;
};

function actorForVerbMatch(
  input: string,
  vStart: number,
  vEnd: number,
  segStart: number,
  isParticipleIng: boolean,
  isPassive: boolean,
  prevVerbInSeg: PrevSegVerb | undefined,
  ownerEntityKey: string,
): ActorGrounding.ResolvedActor {
  if (isPassive) {
    const clauseTail = input.slice(vEnd).split(ActorGrounding.clauseBreakSplitPattern)[0] ?? '';
    return ActorGrounding.resolvePassiveActor(clauseTail, ownerEntityKey, headRootOfSegment);
  }
  const sameSegPrev = prevVerbInSeg?.segStart === segStart ? prevVerbInSeg : undefined;
  return ActorGrounding.resolveActiveActor(
    input.slice(segStart, vStart),
    sameSegPrev === undefined ? undefined : input.slice(sameSegPrev.verbEnd, vStart),
    sameSegPrev?.actor,
    isParticipleIng,
    ownerEntityKey,
    headRootOfSegment,
  );
}

function extractVerbObjectPairs(
  input: string,
  ownerEntityKey: string,
): ReadonlyArray<ExtractedVerbObject> {
  const pairs: ExtractedVerbObject[] = [];
  let prevVerbInSeg: PrevSegVerb | undefined;
  for (const m of input.matchAll(actionVerbGlobalPattern)) {
    const verbRaw = m[0];
    const vStart = m.index ?? 0;
    const vEnd = vStart + verbRaw.length;
    const prevWord = (input.slice(0, vStart).match(/[A-Za-z]+(?=\s*$)/u)?.[0] ?? '').toLowerCase();
    if (articleWords.has(prevWord) || prevWord === 'in' || prevWord === 'monthly') {
      continue;
    }
    const segStart = ActorGrounding.segmentStartBefore(input, vStart);
    const clausePrefix = clausePrefixBeforeVerb(input, vStart);
    const polarity: 'pos' | 'neg' = negatedVerbClausePattern.test(clausePrefix) ? 'neg' : 'pos';
    const verbRoot = RoleGrounding.wordRoot(verbRaw.toLowerCase());
    const isParticipleIng = verbRaw.toLowerCase().endsWith('ing');
    const passiveMatch = isParticipleIng ? null : passiveAuxTailPattern.exec(clausePrefix);
    const actor = actorForVerbMatch(
      input,
      vStart,
      vEnd,
      segStart,
      isParticipleIng,
      passiveMatch !== null,
      prevVerbInSeg,
      ownerEntityKey,
    );
    prevVerbInSeg = { segStart, verbEnd: vEnd, actor };
    const verbMeta = { verbRaw, verbRoot, polarity, ...actor };
    if (passiveMatch !== null) {
      const subjectZone = (passiveMatch.groups?.['subject'] ?? '').trim();
      const bySuffix = actor.actorRaw === '' ? '' : ` by ${actor.actorRaw}`;
      const fullPhrase = `${clausePrefix.trim()} ${verbRaw}${bySuffix}`.trim();
      pushCoordinatedSegments(
        subjectZone.split(segmentCoordSplit),
        verbMeta,
        () => fullPhrase,
        '__ungrounded_passive__',
        fullPhrase,
        pairs,
      );
      continue;
    }
    const after = stripVerbParticle(input.slice(vEnd).trimStart());
    const objectZone = (after.split(objectBoundaryPattern)[0] ?? '').trim();
    pushCoordinatedSegments(
      objectZone === '' ? [] : objectZone.split(segmentCoordSplit),
      verbMeta,
      (seg) => seg,
      '__intransitive__',
      verbRaw,
      pairs,
    );
  }
  return pairs;
}

type AttestedVerbIndex = {
  readonly vo: Map<string, Set<string>>;
  readonly actors: Map<string, Set<string>>;
  readonly phraseMods: Map<string, ReadonlySet<string>[]>;
  readonly sharedHeads: Map<string, Set<string>>;
};

function buildAttestedVerbIndex(pairs: ReadonlyArray<ExtractedVerbObject>): AttestedVerbIndex {
  const vo = new Map<string, Set<string>>();
  const actors = new Map<string, Set<string>>();
  const phraseMods = new Map<string, ReadonlySet<string>[]>();
  const sharedHeads = new Map<string, Set<string>>();
  for (const pair of pairs) {
    const key = `${pair.polarity}:${pair.verbRoot}`;
    const targetHead = pair.sharedHeadRoot ?? pair.headRoot;
    const modKey = `${key}|${targetHead}`;
    const phraseList = phraseMods.get(modKey) ?? [];
    phraseList.push(new Set(pair.modifierRoots));
    phraseMods.set(modKey, phraseList);
    const actorSet = actors.get(modKey) ?? new Set<string>();
    actorSet.add(pair.actorKey);
    actors.set(modKey, actorSet);
    if (pair.sharedHeadRoot !== undefined) {
      const sharedSet = sharedHeads.get(modKey) ?? new Set<string>();
      sharedSet.add(pair.headRoot);
      sharedHeads.set(modKey, sharedSet);
      continue;
    }
    const set = vo.get(key) ?? new Set<string>();
    set.add(pair.headRoot);
    vo.set(key, set);
  }
  return { vo, actors, phraseMods, sharedHeads };
}

function violationPhraseForPair(
  pair: ExtractedVerbObject,
  attested: AttestedVerbIndex,
): string | null {
  const key = `${pair.polarity}:${pair.verbRoot}`;
  const allowedHeads = attested.vo.get(key);
  const canBindShared =
    pair.sharedHeadRoot !== undefined &&
    (attested.sharedHeads.get(`${key}|${pair.sharedHeadRoot}`)?.has(pair.headRoot) ?? false);
  const effectiveHead = canBindShared ? (pair.sharedHeadRoot ?? pair.headRoot) : pair.headRoot;
  const modKey = `${key}|${effectiveHead}`;
  const allowedPhraseSets = attested.phraseMods.get(modKey);
  const modifiersValid =
    allowedPhraseSets !== undefined &&
    allowedPhraseSets.some((pset) => pair.modifierRoots.every((mr) => pset.has(mr)));
  const actorValid = attested.actors.get(modKey)?.has(pair.actorKey) ?? false;
  if (allowedHeads?.has(effectiveHead) && modifiersValid && actorValid) {
    return null;
  }
  const basePhrase = `${pair.verbRaw} ${pair.npRaw}`.trim();
  return pair.actorRaw !== '' && !basePhrase.toLowerCase().includes(pair.actorRaw.toLowerCase())
    ? `${pair.actorRaw} ${basePhrase}`.trim()
    : basePhrase;
}

export function collectVerbObjectViolations(
  trimmed: string,
  allowedCorpus: string,
): ReadonlyArray<string> {
  const out: string[] = [];
  const ownerEntityKey = ActorGrounding.singleCorpusEntityKey(allowedCorpus);
  const attested = buildAttestedVerbIndex(extractVerbObjectPairs(allowedCorpus, ownerEntityKey));
  for (const pair of extractVerbObjectPairs(trimmed, ownerEntityKey)) {
    const violation = violationPhraseForPair(pair, attested);
    if (violation !== null && !out.includes(violation)) {
      out.push(violation);
    }
  }
  RoleGrounding.checkRoleAndStatusViolations(trimmed, allowedCorpus, out);
  if (out.length === 0) {
    CadenceGrounding.checkCadenceTargetMismatch(
      trimmed,
      allowedCorpus,
      clauseVerbSource,
      actionVerbGlobalPattern,
      headRootOfSegment,
      (scopeText) => extractVerbObjectPairs(scopeText, ownerEntityKey),
      out,
    );
  }
  return out;
}
