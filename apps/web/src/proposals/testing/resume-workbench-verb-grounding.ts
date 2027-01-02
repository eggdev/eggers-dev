import * as Actors from '@/src/proposals/testing/resume-workbench-actor-grounding';
import * as Words from '@/src/proposals/testing/resume-workbench-language';
import * as Roles from '@/src/proposals/testing/resume-workbench-role-grounding';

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

const verbParticles = new Set(['out', 'up']);
const passiveAuxTailPattern =
  /^(?<subject>[\s\S]*?)\b(?:(?:has|have|had|will|would|can|could|may|might|must|should)\s+(?:not\s+|never\s+)?)?(?:(?:is|are|was|were|be|been|being|get|gets|got|gotten)(?:\s+(?:not|never|no\s+longer|also|already|still|fully|automatically|manually|directly|strictly|being))*)\s*$/iu;
const objectStopPrepSource =
  'with|without|across|into|from|for|by|on|in|at|to|as|of|under|below|within|over|above|during|instead|via|while|so|that|which|where|when|because|after|before';
const objectBoundaryPattern = new RegExp(
  `(?<!\\bKFM|\\bBros)[.!?]+(?=\\s|$)|[;()–—]|(?<!-)\\b(?:${objectStopPrepSource})\\b(?!-)|,\\s*(?:and|or|but)\\b(?=(?:\\s+(?!(?:${objectStopPrepSource})\\b)[A-Za-z0-9'-]+)+\\s+(?:${Words.clauseVerbSource})\\b)|,\\s*(?=(?:${Words.clauseVerbSource})\\b)|\\b(?:and|or|but)\\s+(?=(?:${Words.clauseVerbSource})\\b)|\\b(?=(?:indexing|covering|keeping|replacing|eliminating|notifying|serving|reconciling|shipping|using)\\b)`,
  'iu',
);

