import * as Dates from '@/src/proposals/testing/resume-workbench-date-grounding';
import * as Words from '@/src/proposals/testing/resume-workbench-language';
import * as Roles from '@/src/proposals/testing/resume-workbench-role-grounding';
import * as Verbs from '@/src/proposals/testing/resume-workbench-verb-grounding';

const relationalPrepSource =
  'across|into|from|for|with|by|on|in|at|to|of|during|after|before|through|via|between|among';
const relationalPrepGlobalPattern = new RegExp(`(?<!-)\\b(${relationalPrepSource})\\b(?!-)`, 'giu');
const clauseSplitPattern = new RegExp(
  `(?<!\\bKFM|\\bBros)[.!?;()–—]+|\\b(?:but|so|while|because)\\b|\\b(?=instead\\s+of\\b|rather\\s+than\\b|without\\b)|,\\s*(?=(?:${Words.actionVerbSource})\\b)|\\b(?:and|or)\\s+(?=(?:${Words.actionVerbSource})\\b)`,
  'giu',
);
const prepObjectStopPattern = new RegExp(
  `[.!?;()–—]|(?<!-)\\b(?:${relationalPrepSource}|without|under|below|within|over|above|instead|rather|while|so|that|which|where|when|because|was|were|is|are|be|been|being|has|have|had|${Words.clauseVerbSource})\\b(?!-)`,
  'iu',
);
function canonicalPrepRole(prep: string): string {
  return prep === 'across' || prep === 'for' ? 'scope' : prep;
}

type Span = { readonly start: number; readonly end: number };

type ActionClause = {
  readonly text: string;
  readonly start: number;
  readonly verbs: ReadonlySet<string>;
};

function splitActionClauses(input: string): ReadonlyArray<ActionClause> {
  const rawSpans: Span[] = [];
  let cursor = 0;
  for (const m of input.matchAll(clauseSplitPattern)) {
    const idx = m.index ?? cursor;
    if (idx > cursor) {
      rawSpans.push({ start: cursor, end: idx });
    }
    cursor = idx + m[0].length;
  }
  if (cursor < input.length) {
    rawSpans.push({ start: cursor, end: input.length });
  }
  const clauses = rawSpans.map((sp) => {
    const text = input.slice(sp.start, sp.end);
    const verbs = new Set<string>();
    for (const vm of text.matchAll(Words.actionVerbGlobalPattern)) {
      const vPos = vm.index ?? 0;
      if (!Words.isActionAt(text, vPos)) {
        continue;
      }
      const pol = Words.negatedVerbClausePattern.test(text.slice(0, vPos)) ? 'neg' : 'pos';
      verbs.add(`${pol}:${Roles.wordRoot(vm[0].toLowerCase())}`);
    }
    return { text, start: sp.start, end: sp.end, verbs };
  });
  const frontedRelPrep = new RegExp(`^\\s*(?:${relationalPrepSource})\\b`, 'iu');
  return clauses.map((clause, idx) => {
    const next = clauses[idx + 1];
    if (
      clause.verbs.size === 0 &&
      next !== undefined &&
      next.verbs.size > 0 &&
      frontedRelPrep.test(clause.text) &&
      /^,\s*$/u.test(input.slice(clause.end, next.start))
    ) {
      return { text: clause.text, start: clause.start, verbs: next.verbs };
    }
    return { text: clause.text, start: clause.start, verbs: clause.verbs };
  });
}

function headStemAroundNumber(clauseText: string, start: number, end: number): string {
  const beforeChar = start > 0 ? (clauseText[start - 1] ?? '') : '';
  if (/[A-Za-z]/u.test(beforeChar)) {
    const attached = (clauseText.slice(0, start).match(/[A-Za-z]+$/u)?.[0] ?? '').toLowerCase();
    return attached.slice(0, 4);
  }
  const afterClause =
    clauseText.slice(end).split(Words.phraseBreakPattern)[0]?.split(/\d/u)[0] ?? '';
  const nounWords = (afterClause.match(/[A-Za-z]{2,}/gu) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => !Words.articleWords.has(w));
  const lastWord = nounWords.at(-1);
  if (lastWord !== undefined) {
    return lastWord.slice(0, 4);
  }
  const beforeWords = (
    clauseText.slice(Math.max(0, start - 28), start).match(/[A-Za-z]{3,}/gu) ?? []
  )
    .map((w) => w.toLowerCase())
    .filter((w) => !Words.articleWords.has(w));
  return (beforeWords.at(-1) ?? 'end').slice(0, 4);
}

