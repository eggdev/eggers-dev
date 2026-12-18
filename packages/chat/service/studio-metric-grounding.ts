import {
  clauseOccurrencesOf,
  isQualifierStem,
  signOf,
  stripListBullets,
  subjectStemsOf,
} from '@repo/chat/service/studio-metric-lex';
import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';

/**
 * Sentence-level qualifier resolution and clause-scoped metric-to-subject
 * verification for Studio chat fact additions, corrections, and profile updates.
 */

const clauseSplitRe =
  /((?:(?<!\d)[.,:]|[.,:](?!\d)|[!?;–—()[\]\n]|--)+|\s+[&|]\s+|\s+\+\s+(?![\d$€£¥])|\s+\/\s+|(?:^|(?<=\s))-(?!\s*[\d$€£¥])\s*|\s*-(?!\s*[\d$€£¥])(?=\s|$|[.,;:!?])|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|as|because|since|when|whenever|where|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b)/iu;
const sentenceSplitRe = /(?:(?<!\d)\.(?!\d)|[!\n?])+/u;
const frontedPrepClauseRe = /^\s*(?:in|for|at|during|across|within|on|from|under|over)\b/iu;
const actionVerbRe =
  /\b(?:cut(?:s|ting)?|reduc(?:e|ed|es|ing)|lower(?:ed|s|ing)?|drop(?:ped|s|ping)?|decreas(?:e|ed|es|ing)|increas(?:e|ed|es|ing)|rais(?:e|ed|es|ing)|achiev(?:e|ed|es|ing)|sav(?:e|ed|es|ing)|improv(?:e|ed|es|ing)|built|build(?:s|ing)?|ship(?:ped|s|ping)?)\b/iu;

/** Extracts signed numeric tokens from chat text while leaving binary ranges unsigned. */
export const chatNumbersIn = (text: string): ReadonlyArray<string> => {
  const clean = stripListBullets(text);
  return [...clean.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)].map(
    (m) => `${signOf(clean, m.index)[0] === '-' ? '-' : ''}${m[0].replaceAll(',', '')}`,
  );
};

type StemSet = ReadonlySet<string>;
const isStrictSubsetOf = (sub: StemSet, sup: StemSet): boolean =>
  sub.size > 0 && sup.size > sub.size && [...sub].every((s) => sup.has(s));

function expandChatQualified(res: StemSet, carry: StemSet, sent: StemSet, prev: StemSet): StemSet {
  if (isStrictSubsetOf(res, carry)) {
    return carry;
  }
  if (carry.size > 0 || sent.size > 0) {
    return res;
  }
  if (isStrictSubsetOf(res, prev)) {
    return prev;
  }
  if (
    res.size > 0 &&
    prev.size > 0 &&
    [...prev].every(isQualifierStem) &&
    ![...res].some(isQualifierStem)
  ) {
    return new Set([...prev, ...res]);
  }
  return res;
}

function mergeChatNonQualifiers(resolved: StemSet, base: StemSet): StemSet {
  if (resolved.size === 0 || ![...resolved].every(isQualifierStem)) {
    return resolved;
  }
  const nouns = [...base].filter((s) => !isQualifierStem(s));
  return nouns.length > 0 ? new Set([...nouns, ...resolved]) : resolved;
}

function resolveChatOccStems(params: {
  readonly occ: ChatOccurrence;
  readonly occIdx: number;
  readonly occs: ReadonlyArray<ChatOccurrence>;
  readonly sep: string;
  readonly clauseStems: StemSet;
  readonly nextStems: StemSet;
  readonly carry: StemSet;
  readonly carryIsPrep: boolean;
  readonly yearCarry: StemSet;
  readonly sentenceSubjects: StemSet;
  readonly prevSentenceSubjects: StemSet;
}): StemSet {
  const { occ, occIdx, occs, sep, clauseStems, nextStems, carry, carryIsPrep, yearCarry } = params;
  const { sentenceSubjects, prevSentenceSubjects } = params;
  let resolved: StemSet = occ.subjectStems;
  if (resolved.size > 0 && occIdx === 0 && carryIsPrep && /^[,:]$/u.test(sep) && carry.size > 0) {
    resolved = new Set([...carry, ...resolved]);
  } else if (resolved.size === 0) {
    const intra = occs.slice(occIdx + 1).find((x) => x.subjectStems.size > 0)?.subjectStems;
    const fallback = occs.length === 1 ? clauseStems : undefined;
    resolved =
      [resolved, carry, intra, nextStems, fallback, sentenceSubjects, prevSentenceSubjects].find(
        (s) => s && s.size > 0,
      ) ?? prevSentenceSubjects;
  }
  if (occ.qualifier !== undefined) {
    if (!resolved.has(occ.qualifier)) {
      return resolved;
    }
    const next = new Set(resolved);
    next.delete(occ.qualifier);
    return next;
  }
  if (yearCarry.size > 0 && /^[,:]$/u.test(sep) && ![...resolved].some(isQualifierStem)) {
    resolved = new Set([...resolved, ...yearCarry]);
  }
  const merged = mergeChatNonQualifiers(resolved, carry.size > 0 ? carry : sentenceSubjects);
  return expandChatQualified(merged, carry, sentenceSubjects, prevSentenceSubjects);
}

