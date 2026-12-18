/**
 * Pure clause-scoped directional metric binding and negation-polarity guards
 * for interview prep and role-problem validation.
 */

const metricClauseSplitRe =
  /[.!?;,\n–—]+|(?<!\s)\s+[&+|-]\s+|(?<!\s)\s+\/\s+|\b(?:and|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|after|before|until|once|so|despite|alongside|plus|versus|vs|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b/iu;
const metricNegationSplitRe =
  /[.!?;,\n–—]+|\b(?:but|however|though|although|while|whereas|yet)\b|\band\s+(?=(?:i|we|my|our|also|still|instead|only)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|don['’]t|do\s+not|never)\b)/iu;
const negationCueRe =
  /\b(?:no|not|never|neither|nor|without|zero|avoid(?:s|ed|ing)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed)?|skip(?:s|ped)?|oppose(?:s|d)?|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\b/iu;
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

export const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/giu;
export const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|higher|slower|longer|larger)\b/giu;

const trailingCopulaNegRe =
  /\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|should|does|do|did)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:not|never|rarely|hardly|no\s+longer)|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|doesn['’]t|don['’]t|didn['’]t)\b/iu;

const subordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;

type DirClause = {
  readonly dir: 'increase' | 'decrease';
  readonly targets: ReadonlySet<string>;
};

type DirCue = {
  readonly dir: 'increase' | 'decrease';
  readonly start: number;
  readonly end: number;
};

function hasTrailingNegation(after: string): boolean {
  const hit = trailingCopulaNegRe.exec(after);
  if (!hit) {
    return false;
  }
  const between = after.slice(0, hit.index);
  if (subordinatorRe.test(between)) {
    return false;
  }
  return between.trim().split(/\s+/u).filter(Boolean).length <= 8;
}

function polarityStemsOf(
  texts: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): {
  readonly positive: ReadonlySet<string>;
  readonly negated: ReadonlySet<string>;
} {
  const positive = new Set<string>();
  const negated = new Set<string>();
  for (const text of texts) {
    for (const seg of text.toLowerCase().split(metricNegationSplitRe)) {
      for (const match of seg.matchAll(/[\p{L}\p{N}]+/gu)) {
        const token = match[0];
        if (negationWordRe.test(token)) {
          continue;
        }
        const [stemmed] = tokenize(token);
        if (!stemmed) {
          continue;
        }
        const before = seg.slice(0, match.index);
        const after = seg.slice(match.index + token.length);
        if (negationCueRe.test(before) || hasTrailingNegation(after)) {
          negated.add(stemmed);
          positive.delete(stemmed);
        } else {
          positive.add(stemmed);
          negated.delete(stemmed);
        }
      }
    }
  }
  return { positive, negated };
}

function cuesInSegment(seg: string): ReadonlyArray<DirCue> {
  const cues: Array<DirCue> = [];
  for (const m of seg.matchAll(increaseDirRe)) {
    cues.push({ dir: 'increase', start: m.index, end: m.index + m[0].length });
  }
  for (const m of seg.matchAll(decreaseDirRe)) {
    cues.push({ dir: 'decrease', start: m.index, end: m.index + m[0].length });
  }
  return cues.toSorted((a, b) => a.start - b.start);
}

function dirClausesOf(
  texts: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): ReadonlyArray<DirClause> {
  const out: Array<DirClause> = [];
  for (const text of texts) {
    for (const seg of text.split(metricClauseSplitRe)) {
      const cues = cuesInSegment(seg);
      if (cues.length === 0) {
        continue;
      }
      const hasInc = cues.some((cue) => cue.dir === 'increase');
      const hasDec = cues.some((cue) => cue.dir === 'decrease');
      if (hasInc !== hasDec) {
        const stripped = seg.replaceAll(increaseDirRe, ' ').replaceAll(decreaseDirRe, ' ');
        out.push({ dir: hasInc ? 'increase' : 'decrease', targets: new Set(tokenize(stripped)) });
        continue;
      }
      const afterTargetsList = cues.map((cue, i) => {
        const nextStart = cues[i + 1]?.start ?? seg.length;
        return new Set(tokenize(seg.slice(cue.end, nextStart)));
      });
      for (let i = 0; i < cues.length; i += 1) {
        const cue = cues[i];
        if (!cue) {
          continue;
        }
        let targets = afterTargetsList[i] ?? new Set<string>();
        const nextCueEmpty = i + 1 < cues.length && (afterTargetsList[i + 1]?.size ?? 0) === 0;
        if (targets.size === 0 || nextCueEmpty) {
          const prevEnd = i === 0 ? 0 : (cues[i - 1]?.end ?? 0);
          const beforeTargets = new Set(tokenize(seg.slice(prevEnd, cue.start)));
          if (targets.size === 0 || beforeTargets.size > 0) {
            targets = beforeTargets;
          }
        }
        out.push({ dir: cue.dir, targets });
      }
    }
  }
  return out;
}

const sharesTarget = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => {
  for (const item of a) {
    if (b.has(item)) {
      return true;
    }
  }
  return false;
};

/** Whether `candidate` binds a direction to the wrong target metric or flips negation polarity. */
export function hasPolarityOrDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): boolean {
  const sourceClauses = dirClausesOf(sources, tokenize);
  for (const cand of dirClausesOf([candidate], tokenize)) {
    const opposite = cand.dir === 'increase' ? 'decrease' : 'increase';
    if (
      cand.targets.size > 0 &&
      sourceClauses.some((src) => src.dir === opposite && sharesTarget(cand.targets, src.targets))
    ) {
      return true;
    }
    const hasSame = sourceClauses.some(
      (src) =>
        src.dir === cand.dir &&
        (cand.targets.size === 0 || sharesTarget(cand.targets, src.targets)),
    );
    if (!hasSame) {
      return true;
    }
  }
  const candPol = polarityStemsOf([candidate], tokenize);
  const srcPol = polarityStemsOf(sources, tokenize);
  for (const token of candPol.positive) {
    if (srcPol.negated.has(token) && !srcPol.positive.has(token)) {
      return true;
    }
  }
  for (const token of candPol.negated) {
    if (srcPol.positive.has(token) && !srcPol.negated.has(token)) {
      return true;
    }
  }
  return false;
}