function governingPrepBefore(
  clauseText: string,
  index: number,
): { readonly prep: string; readonly prepStart: number } | null {
  const prefix = clauseText.slice(0, index);
  let lastVerbEnd = -1;
  for (const vm of prefix.matchAll(Words.actionVerbGlobalPattern)) {
    const vPos = vm.index ?? 0;
    if (Words.isActionAt(prefix, vPos)) {
      lastVerbEnd = vPos + vm[0].length;
    }
  }
  let chosen: { readonly prep: string; readonly prepStart: number } | null = null;
  for (const pm of prefix.matchAll(relationalPrepGlobalPattern)) {
    const pStart = pm.index ?? 0;
    const pLow = pm[0].toLowerCase();
    const prevWord = (prefix.slice(0, pStart).match(/[A-Za-z]+(?=\s*$)/u)?.[0] ?? '').toLowerCase();
    if (
      pStart < lastVerbEnd ||
      (pLow === 'of' && (prevWord === 'instead' || prevWord === 'rather'))
    ) {
      continue;
    }
    chosen = { prep: pLow, prepStart: pStart };
  }
  return chosen;
}

type QuantRelation = {
  readonly key: string;
  readonly role: string;
  readonly verbs: ReadonlySet<string>;
  readonly leftHead: string | undefined;
  readonly raw: string;
};

function extractQuantRelations(
  input: string,
  skipSpans: ReadonlyArray<Span>,
): ReadonlyArray<QuantRelation> {
  const out: QuantRelation[] = [];
  for (const clause of splitActionClauses(input)) {
    for (const m of clause.text.matchAll(Words.comparatorNumberPattern)) {
      const localStart = m.index ?? 0;
      const localEnd = localStart + m[0].length;
      const beforeChar = localStart > 0 ? (clause.text[localStart - 1] ?? '') : '';
      const absStart = clause.start + localStart;
      const absEnd = clause.start + localEnd;
      if (
        /[A-Za-z]/u.test(beforeChar) ||
        skipSpans.some((sp) => absStart >= sp.start && absEnd <= sp.end)
      ) {
        continue;
      }
      const canonical = Words.canonicalizeNumber(m[0]);
      const headStem = headStemAroundNumber(clause.text, localStart, localEnd);
      const govPrep = governingPrepBefore(clause.text, localStart);
      const role = govPrep ? `prep:${canonicalPrepRole(govPrep.prep)}` : 'arg';
      const leftHead = govPrep
        ? Verbs.headRootOfSegment(clause.text.slice(0, govPrep.prepStart), false)
        : undefined;
      const tail =
        clause.text.slice(localEnd).split(Words.phraseBreakPattern)[0]?.split(/\d/u)[0] ?? '';
      const raw = govPrep
        ? `${govPrep.prep} ${m[0].trim()} ${tail.trim()}`.trim()
        : clause.text.trim();
      out.push({ key: `${canonical}|${headStem}`, role, verbs: clause.verbs, leftHead, raw });
    }
  }
  return out;
}

type PrepRelation = {
  readonly key: string;
  readonly verbs: ReadonlySet<string>;
  readonly leftHead: string | undefined;
  readonly modRoots: ReadonlyArray<string>;
  readonly raw: string;
};

