/**
 * Pure clause-scoped directional metric binding and negation-polarity guards
 * for interview prep and role-problem validation.
 */

const metricClauseSplitRe =
  /[.!?;,\n–—]+|\b(?:and|but|however|though|although|while|whereas|yet|then)\b/iu;
const metricNegationSplitRe =
  /[.!?;,\n–—]+|\b(?:but|however|though|although|while|whereas|yet)\b|\band\s+(?=(?:i|we|my|our|also|still|instead|only)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|don['’]t|do\s+not|never)\b)/iu;
const negationCueRe =
  /\b(?:no|not|never|neither|nor|without|zero|avoid(?:s|ed|ing)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed)?|skip(?:s|ped)?|oppose(?:s|d)?|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\b/iu;
const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

export const decreaseDirRe =
  /\b(?:cut|cuts|cutting|reduce|reduced|reduces|reducing|reduction|lower|lowered|lowers|lowering|drop|dropped|drops|dropping|decrease|decreased|decreases|decreasing|shrink|shrank|shrunk|minimize|minimized|minimizing|eliminate|eliminated|eliminating|slash|slashed|slashing|halve|halved|fell|fall|faster|shorter|smaller)\b/giu;
export const increaseDirRe =
  /\b(?:increase|increased|increases|increasing|raise|raised|raises|raising|grow|grew|grown|growing|growth|boost|boosted|boosting|expand|expanded|expanding|maximize|maximized|maximizing|rise|rose|risen|spike|spiked|spiking|double|doubled|triple|tripled|slower|longer|larger)\b/giu;

type DirClause = {
  readonly dir: 'increase' | 'decrease';
  readonly targets: ReadonlySet<string>;
};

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
        if (negationCueRe.test(seg.slice(0, match.index))) {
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

function dirClausesOf(
  texts: ReadonlyArray<string>,
  tokenize: (text: string) => ReadonlyArray<string>,
): ReadonlyArray<DirClause> {
  const out: Array<DirClause> = [];
  for (const text of texts) {
    for (const seg of text.split(metricClauseSplitRe)) {
      const hasInc = new RegExp(increaseDirRe.source, 'iu').test(seg);
      const hasDec = new RegExp(decreaseDirRe.source, 'iu').test(seg);
      if (hasInc === hasDec) {
        continue;
      }
      const stripped = seg.replaceAll(increaseDirRe, ' ').replaceAll(decreaseDirRe, ' ');
      const targets = new Set(tokenize(stripped));
      out.push({ dir: hasInc ? 'increase' : 'decrease', targets });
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
