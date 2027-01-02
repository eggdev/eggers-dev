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
const hardClauseBreak = /[.!?;()–—]|\b(?:but|so|while|because)\b/iu;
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
const objectBoundaryPattern = new RegExp(
  `[.!?;()–—]|(?<!-)\\b(?:with|without|across|into|from|for|by|on|in|at|to|as|of|under|below|within|over|above|during|instead|via|while|so|that|which|where|when|because|after|before)\\b(?!-)|,\\s*(?=(?:${clauseVerbSource})\\b)|\\b(?:and|or|but)\\s+(?=(?:${clauseVerbSource})\\b)|\\b(?=(?:indexing|covering|keeping|replacing|eliminating|notifying|serving|reconciling|shipping|using)\\b)`,
  'iu',
);
const npTailBreak =
  /[.,;()–—!?]|(?<!-)\b(?:and|or|so|that|which|where|when|while|because|instead|with|without|across|into|from|for|by|on|in|at|to|of|after|before|during)\b(?!-)/iu;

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
  const sentSeg = input.slice(0, vStart).split(hardClauseBreak).at(-1) ?? '';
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
  verbRaw: string,
  verbRoot: string,
  polarity: 'pos' | 'neg',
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
      verbRaw,
      verbRoot,
      polarity,
      npRaw: npLabelForSeg(seg),
      headRoot,
      modifierRoots: expandedModifierRoots(headChunk, !sharesFinal),
      sharedHeadRoot: sharesFinal ? finalHead : undefined,
    });
    pushed += 1;
  }
  if (pushed === 0) {
    pairs.push({
      verbRaw,
      verbRoot,
      polarity,
      npRaw: emptyFallbackRaw,
      headRoot: emptyFallbackHead,
      modifierRoots: [],
    });
  }
}

function pushPassiveTargets(
  verbRaw: string,
  verbRoot: string,
  polarity: 'pos' | 'neg',
  clausePrefix: string,
  subjectZone: string,
  pairs: ExtractedVerbObject[],
): void {
  const fullPhrase = `${clausePrefix.trim()} ${verbRaw}`.trim();
  pushCoordinatedSegments(
    subjectZone.split(segmentCoordSplit),
    verbRaw,
    verbRoot,
    polarity,
    () => fullPhrase,
    '__ungrounded_passive__',
    fullPhrase,
    pairs,
  );
}

function pushActiveTargets(
  verbRaw: string,
  verbRoot: string,
  polarity: 'pos' | 'neg',
  objectZone: string,
  pairs: ExtractedVerbObject[],
): void {
  pushCoordinatedSegments(
    objectZone === '' ? [] : objectZone.split(segmentCoordSplit),
    verbRaw,
    verbRoot,
    polarity,
    (seg) => seg,
    '__intransitive__',
    verbRaw,
    pairs,
  );
}

function extractVerbObjectPairs(input: string): ReadonlyArray<ExtractedVerbObject> {
  const pairs: ExtractedVerbObject[] = [];
  for (const m of input.matchAll(actionVerbGlobalPattern)) {
    const verbRaw = m[0];
    const vStart = m.index ?? 0;
    const prevWord = (input.slice(0, vStart).match(/[A-Za-z]+(?=\s*$)/u)?.[0] ?? '').toLowerCase();
    if (articleWords.has(prevWord) || prevWord === 'in' || prevWord === 'monthly') {
      continue;
    }
    const clausePrefix = clausePrefixBeforeVerb(input, vStart);
    const polarity: 'pos' | 'neg' = negatedVerbClausePattern.test(clausePrefix) ? 'neg' : 'pos';
    const verbRoot = RoleGrounding.wordRoot(verbRaw.toLowerCase());
    const passiveMatch = verbRaw.toLowerCase().endsWith('ing')
      ? null
      : passiveAuxTailPattern.exec(clausePrefix);
    if (passiveMatch !== null) {
      pushPassiveTargets(
        verbRaw,
        verbRoot,
        polarity,
        clausePrefix,
        (passiveMatch.groups?.['subject'] ?? '').trim(),
        pairs,
      );
      continue;
    }
    let after = input.slice(vStart + verbRaw.length).trimStart();
    const firstWord = (after.match(/^[A-Za-z]+/u)?.[0] ?? '').toLowerCase();
    if (verbParticles.has(firstWord)) {
      after = after.slice(firstWord.length).trimStart();
    }
    const objectZone = (after.split(objectBoundaryPattern)[0] ?? '').trim();
    pushActiveTargets(verbRaw, verbRoot, polarity, objectZone, pairs);
  }
  return pairs;
}

type CadenceNounPair = {
  readonly raw: string;
  readonly cadStem: string;
  readonly headRoot: string;
};