function numberOccurrencesOf(text: string): ReadonlyArray<ChatOccurrence> {
  const out: Array<ChatOccurrence> = [];
  let prevSentenceSubjects: StemSet = new Set();
  for (const sentence of stripListBullets(text).split(sentenceSplitRe)) {
    const rawParts = sentence.split(clauseSplitRe);
    const parsed = rawParts
      .filter((_, idx) => idx % 2 === 0)
      .map((clause, p) => ({
        clause,
        sep: p > 0 ? (rawParts[p * 2 - 1] ?? '').trim() : '',
        occs: clauseOccurrencesOf(clause),
        stems: subjectStemsOf(clause),
      }));
    let carry = new Set<string>();
    let carryIsPrep = false;
    let yearCarry = new Set<string>();
    let sentenceSubjects: StemSet = new Set();
    for (const [i, part] of parsed.entries()) {
      if (part.occs.length === 0) {
        carry = new Set([...carry, ...part.stems]);
        carryIsPrep ||= frontedPrepClauseRe.test(part.clause) && !actionVerbRe.test(part.clause);
        sentenceSubjects = part.stems.size > 0 ? carry : sentenceSubjects;
        continue;
      }
      const qualOnly = part.occs.every((o) => o.qualifier !== undefined);
      const nextPart = parsed[i + 1];
      const nextStems =
        qualOnly && nextPart && /^[,:]$/u.test(nextPart.sep) ? nextPart.stems : new Set<string>();
      for (const [occIdx, occ] of part.occs.entries()) {
        const resolved = resolveChatOccStems({
          occ,
          occIdx,
          occs: part.occs,
          sep: part.sep,
          clauseStems: part.stems,
          nextStems,
          carry,
          carryIsPrep,
          yearCarry,
          sentenceSubjects,
          prevSentenceSubjects,
        });
        if (occ.qualifier !== undefined) {
          sentenceSubjects = new Set([...resolved, occ.qualifier]);
          if (qualOnly) {
            yearCarry.add(occ.qualifier);
          }
        } else if (resolved.size > 0) {
          sentenceSubjects = resolved;
          carry = new Set();
          carryIsPrep = false;
        }
        out.push(resolved === occ.subjectStems ? occ : { ...occ, subjectStems: resolved });
      }
      if (!qualOnly) {
        carry = new Set();
        carryIsPrep = false;
        yearCarry = new Set();
      }
    }
    const trailing = carry.size > 0 ? carry : sentenceSubjects;
    if (trailing.size > 0) {
      prevSentenceSubjects = trailing;
    }
  }
  return out;
}

function matchesChatOccurrence(
  cand: ChatOccurrence,
  src: ChatOccurrence,
  otherNumSubjects: StemSet,
): boolean {
  if (
    cand.digits !== src.digits ||
    (cand.plus && !src.plus) ||
    (cand.rel !== '' && cand.rel !== src.rel)
  ) {
    return false;
  }
  const srcUnits = new Set([...src.aliasPairs, ...src.nounPairs]);
  if (
    cand.aliasPairs.some((p) => !srcUnits.has(p)) ||
    (cand.nounPairs.length > 0 && !cand.nounPairs.some((p) => srcUnits.has(p)))
  ) {
    return false;
  }
  if (cand.subjectStems.size === 0) {
    return src.subjectStems.size === 0;
  }
  if (src.subjectStems.size === 0) {
    return ![...cand.subjectStems].some((item) => otherNumSubjects.has(item));
  }
  let shared = false;
  for (const item of cand.subjectStems) {
    if (src.subjectStems.has(item)) {
      shared = true;
    } else if (otherNumSubjects.has(item)) {
      return false;
    }
  }
  return shared;
}

/** Whether `candidate` binds any number to the wrong sign, unit, relation, or subject in `sources`. */
export function hasChatMetricMismatch(candidate: string, sources: ReadonlyArray<string>): boolean {
  const sourceOccs = sources.flatMap(numberOccurrencesOf);
  const otherNumSubjects = new Set(sourceOccs.flatMap((src) => [...src.subjectStems]));
  return numberOccurrencesOf(candidate).some(
    (cand) => !sourceOccs.some((src) => matchesChatOccurrence(cand, src, otherNumSubjects)),
  );
}
