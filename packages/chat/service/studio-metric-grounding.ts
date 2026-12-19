import {
  applyChatEmptyScopePart,
  assignChatGroupId,
  computeChatFrontedFollow,
  updateChatOccScope,
} from '@repo/chat/service/studio-metric-groups';
import {
  clauseOccurrencesOf,
  isQualifierStem,
  isShortOrPeriodQualifier,
  subjectStemsOf,
} from '@repo/chat/service/studio-metric-lex';
import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import { hasIncompatibleChatClaimGroup } from '@repo/chat/service/studio-metric-match';
import { signOf, stripListBullets } from '@repo/chat/service/studio-metric-rel';
import {
  applyChatTrailingTail,
  isChatMetricContinuation,
  propagateChatContinuationTail,
  unionChatStems,
} from '@repo/chat/service/studio-metric-tails';
import type {
  ChatParsedPart,
  ChatScopeState,
  GroupedChatOccurrence,
  MutableGroupedChatOccurrence,
} from '@repo/chat/service/studio-metric-tails';
import { chatFrontedSepRe } from '@repo/chat/service/studio-metric-verbs';
import { splitChatDelimKeepingAdverbialYet } from '@repo/chat/service/studio-polarity-frame';

/**
 * Sentence-level qualifier resolution and clause-scoped metric-to-subject
 * verification for Studio chat fact additions, corrections, and profile updates.
 */

