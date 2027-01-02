type CadenceNounPair = {
  readonly raw: string;
  readonly cadStem: string;
  readonly headRoot: string;
};

const cadenceWordPattern =
  /\b(?:hourly|hour|daily|day|weekly|biweekly|week|monthly|month|quarterly|quarter|yearly|annual|annually|year)\b/giu;
const npTailBreak =
  /[.,;()–—!?]|(?<!-)\b(?:and|or|so|that|which|where|when|while|because|instead|with|without|across|into|from|for|by|on|in|at|to|of|after|before|during)\b(?!-)/iu;

export function checkCadenceTargetMismatch(
  trimmed: string,
  allowedCorpus: string,
  clauseVerbSource: string,
  actionVerbGlobalPattern: RegExp,
  headRootOfSegment: (seg: string) => string | undefined,
  extractVerbHeads: (scopeText: string) => ReadonlyArray<{
    readonly npRaw: string;
    readonly headRoot: string;
  }>,
  out: string[],
): void {
  const clauseVerbTest = new RegExp(`\\b(?:${clauseVerbSource})\\b`, 'iu');
  const vpSplit = new RegExp(
    `\\b(?:and|or|but|so|while)\\s+(?=(?:${clauseVerbSource})\\b)|,\\s*(?=(?:${clauseVerbSource})\\b)`,
    'giu',
  );
  const extract = (input: string): ReadonlyArray<CadenceNounPair> => {
    const pairs: CadenceNounPair[] = [];
    for (const sentence of input.split(/[.!?]+/u)) {
      for (const m of sentence.matchAll(cadenceWordPattern)) {
        const cadRaw = m[0];
        const cadStem = cadRaw.toLowerCase().slice(0, 4);
        const cStart = m.index ?? 0;
        const after = sentence.slice(cStart + cadRaw.length);
        const localTail =
          (after.split(npTailBreak)[0] ?? '').split(actionVerbGlobalPattern)[0] ?? '';
        const localHead = headRootOfSegment(localTail);
        const before = sentence.slice(0, cStart);
        const hasPriorVerb = clauseVerbTest.test(before);
        const startsWithPunct = after.trimStart() === '' || /^[,;:()–—]/u.test(after.trimStart());
        if (localHead !== undefined && hasPriorVerb && !startsWithPunct) {
          pairs.push({ raw: `${cadRaw} ${localTail.trim()}`.trim(), cadStem, headRoot: localHead });
        } else {
          const scopeText = hasPriorVerb
            ? (sentence.split(vpSplit).find((vp) => vp.includes(cadRaw)) ?? sentence)
            : sentence;
          for (const vo of extractVerbHeads(scopeText)) {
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
