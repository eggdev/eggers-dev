import {
  clauseOccurrencesOf,
  isQualifierStem,
  isShortOrPeriodQualifier,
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
const finiteClauseVerbRe =
  /\b(?:is|are|was|were|be|been|being|am|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must|became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;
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

function mergeChatNonQualifiers(resolved: StemSet, base: StemSet, fallback?: StemSet): StemSet {
  if (resolved.size === 0 || ![...resolved].every(isShortOrPeriodQualifier)) {
    return resolved;
  }
  const srcBase = [...base].some((s) => !isShortOrPeriodQualifier(s)) ? base : (fallback ?? base);
  const nouns = [...srcBase].filter((s) => !isShortOrPeriodQualifier(s));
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
    const order =
      occIdx > 0
        ? [sentenceSubjects, carry, intra, nextStems, fallback, prevSentenceSubjects]
        : [carry, intra, nextStems, fallback, sentenceSubjects, prevSentenceSubjects];
    resolved = order.find((s) => s && s.size > 0) ?? prevSentenceSubjects;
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
  const merged = mergeChatNonQualifiers(
    resolved,
    carry.size > 0 ? carry : sentenceSubjects,
    prevSentenceSubjects,
  );
  return expandChatQualified(merged, carry, sentenceSubjects, prevSentenceSubjects);
}

type ChatParsedPart = {
  readonly clause: string;
  readonly sep: string;
  readonly occs: ReadonlyArray<ChatOccurrence>;
  readonly stems: StemSet;
};

function unionStems(a: StemSet, b: StemSet): StemSet {
  if (b.size === 0) {
    return a;
  }
  return a.size === 0 ? b : new Set([...a, ...b]);
}

function chatTrailingModifierStems(
  part: ChatParsedPart,
  nextNonEmpty: ChatParsedPart | undefined,
  qualOnly: boolean,
): StemSet {
  if ((part.occs.length > 0 && !qualOnly) || actionVerbRe.test(part.clause)) {
    return new Set();
  }
  const parenSep = /[([]/u.test(part.sep);
  const commaOrDashSep =
    /^(?:,|–|—|-|--|:|\/)$/u.test(part.sep) &&
    (frontedPrepClauseRe.test(part.clause) ||
      qualOnly ||
      (part.stems.size > 0 && part.stems.size <= 3 && !finiteClauseVerbRe.test(part.clause))) &&
    (!nextNonEmpty || !/^[,:]$/u.test(nextNonEmpty.sep));
  if (!parenSep && !commaOrDashSep) {
    return new Set();
  }
  if (!qualOnly) {
    return part.stems;
  }
  return new Set([
    ...part.stems,
    ...part.occs.flatMap((occ) => (occ.qualifier ? [occ.qualifier] : [])),
  ]);
}

function applyChatTrailingTail(
  parsed: ReadonlyArray<ChatParsedPart>,
  idx: number,
  prevHadOccs: boolean,
  out: Array<ChatOccurrence>,
): { readonly qualOnly: boolean; readonly absorbed: boolean } {
  const part = parsed[idx];
  const qualOnly =
    part !== undefined && part.occs.length > 0 && part.occs.every((o) => o.qualifier !== undefined);
  if (!part || !prevHadOccs || out.length === 0) {
    return { qualOnly, absorbed: false };
  }
  const nextNonEmpty = parsed
    .slice(idx + 1)
    .find((next) => next.occs.length > 0 || next.stems.size > 0 || next.clause.trim() !== '');
  const extra = chatTrailingModifierStems(part, nextNonEmpty, qualOnly);
  const last = extra.size > 0 ? out.at(-1) : undefined;
  if (!last) {
    return { qualOnly, absorbed: false };
  }
  out[out.length - 1] = { ...last, tailStems: unionStems(last.tailStems, extra) };
  return { qualOnly, absorbed: true };
}

function chatSentenceOccurrencesOf(sentence: string, prevSentenceSubjects: StemSet) {
  const rawParts = sentence.split(clauseSplitRe);
  const parsed: Array<ChatParsedPart> = rawParts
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
  let prevHadOccs = false;
  const out: Array<ChatOccurrence> = [];
  for (const [i, part] of parsed.entries()) {
    const { qualOnly, absorbed } = applyChatTrailingTail(parsed, i, prevHadOccs, out);
    if (part.occs.length === 0) {
      prevHadOccs = false;
      if (!absorbed) {
        carry = new Set([...carry, ...part.stems]);
        carryIsPrep ||= frontedPrepClauseRe.test(part.clause) && !actionVerbRe.test(part.clause);
        sentenceSubjects = part.stems.size > 0 ? carry : sentenceSubjects;
      }
      continue;
    }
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
      if (!absorbed) {
        if (occ.qualifier !== undefined) {
          sentenceSubjects = new Set([...resolved, occ.qualifier]);
          yearCarry = qualOnly ? new Set([...yearCarry, occ.qualifier]) : yearCarry;
        } else if (resolved.size > 0) {
          sentenceSubjects = resolved;
          carry = new Set();
          carryIsPrep = false;
        }
      }
      out.push(resolved === occ.subjectStems ? occ : { ...occ, subjectStems: resolved });
    }
    prevHadOccs = !absorbed;
    if (!qualOnly) {
      carry = new Set();
      carryIsPrep = false;
      yearCarry = new Set();
    }
  }
  const trailing = carry.size > 0 ? carry : sentenceSubjects;
  return { occs: out, nextPrev: trailing.size > 0 ? trailing : prevSentenceSubjects };
}

function numberOccurrencesOf(text: string): ReadonlyArray<ChatOccurrence> {
  let prev: StemSet = new Set();
  return stripListBullets(text)
    .split(sentenceSplitRe)
    .flatMap((sentence) => {
      const result = chatSentenceOccurrencesOf(sentence, prev);
      prev = result.nextPrev;
      return result.occs;
    });
}

type StemScan = {
  readonly failed: boolean;
  readonly shared: boolean;
  readonly unbacked: boolean;
};

function scanCandStems(stems: StemSet, srcAll: StemSet, otherNumSubjects: StemSet): StemScan {
  let shared = false;
  let unbacked = false;
  for (const item of stems) {
    if (srcAll.has(item)) {
      shared = true;
    } else if (otherNumSubjects.has(item)) {
      return { failed: true, shared: false, unbacked: false };
    } else {
      unbacked = true;
    }
  }
  return { failed: false, shared, unbacked };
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
  const candAll = unionStems(cand.subjectStems, cand.tailStems);
  const srcAll = unionStems(src.subjectStems, src.tailStems);
  if (candAll.size === 0) {
    return srcAll.size === 0;
  }
  if (srcAll.size === 0) {
    return cand.tailStems.size === 0 && ![...candAll].some((item) => otherNumSubjects.has(item));
  }
  const core = scanCandStems(cand.subjectStems, srcAll, otherNumSubjects);
  const tail = core.failed ? core : scanCandStems(cand.tailStems, srcAll, otherNumSubjects);
  if (tail.failed) {
    return false;
  }
  const shared = core.shared || tail.shared;
  const unbacked = core.unbacked || tail.unbacked;
  return shared && (!unbacked || [...srcAll].every((s) => candAll.has(s)));
}

/** Whether `candidate` binds any number to the wrong sign, unit, relation, or subject in `sources`. */
export function hasChatMetricMismatch(candidate: string, sources: ReadonlyArray<string>): boolean {
  const sourceOccs = sources.flatMap(numberOccurrencesOf);
  const otherNumSubjects = new Set(
    sourceOccs.flatMap((src) => [...src.subjectStems, ...src.tailStems]),
  );
  return numberOccurrencesOf(candidate).some(
    (cand) => !sourceOccs.some((src) => matchesChatOccurrence(cand, src, otherNumSubjects)),
  );
}