const clauseSplitRe =
  /([•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎…\u2012\u2015\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF]+|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?:={4,}|-{2,}>?|<-{2,}>?|<-+>|->|=>|>{2,}|<{2,}|≫{2,}|≪{2,}|&{2,})(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?!\++(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|<\/[a-z])(?:[<>+*/^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]|(?<!\d)%)[<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])=(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<!\s)\s+(?:=|\/{2,}|[#@^\\_]+|\++|\*+)\s+(?!\s|[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)|[>≫≪~≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬](?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|<(?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d))|>|\/?[a-z])|(?<!\?)\?+(?![?=])|(?<!!)!+(?![!=])|[;–—\n]+|[()[\]]+|(?<!\d)[.,]+|(?<=\d)[.,]+(?!\d)|(?<![\d:]):+(?![:=])|(?<=\d):+(?![\d:=])|(?<!\|)\|+(?![|=])|(?:(?![°©®™¦\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}){1,64}|(?:(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≢≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{Sm}){1,64}|(?<!\s)\s+&(?!&|=)\s+|(?<!\s)(?:\s+\/(?!=)\s*|\/(?:\s+|(?=[([])))|(?<=[)\]])\/\s*|(?:^|(?<=\s))-(?!\s*[\d$€£¥])\s*|(?<!\s)\s*-(?!\s*[\d$€£¥])(?=\s|$|[.,;:!?])|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|whenever|where|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b)/giu;
const sentenceSplitRe =
  /(?<!\d)(?:(?<![([] {0,3})\.(?!\d)|\.(?!\d)(?! {0,3}[)\]]))|\n|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?:(?<![([] {0,3})[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?! {0,3}[)\]]))/u;
const prefixBeforeFirstNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';

/** Extracts signed numeric tokens from chat text while leaving binary ranges unsigned. */
export const chatNumbersIn = (text: string): ReadonlyArray<string> => {
  const clean = stripListBullets(text);
  const ms = [...clean.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)];
  return ms.map(
    (m, i) =>
      `${signOf(clean, m.index, i > 0 ? (ms[i - 1]?.index ?? 0) : 0)[0] === '-' ? '-' : ''}${m[0].replaceAll(',', '')}`,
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

function nextChatIntraStems(
  occs: ReadonlyArray<ChatOccurrence>,
  cur: { i: number },
  idx: number,
): StemSet | undefined {
  if (cur.i <= idx) {
    cur.i = idx + 1;
  }
  while (cur.i < occs.length && occs[cur.i]?.subjectStems.size === 0) {
    cur.i += 1;
  }
  return occs[cur.i]?.subjectStems;
}

function resolveChatOccStems(params: {
  readonly occ: ChatOccurrence;
  readonly occIdx: number;
  readonly occs: ReadonlyArray<ChatOccurrence>;
  readonly intra: StemSet | undefined;
  readonly sep: string;
  readonly clauseStems: StemSet;
  readonly nextStems: StemSet;
  readonly carry: StemSet;
  readonly carryIsPrep: boolean;
  readonly yearCarry: StemSet;
  readonly sentenceSubjects: StemSet;
  readonly prevSentenceSubjects: StemSet;
}): StemSet {
  const { occ, occIdx, occs, intra, sep, clauseStems, nextStems, carry, carryIsPrep, yearCarry } =
    params;
  const { sentenceSubjects, prevSentenceSubjects } = params;
  let resolved: StemSet = occ.subjectStems;
  if (
    resolved.size > 0 &&
    occIdx === 0 &&
    carryIsPrep &&
    chatFrontedSepRe.test(sep) &&
    carry.size > 0
  ) {
    resolved = new Set([...carry, ...resolved]);
  } else if (resolved.size === 0) {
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
  if (yearCarry.size > 0 && chatFrontedSepRe.test(sep) && ![...resolved].some(isQualifierStem)) {
    resolved = new Set([...resolved, ...yearCarry]);
  }
  const merged = mergeChatNonQualifiers(
    resolved,
    carry.size > 0 ? carry : sentenceSubjects,
    prevSentenceSubjects,
  );
  return expandChatQualified(merged, carry, sentenceSubjects, prevSentenceSubjects);
}

function pushResolvedChatOcc(
  state: ChatScopeState,
  occ: ChatOccurrence,
  resolved: StemSet,
  qualOnly: boolean,
  absorbed: boolean,
  groupId: number,
  out: Array<MutableGroupedChatOccurrence>,
): void {
  if (!absorbed) {
    if (occ.qualifier !== undefined) {
      state.sentenceSubjects = new Set([...resolved, occ.qualifier]);
      if (qualOnly) {
        state.yearCarry.add(occ.qualifier);
      }
    } else if (resolved.size > 0) {
      state.sentenceSubjects = resolved;
      state.carry = new Set();
      state.carrySealed = false;
      state.carryIsPrep = false;
    }
  }
  if (resolved === state.carry) {
    state.carrySealed = true;
  }
  const nextTail =
    state.activeScope.size > 0 && occ.qualifier === undefined
      ? unionChatStems(occ.tailStems, state.activeScope)
      : occ.tailStems;
  out.push({ ...occ, subjectStems: resolved, tailStems: new Set(nextTail), groupId });
}

function parseChatSentence(sentence: string): Array<ChatParsedPart> {
  const rawParts = splitChatDelimKeepingAdverbialYet(sentence, clauseSplitRe);
  return rawParts
    .filter((_, idx) => idx % 2 === 0)
    .map((clause, p) => ({
      clause,
      sep: p > 0 ? (rawParts[p * 2 - 1] ?? '').trim() : '',
      occs: clauseOccurrencesOf(clause),
      stems: subjectStemsOf(clause),
    }));
}

function finishChatPart(
  state: ChatScopeState,
  out: ReadonlyArray<MutableGroupedChatOccurrence>,
  part: ChatParsedPart,
  clauseStart: number,
  qualOnly: boolean,
  absorbed: boolean,
  cont: boolean,
): void {
  state.prevHadOccs = absorbed || !qualOnly;
  if (!absorbed && !qualOnly) {
    if (cont && state.prevClauseStart >= 0) {
      propagateChatContinuationTail(
        out,
        state.prevClauseStart,
        clauseStart,
        subjectStemsOf(prefixBeforeFirstNum(part.clause)),
      );
    } else {
      state.prevClauseStart = out.length > clauseStart ? clauseStart : -1;
    }
  }
  if (!qualOnly) {
    state.carry = new Set();
    state.carrySealed = false;
    state.carryIsPrep = false;
    state.yearCarry = new Set();
  }
}

function chatSentenceOccurrencesOf(
  sentence: string,
  prevSentenceSubjects: StemSet,
  groupSeq: { next: number },
) {
  const parsed = parseChatSentence(sentence);
  const state: ChatScopeState = {
    carry: new Set(),
    carrySealed: false,
    carryIsPrep: false,
    yearCarry: new Set(),
    activeScope: new Set(),
    scopePending: false,
    sentenceSubjects: new Set(),
    prevHadOccs: false,
    prevClauseStart: -1,
    curGroupId: -1,
    frontedGroupId: -1,
    frontedSepSeen: false,
    chainClauseStart: -1,
    chainUntil: [-1, -1],
    chainVal: [false, false],
  };
  const frontedFollow = computeChatFrontedFollow(parsed);
  const out: Array<MutableGroupedChatOccurrence> = [];
  for (const [i, part] of parsed.entries()) {
    const { qualOnly, absorbed } = applyChatTrailingTail(parsed, i, state, out);
    const nextFronted = frontedFollow[i] ?? false;
    if (part.occs.length === 0) {
      applyChatEmptyScopePart(state, part, i, nextFronted, absorbed, parsed[i + 1]?.sep ?? '');
      continue;
    }
    const frontedOcc = updateChatOccScope(state, part, i, nextFronted, absorbed, qualOnly);
    const nextPart = parsed[i + 1];
    const nextStems =
      qualOnly && nextPart && chatFrontedSepRe.test(nextPart.sep)
        ? nextPart.stems
        : new Set<string>();
    const cont =
      !absorbed &&
      !qualOnly &&
      isChatMetricContinuation(part, state.prevHadOccs, out, state.prevClauseStart);
    const groupId = assignChatGroupId(
      state,
      part.sep,
      absorbed,
      qualOnly,
      cont,
      frontedOcc,
      groupSeq,
    );
    const clauseStart = out.length;
    const intraCur = { i: 0 };
    for (const [occIdx, occ] of part.occs.entries()) {
      const intra =
        occ.subjectStems.size === 0 ? nextChatIntraStems(part.occs, intraCur, occIdx) : undefined;
      const resolved = resolveChatOccStems({
        occ,
        occIdx,
        occs: part.occs,
        intra,
        sep: part.sep,
        clauseStems: part.stems,
        nextStems,
        carry: state.carry,
        carryIsPrep: state.carryIsPrep,
        yearCarry: state.yearCarry,
        sentenceSubjects: state.sentenceSubjects,
        prevSentenceSubjects,
      });
      pushResolvedChatOcc(state, occ, resolved, qualOnly, absorbed, groupId, out);
    }
    finishChatPart(state, out, part, clauseStart, qualOnly, absorbed, cont);
  }
  const trailing = state.carry.size > 0 ? state.carry : state.sentenceSubjects;
  return { occs: out, nextPrev: trailing.size > 0 ? trailing : prevSentenceSubjects };
}

function numberOccurrencesOf(
  text: string,
  groupSeq: { next: number },
): ReadonlyArray<GroupedChatOccurrence> {
  let prev: StemSet = new Set();
  return stripListBullets(text)
    .replaceAll(/(?<!\d)\.{2,}(?!\d)/gu, '…')
    .split(sentenceSplitRe)
    .flatMap((sentence) => {
      const result = chatSentenceOccurrencesOf(sentence, prev, groupSeq);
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

const boundRels = new Set(
  'under over at-most at-least approx-under approx-over approx-at-most approx-at-least not-equal approx plus-minus within'.split(
    ' ',
  ),
);
const relMatches = (c: string, s: string): boolean =>
  (c === '' && !boundRels.has(s)) ||
  c === s ||
  (c === 'at' && s === 'to') ||
  (c === 'equal' && s === '');

function matchesChatOccurrence(
  cand: ChatOccurrence,
  src: ChatOccurrence,
  otherNumSubjects: StemSet,
): boolean {
  if (cand.digits !== src.digits || (cand.plus && !src.plus) || !relMatches(cand.rel, src.rel)) {
    return false;
  }
  const srcUnits = new Set([...src.aliasPairs, ...src.nounPairs]);
  if (
    cand.aliasPairs.some((p) => !srcUnits.has(p)) ||
    (cand.nounPairs.length > 0 && !cand.nounPairs.some((p) => srcUnits.has(p)))
  ) {
    return false;
  }
  const candAll = unionChatStems(cand.subjectStems, cand.tailStems);
  const srcAll = unionChatStems(src.subjectStems, src.tailStems);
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
  const candOccs = numberOccurrencesOf(candidate, { next: 0 });
  if (candOccs.length === 0) {
    return false;
  }
  const srcSeq = { next: 0 };
  const sourceOccs = sources.flatMap((src) => numberOccurrencesOf(src, srcSeq));
  const otherNumSubjects = new Set(
    sourceOccs.flatMap((src) => [...src.subjectStems, ...src.tailStems]),
  );
  return hasIncompatibleChatClaimGroup(candOccs, sourceOccs, otherNumSubjects, (cand, src) =>
    matchesChatOccurrence(cand, src, otherNumSubjects),
  );
}