function extractCadenceNounPairs(input: string): ReadonlyArray<CadenceNounPair> {
  const out: CadenceNounPair[] = [];
  const clauseVerbTest = new RegExp(`\\b(?:${clauseVerbSource})\\b`, 'iu');
  const vpSplit = new RegExp(
    `\\b(?:and|or|but|so|while)\\s+(?=(?:${clauseVerbSource})\\b)|,\\s*(?=(?:${clauseVerbSource})\\b)`,
    'giu',
  );
  for (const sentence of input.split(/[.!?]+/u)) {
    for (const m of sentence.matchAll(cadenceWordPattern)) {
      const cadRaw = m[0];
      const cadStem = cadRaw.toLowerCase().slice(0, 4);
      const cStart = m.index ?? 0;
      const after = sentence.slice(cStart + cadRaw.length);
      const localTail = (after.split(npTailBreak)[0] ?? '').split(actionVerbGlobalPattern)[0] ?? '';
      const localHead = headRootOfSegment(localTail);
      const before = sentence.slice(0, cStart);
      const hasPriorVerb = clauseVerbTest.test(before);
      const startsWithPunct = after.trimStart() === '' || /^[,;:()–—]/u.test(after.trimStart());
      if (localHead !== undefined && hasPriorVerb && !startsWithPunct) {
        out.push({ raw: `${cadRaw} ${localTail.trim()}`.trim(), cadStem, headRoot: localHead });
      } else {
        const scopeText = hasPriorVerb
          ? (sentence.split(vpSplit).find((vp) => vp.includes(cadRaw)) ?? sentence)
          : sentence;
        for (const vo of extractVerbObjectPairs(scopeText)) {
          out.push({ raw: `${cadRaw} ${vo.npRaw}`.trim(), cadStem, headRoot: vo.headRoot });
        }
      }
    }
  }
  return out;
}

function checkCadenceTargetMismatch(trimmed: string, allowedCorpus: string, out: string[]): void {
  const attestedCadenceHeads = new Map<string, Set<string>>();
  for (const cn of extractCadenceNounPairs(allowedCorpus)) {
    const set = attestedCadenceHeads.get(cn.cadStem) ?? new Set<string>();
    set.add(cn.headRoot);
    attestedCadenceHeads.set(cn.cadStem, set);
  }
  for (const cn of extractCadenceNounPairs(trimmed)) {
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
  const attestedVO = new Map<string, Set<string>>();
  const attestedPhraseMods = new Map<string, ReadonlySet<string>[]>();
  const attestedSharedHeads = new Map<string, Set<string>>();
  for (const pair of extractVerbObjectPairs(allowedCorpus)) {
    const key = `${pair.polarity}:${pair.verbRoot}`;
    const targetHead = pair.sharedHeadRoot ?? pair.headRoot;
    const modKey = `${key}|${targetHead}`;
    const phraseList = attestedPhraseMods.get(modKey) ?? [];
    phraseList.push(new Set(pair.modifierRoots));
    attestedPhraseMods.set(modKey, phraseList);
    if (pair.sharedHeadRoot !== undefined) {
      const sharedSet = attestedSharedHeads.get(modKey) ?? new Set<string>();
      sharedSet.add(pair.headRoot);
      attestedSharedHeads.set(modKey, sharedSet);
      continue;
    }
    const set = attestedVO.get(key) ?? new Set<string>();
    set.add(pair.headRoot);
    attestedVO.set(key, set);
  }
  for (const pair of extractVerbObjectPairs(trimmed)) {
    const key = `${pair.polarity}:${pair.verbRoot}`;
    const allowedHeads = attestedVO.get(key);
    const canBindShared =
      pair.sharedHeadRoot !== undefined &&
      (attestedSharedHeads.get(`${key}|${pair.sharedHeadRoot}`)?.has(pair.headRoot) ?? false);
    const effectiveHead = canBindShared ? (pair.sharedHeadRoot ?? pair.headRoot) : pair.headRoot;
    const allowedPhraseSets = attestedPhraseMods.get(`${key}|${effectiveHead}`);
    const modifiersValid =
      allowedPhraseSets !== undefined &&
      allowedPhraseSets.some((pset) => pair.modifierRoots.every((mr) => pset.has(mr)));
    const phrase = `${pair.verbRaw} ${pair.npRaw}`.trim();
    if (
      (allowedHeads === undefined || !allowedHeads.has(effectiveHead) || !modifiersValid) &&
      !out.includes(phrase)
    ) {
      out.push(phrase);
    }
  }
  RoleGrounding.checkRoleAndStatusViolations(trimmed, allowedCorpus, out);
  if (out.length === 0) {
    checkCadenceTargetMismatch(trimmed, allowedCorpus, out);
  }
  return out;
}