export function buildAllowedRoots(allowedWords: ReadonlySet<string>): ReadonlySet<string> {
  const roots = new Set<string>();
  for (const word of allowedWords) {
    const r = Roles.wordRoot(word);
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
  const r = Roles.wordRoot(word);
  if (allowedRoots.has(r)) {
    return true;
  }
  return r.endsWith('e') && r.length >= 5 && allowedRoots.has(r.slice(0, -1));
}

type ExtractedVerbObject = {
  readonly verbRaw: string;
  readonly verbRoot: string;
  readonly polarity: 'pos' | 'neg';
  readonly actors: ReadonlyArray<Actors.ResolvedActor>;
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

function contentTokensOfSegment(seg: string, stripCadence = true): ReadonlyArray<string> {
  const words = seg.replaceAll(Words.comparatorNumberPattern, ' ');
  const cleaned = stripCadence ? words.replaceAll(Words.cadenceWordPattern, ' ') : words;
  return (cleaned.match(/[A-Za-z]+(?:-[A-Za-z]+)*/gu) ?? [])
    .map((t) => t.toLowerCase())
    .filter((t) => t.length >= 2 && !glueWords.has(t) && !t.endsWith('ly'));
}

export function expandedModifierRoots(
  seg: string,
  dropTrailingHead: boolean,
): ReadonlyArray<string> {
  const rawTokens = (
    seg.replaceAll(standaloneNumberPattern, ' ').match(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/gu) ?? []
  )
    .map((t) => t.toLowerCase())
    .filter((t) => t.length >= 2 && !Words.articleWords.has(t) && !glueWords.has(t));
  const slice = dropTrailingHead ? rawTokens.slice(0, -1) : rawTokens;
  return slice.flatMap((tok) =>
    tok
      .split('-')
      .filter((p) => p.length >= 2 && !glueWords.has(p))
      .map((p) => Roles.wordRoot(p)),
  );
}

function headRootOfTokens(tokens: ReadonlyArray<string>): string | undefined {
  const last = tokens.at(-1);
  if (last === undefined) {
    return undefined;
  }
  const lastPart = last.includes('-') ? (last.split('-').at(-1) ?? last) : last;
  return Roles.wordRoot(lastPart);
}

export function headRootOfSegment(seg: string, stripCadence = true): string | undefined {
  return headRootOfTokens(contentTokensOfSegment(seg, stripCadence));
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

function pushCoordinatedSegments(
  segments: ReadonlyArray<string>,
  verbMeta: {
    readonly verbRaw: string;
    readonly verbRoot: string;
    readonly polarity: 'pos' | 'neg';
    readonly actors: ReadonlyArray<Actors.ResolvedActor>;
  },
  npLabelForSeg: (seg: string) => string,
  emptyFallbackHead: string,
  emptyFallbackRaw: string,
  pairs: ExtractedVerbObject[],
): void {
  const trimmedSegs = segments.map((s) => s.trim()).filter((s) => s !== '');
  const finalSeg = trimmedSegs.at(-1);
  const finalHeadChunk = finalSeg
    ? (finalSeg.split(Words.subjectModifierBoundary)[0] ?? '').trim()
    : '';
  const finalTokens = contentTokensOfSegment(finalHeadChunk);
  const finalHead = headRootOfTokens(finalTokens);

  let pushed = 0;
  for (const [idx, seg] of trimmedSegs.entries()) {
    const isLast = idx === trimmedSegs.length - 1;
    const headChunk = (seg.split(Words.subjectModifierBoundary)[0] ?? '').trim();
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
  readonly actors: ReadonlyArray<Actors.ResolvedActor>;
};

function actorsForVerbMatch(
  input: string,
  vStart: number,
  vEnd: number,
  segStart: number,
  isParticipleIng: boolean,
  isPassive: boolean,
  prevVerbInSeg: PrevSegVerb | undefined,
  ownerEntityKey: string,
): ReadonlyArray<Actors.ResolvedActor> {
  if (isPassive) {
    const maskedTail = Actors.maskInlineQualifiers(input.slice(vEnd));
    const tailLen = (maskedTail.split(Actors.clauseBreakSplitPattern)[0] ?? '').length;
    const clauseTail = input.slice(vEnd, vEnd + tailLen);
    return Actors.resolvePassiveActors(clauseTail, ownerEntityKey, headRootOfSegment);
  }
  const sameSegPrev = prevVerbInSeg?.segStart === segStart ? prevVerbInSeg : undefined;
  return Actors.resolveActiveActors(
    input.slice(segStart, vStart),
    sameSegPrev === undefined ? undefined : input.slice(sameSegPrev.verbEnd, vStart),
    sameSegPrev?.actors,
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
  for (const m of input.matchAll(Words.actionVerbGlobalPattern)) {
    const verbRaw = m[0];
    const vStart = m.index ?? 0;
    const vEnd = vStart + verbRaw.length;
    if (!Words.isActionAt(input, vStart)) {
      continue;
    }
    const segStart = Actors.segmentStartBefore(input, vStart);
    const clausePrefix = Actors.clausePrefixBeforeVerb(input, vStart);
    const polarity: 'pos' | 'neg' = Words.negatedVerbClausePattern.test(clausePrefix)
      ? 'neg'
      : 'pos';
    const verbRoot = Roles.wordRoot(verbRaw.toLowerCase());
    const isParticipleIng = verbRaw.toLowerCase().endsWith('ing');
    const passiveMatch = isParticipleIng ? null : passiveAuxTailPattern.exec(clausePrefix);
    const actors = actorsForVerbMatch(
      input,
      vStart,
      vEnd,
      segStart,
      isParticipleIng,
      passiveMatch !== null,
      prevVerbInSeg,
      ownerEntityKey,
    );
    prevVerbInSeg = { segStart, verbEnd: vEnd, actors };
    const verbMeta = { verbRaw, verbRoot, polarity, actors };
    if (passiveMatch !== null) {
      const subjectZone = (passiveMatch.groups?.['subject'] ?? '').trim();
      const nonSelfRaw = actors
        .map((a) => a.actorRaw)
        .filter((r) => r !== '')
        .join(' and ');
      const bySuffix = nonSelfRaw === '' ? '' : ` by ${nonSelfRaw}`;
      const fullPhrase = `${clausePrefix.trim()} ${verbRaw}${bySuffix}`.trim();
      pushCoordinatedSegments(
        subjectZone.split(Words.segmentCoordSplit),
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
      objectZone === '' ? [] : objectZone.split(Words.segmentCoordSplit),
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
    for (const a of pair.actors) {
      actorSet.add(a.actorKey);
    }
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
  const allowedActors = attested.actors.get(modKey);
  const unattestedActor = pair.actors.find((a) => !(allowedActors?.has(a.actorKey) ?? false));
  if (allowedHeads?.has(effectiveHead) && modifiersValid && unattestedActor === undefined) {
    return null;
  }
  const basePhrase =
    pair.npRaw === pair.verbRaw || pair.npRaw.includes(` ${pair.verbRaw}`)
      ? pair.npRaw
      : `${pair.verbRaw} ${pair.npRaw}`.trim();
  const badRaw = unattestedActor?.actorRaw ?? '';
  return badRaw !== '' && !basePhrase.toLowerCase().includes(badRaw.toLowerCase())
    ? `${badRaw} ${basePhrase}`.trim()
    : basePhrase;
}

type CadenceNounPair = {
  readonly raw: string;
  readonly cadStem: string;
  readonly headRoot: string;
};

const npTailBreak =
  /[.,;()–—!?]|(?<!-)\b(?:and|or|so|that|which|where|when|while|because|instead|with|without|across|into|from|for|by|on|in|at|to|of|after|before|during)\b(?!-)/iu;

function checkCadenceTargetMismatch(
  trimmed: string,
  allowedCorpus: string,
  ownerEntityKey: string,
  out: string[],
): void {
  const extract = (input: string): ReadonlyArray<CadenceNounPair> => {
    const pairs: CadenceNounPair[] = [];
    for (const sentence of input.split(/[.!?]+/u)) {
      for (const m of sentence.matchAll(Words.cadenceWordPattern)) {
        const cadRaw = m[0];
        const cadStem = cadRaw.toLowerCase().slice(0, 4);
        const cStart = m.index ?? 0;
        const after = sentence.slice(cStart + cadRaw.length);
        const localTail =
          (after.split(npTailBreak)[0] ?? '').split(Words.actionVerbGlobalPattern)[0] ?? '';
        const localHead = headRootOfSegment(localTail);
        const before = sentence.slice(0, cStart);
        const hasPriorVerb = Words.clauseVerbPattern.test(before);
        const startsWithPunct = after.trimStart() === '' || /^[,;:()–—]/u.test(after.trimStart());
        if (localHead !== undefined && hasPriorVerb && !startsWithPunct) {
          pairs.push({ raw: `${cadRaw} ${localTail.trim()}`.trim(), cadStem, headRoot: localHead });
        } else {
          const scopeText = hasPriorVerb
            ? (sentence.split(Words.vpCoordSplitPattern).find((vp) => vp.includes(cadRaw)) ??
              sentence)
            : sentence;
          for (const vo of extractVerbObjectPairs(scopeText, ownerEntityKey)) {
            pairs.push({ raw: `${cadRaw} ${vo.npRaw}`.trim(), cadStem, headRoot: vo.headRoot });
          }
        }
      }
    }
    return pairs;
  };

  const attestedCadenceHeads = new Map<string, Set<string>>();
  for (const cn of extract(allowedCorpus)) {
    const set = attestedCadenceHeads.get(cn.cadStem) ?? new Set<string>();
    set.add(cn.headRoot);
    attestedCadenceHeads.set(cn.cadStem, set);
  }
  for (const cn of extract(trimmed)) {
    const allowedHeads = attestedCadenceHeads.get(cn.cadStem);
    if ((!allowedHeads || !allowedHeads.has(cn.headRoot)) && !out.includes(cn.raw)) {
      out.push(cn.raw);
    }
  }
}

export function collectVerbObjectViolations(
  trimmed: string,
  allowedCorpus: string,
): ReadonlyArray<string> {
  const out: string[] = [];
  const ownerEntityKey = Actors.singleCorpusEntityKey(allowedCorpus);
  const attested = buildAttestedVerbIndex(extractVerbObjectPairs(allowedCorpus, ownerEntityKey));
  for (const pair of extractVerbObjectPairs(trimmed, ownerEntityKey)) {
    const violation = violationPhraseForPair(pair, attested);
    if (violation !== null && !out.includes(violation)) {
      out.push(violation);
    }
  }
  if (out.length === 0) {
    checkCadenceTargetMismatch(trimmed, allowedCorpus, ownerEntityKey, out);
  }
  return out;
}