function extractPrepRelations(
  input: string,
  skipSpans: ReadonlyArray<Span>,
): ReadonlyArray<PrepRelation> {
  const out: PrepRelation[] = [];
  for (const clause of splitActionClauses(input)) {
    const entities = Dates.extractEntities(clause.text);
    for (const pm of clause.text.matchAll(relationalPrepGlobalPattern)) {
      const pStart = pm.index ?? 0;
      const pEnd = pStart + pm[0].length;
      const absStart = clause.start + pStart;
      const pLow = pm[0].toLowerCase();
      const prevWord = (
        clause.text.slice(0, pStart).match(/[A-Za-z]+(?=\s*$)/u)?.[0] ?? ''
      ).toLowerCase();
      if (
        skipSpans.some((sp) => absStart >= sp.start && absStart < sp.end) ||
        (pLow === 'of' && (prevWord === 'instead' || prevWord === 'rather'))
      ) {
        continue;
      }
      const objSlice = (clause.text.slice(pEnd).split(prepObjectStopPattern)[0] ?? '').trim();
      if (objSlice === '') {
        continue;
      }
      const objStart = pEnd;
      const objEnd = pEnd + objSlice.length;
      if (entities.some((e) => e.start < objEnd && e.end > objStart)) {
        continue;
      }
      const leftHead = Verbs.headRootOfSegment(clause.text.slice(0, pStart), false);
      const prepKey = canonicalPrepRole(pLow);
      for (const seg of objSlice.split(Words.segmentCoordSplit)) {
        const npHead = Verbs.headRootOfSegment(seg, false);
        if (npHead !== undefined) {
          out.push({
            key: `${prepKey}|${npHead}`,
            verbs: clause.verbs,
            leftHead,
            modRoots: Verbs.expandedModifierRoots(seg, true),
            raw: `${pm[0]} ${seg.trim()}`.trim(),
          });
        }
      }
    }
  }
  return out;
}

function sharesVerb(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const v of a) {
    if (b.has(v)) {
      return true;
    }
  }
  return false;
}

export function collectRelationalViolations(
  trimmed: string,
  allowedCorpus: string,
  validDateSpans: ReadonlyArray<Span>,
): ReadonlyArray<string> {
  const out: string[] = [];
  const corpusDateSpans = Dates.validatedDateSpans(allowedCorpus, allowedCorpus);

  const attestedQuant = new Map<string, QuantRelation[]>();
  for (const qr of extractQuantRelations(allowedCorpus, corpusDateSpans)) {
    const list = attestedQuant.get(qr.key) ?? [];
    list.push(qr);
    attestedQuant.set(qr.key, list);
  }
  for (const dqr of extractQuantRelations(trimmed, validDateSpans)) {
    const candidates = attestedQuant.get(dqr.key);
    if (!candidates) {
      continue;
    }
    const matched = candidates.some((att) => {
      if (att.role !== dqr.role) {
        return false;
      }
      if (att.verbs.size === 0) {
        return true;
      }
      if (dqr.verbs.size > 0) {
        return (
          sharesVerb(dqr.verbs, att.verbs) ||
          (dqr.leftHead !== undefined && dqr.leftHead === att.leftHead)
        );
      }
      return dqr.leftHead !== undefined && dqr.leftHead === att.leftHead;
    });
    if (!matched && !out.includes(dqr.raw)) {
      out.push(dqr.raw);
    }
  }

  const attestedPrep = new Map<string, PrepRelation[]>();
  for (const pr of extractPrepRelations(allowedCorpus, corpusDateSpans)) {
    const list = attestedPrep.get(pr.key) ?? [];
    list.push(pr);
    attestedPrep.set(pr.key, list);
  }
  for (const dpr of extractPrepRelations(trimmed, validDateSpans)) {
    const candidates = attestedPrep.get(dpr.key);
    const matched =
      candidates !== undefined &&
      candidates.some((att) => {
        const modsMatch = dpr.modRoots.every((mr) => att.modRoots.includes(mr));
        if (!modsMatch) {
          return false;
        }
        if (att.verbs.size === 0) {
          return true;
        }
        if (dpr.verbs.size > 0) {
          return (
            sharesVerb(dpr.verbs, att.verbs) ||
            (dpr.leftHead !== undefined && dpr.leftHead === att.leftHead)
          );
        }
        return dpr.leftHead !== undefined && dpr.leftHead === att.leftHead;
      });
    if (!matched && !out.includes(dpr.raw)) {
      out.push(dpr.raw);
    }
  }

  return out;
}
