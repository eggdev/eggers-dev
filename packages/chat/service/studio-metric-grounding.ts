import * as StudioMetricGroups from '@repo/chat/service/studio-metric-groups';
import * as StudioMetricLex from '@repo/chat/service/studio-metric-lex';
import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import { hasIncompatibleChatClaimGroup } from '@repo/chat/service/studio-metric-match';
import * as StudioMetricParen from '@repo/chat/service/studio-metric-paren';
import * as StudioMetricRel from '@repo/chat/service/studio-metric-rel';
import type { ChatExtraPairCache, ChatStemScan } from '@repo/chat/service/studio-metric-rel';
import * as StudioMetricTails from '@repo/chat/service/studio-metric-tails';
import type {
  ChatParsedPart,
  ChatScopeState,
  GroupedChatOccurrence,
  MutableGroupedChatOccurrence,
} from '@repo/chat/service/studio-metric-tails';
import * as StudioMetricVerbs from '@repo/chat/service/studio-metric-verbs';
import * as StudioPolarityFrame from '@repo/chat/service/studio-polarity-frame';

/**
 * Sentence-level qualifier resolution and clause-scoped metric-to-subject
 * verification for Studio chat fact additions, corrections, and profile updates.
 */

const clauseSplitRe =
  /([•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎…\u2012\u2015\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF]+|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?:={4,}|-{2,}>?|<-{2,}>?|<-+>|->|=>|>{2,}|<{2,}|≫{2,}|≪{2,}|&{2,})(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?:(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|(?<=\d%))(?!\++(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|[?!]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])|<\/[a-z])(?:[<>+*/^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]|(?<!\d)%)[<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-]+(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])=(?![<>+*/%^&|~!?@#\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-])(?!\s*(?:(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|(?<!\s)\s+(?:=|\/{2,}|[#@^\\_]+|\++|\*+)\s+(?!\s|[\d$€£¥]|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)|[>≫≪~≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬](?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d)))|<(?!\s*(?:=|(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost|circa|(?:an\s+)?estimated(?:\s+(?:at|to\s+be))?)\s+|[~≈∼≃≅]\s*){0,6}(?:(?:negative|minus)\s+)?(?:\d|[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?\d))|>|\/?[a-z])|(?<!\?)\?+(?![?=])|(?<!!)!+(?![!=])|[;–—\n]+|[()[\]]+|(?<!\d)[.,]+|(?<=\d)[.,]+(?!\d)|(?<![\d:]):+(?![:=])|(?<=\d):+(?![\d:=])|(?<!\|)\|+(?![|=])|(?:(?![°©®™¦\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}){1,64}|(?:(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≢≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{Sm}){1,64}|(?<!\s)\s+&(?!&|=)\s+|(?<!\s)(?:\s+\/(?!=)\s*|\/(?:\s+|(?=[([])))|(?<=[)\]])\/\s*|(?:^|(?<=\s))-(?!\s*[\d$€£¥])\s*|(?<!\s)\s*-(?!\s*[\d$€£¥])(?=\s|$|[.,;:!?])|\b(?:and|or|nor|but|however|though|although|while|whilst|whereas|yet|then|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|instead\s+of|rather\s+than|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|as|because|since|when|whenever|where|after|before|until|once|so|despite|alongside|plus|versus|vs|besides|except|also|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)\b)/giu;
const prefixBeforeFirstNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';

/** Extracts signed numeric tokens from chat text while leaving binary ranges unsigned. */
export const chatNumbersIn = (text: string): ReadonlyArray<string> => {
  const clean = StudioMetricRel.stripListBullets(text);
  const ms = [...clean.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)];
  return ms.map(
    (m, i) =>
      `${StudioMetricRel.signOf(clean, m.index, i > 0 ? (ms[i - 1]?.index ?? 0) : 0)[0] === '-' ? '-' : ''}${m[0].replaceAll(',', '')}`,
  );
};

type StemSet = ReadonlySet<string>;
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
    StudioMetricVerbs.chatFrontedSepRe.test(sep) &&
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
  if (
    yearCarry.size > 0 &&
    StudioMetricVerbs.chatFrontedSepRe.test(sep) &&
    ![...resolved].some(StudioMetricLex.isQualifierStem)
  ) {
    resolved = new Set([...resolved, ...yearCarry]);
  }
  const merged = StudioMetricLex.mergeChatNonQualifiers(
    resolved,
    carry.size > 0 ? carry : sentenceSubjects,
    prevSentenceSubjects,
  );
  return StudioMetricLex.expandChatQualified(merged, carry, sentenceSubjects, prevSentenceSubjects);
}

function pushResolvedChatOcc(
  state: ChatScopeState,
  occ: ChatOccurrence,
  resolved: StemSet,
  qualOnly: boolean,
  absorbed: boolean,
  groupId: number,
  out: MutableGroupedChatOccurrence[],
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
      state.carryHasVerb = false;
    }
  }
  if (resolved === state.carry) {
    state.carrySealed = true;
  }
  const nextTail =
    state.activeScope.size > 0 && occ.qualifier === undefined
      ? StudioMetricTails.unionChatStems(occ.tailStems, state.activeScope)
      : occ.tailStems;
  out.push({ ...occ, subjectStems: resolved, tailStems: new Set(nextTail), groupId });
}

function parseChatSentence(sentence: string): ChatParsedPart[] {
  const rawParts = StudioPolarityFrame.splitChatDelimKeepingAdverbialYet(sentence, clauseSplitRe);
  const clauses = rawParts.filter((_, idx) => idx % 2 === 0);
  const seps = clauses.map((_, p) => (p > 0 ? (rawParts[p * 2 - 1] ?? '').trim() : ''));
  const occsList = clauses.map(StudioMetricLex.clauseOccurrencesOf);
  const { inParen, parenHasMetric } = StudioMetricRel.computeChatClauseInParen(
    seps,
    occsList.map((occs) => occs.some((o) => o.qualifier === undefined)),
  );
  return StudioMetricParen.collapseChatMetricFreeParens(
    rawParts,
    clauses,
    seps,
    occsList,
    inParen,
    parenHasMetric,
  ).map((part) => {
    const emp =
      part.inParen && !part.parenHasMetric
        ? StudioMetricParen.chatParenEmployerScopeOf(part.clause)
        : undefined;
    return { ...part, stems: StudioMetricLex.subjectStemsOf(emp ?? part.clause) };
  });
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
      StudioMetricTails.propagateChatContinuationTail(
        state,
        out,
        state.prevClauseStart,
        clauseStart,
        StudioMetricLex.subjectStemsOf(prefixBeforeFirstNum(part.clause)),
      );
    } else {
      state.prevClauseStart = out.length > clauseStart ? clauseStart : -1;
      StudioMetricVerbs.resetChatSpanCache(state.span);
    }
  }
  if (!qualOnly) {
    state.carry = new Set();
    state.carrySealed = false;
    state.carryIsPrep = false;
    state.carryHasVerb = false;
    state.yearCarry = new Set();
  }
}

function chatSentenceOccurrencesOf(
  sentence: string,
  prevSentenceSubjects: StemSet,
  groupSeq: { next: number },
) {
  const parsed = parseChatSentence(sentence);
  const state: ChatScopeState = StudioMetricGroups.createChatScopeState();
  const frontedFollow = StudioMetricGroups.computeChatFrontedFollow(parsed);
  const out: MutableGroupedChatOccurrence[] = [];
  for (const [i, part] of parsed.entries()) {
    const { qualOnly, absorbed } = StudioMetricTails.applyChatTrailingTail(parsed, i, state, out);
    const nextFronted = frontedFollow[i] ?? false;
    if (part.occs.length === 0) {
      StudioMetricGroups.applyChatEmptyScopePart(
        state,
        part,
        i,
        nextFronted,
        absorbed,
        parsed[i + 1]?.sep ?? '',
      );
      continue;
    }
    const cont =
      !absorbed &&
      !qualOnly &&
      StudioMetricTails.isChatMetricContinuation(part, state, out, state.prevHadOccs);
    const frontedOcc = StudioMetricGroups.updateChatOccScope(
      state,
      part,
      i,
      nextFronted,
      absorbed,
      qualOnly,
      cont,
    );
    const nextPart = parsed[i + 1];
    const nextStems =
      qualOnly && nextPart && StudioMetricVerbs.chatFrontedSepRe.test(nextPart.sep)
        ? nextPart.stems
        : new Set<string>();
    const groupId = StudioMetricGroups.assignChatGroupId(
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
  StudioMetricVerbs.resolveChatTailNodes(out);
  const trailing = state.carry.size > 0 ? state.carry : state.sentenceSubjects;
  return { occs: out, nextPrev: trailing.size > 0 ? trailing : prevSentenceSubjects };
}

function numberOccurrencesOf(
  text: string,
  groupSeq: { next: number },
): ReadonlyArray<GroupedChatOccurrence> {
  let prev: StemSet = new Set();
  return StudioMetricRel.splitChatSentencesKeepingParens(
    StudioMetricRel.stripListBullets(text).replaceAll(/(?<!\d)\.{2,}(?!\d)/gu, '…'),
  ).flatMap((sentence) => {
    const result = chatSentenceOccurrencesOf(sentence, prev, groupSeq);
    prev = result.nextPrev;
    return result.occs;
  });
}

function scanCandStems(
  stems: StemSet,
  src: GroupedChatOccurrence,
  otherNumSubjects: StemSet,
): ChatStemScan {
  let shared = false;
  let unbacked = false;
  for (const item of stems) {
    if (StudioMetricRel.chatOccHasStem(src, item)) {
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

const chatUnitsAndRelMatch = (cand: GroupedChatOccurrence, src: GroupedChatOccurrence): boolean => {
  if (cand.digits !== src.digits || (cand.plus && !src.plus) || !relMatches(cand.rel, src.rel)) {
    return false;
  }
  const srcUnits = new Set([...src.aliasPairs, ...src.nounPairs]);
  return (
    !cand.aliasPairs.some((p) => !srcUnits.has(p)) &&
    (cand.nounPairs.length === 0 || cand.nounPairs.some((p) => srcUnits.has(p)))
  );
};
function matchesChatOccurrence(
  cand: GroupedChatOccurrence,
  src: GroupedChatOccurrence,
  otherNumSubjects: StemSet,
  extraCache: ChatExtraPairCache,
): boolean {
  if (!chatUnitsAndRelMatch(cand, src)) {
    return false;
  }
  if (!StudioMetricRel.chatOccHasAnyStem(cand)) {
    return !StudioMetricRel.chatOccHasAnyStem(src);
  }
  if (!StudioMetricRel.chatOccHasAnyStem(src)) {
    return (
      cand.tailStems.size === 0 &&
      (cand.extraTail?.size ?? 0) === 0 &&
      ![...cand.subjectStems].some((item) => otherNumSubjects.has(item))
    );
  }
  let res = StudioMetricRel.mergeChatScan(
    scanCandStems(cand.subjectStems, src, otherNumSubjects),
    scanCandStems(cand.tailStems, src, otherNumSubjects),
  );
  if (res.failed) {
    return false;
  }
  const stats = StudioMetricRel.getChatExtraPairStats(
    extraCache,
    cand.extraTail,
    src.extraTail,
    otherNumSubjects,
  );
  res = StudioMetricRel.mergeChatScan(res, StudioMetricRel.scanChatExtra(src, stats));
  return (
    !res.failed && res.shared && (!res.unbacked || StudioMetricRel.allChatOwnIn(src, cand, stats))
  );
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
  StudioMetricVerbs.collectExtraChatTailStems(sourceOccs, otherNumSubjects);
  const extraCache: ChatExtraPairCache = StudioMetricRel.createChatExtraPairCache();
  return hasIncompatibleChatClaimGroup(candOccs, sourceOccs, otherNumSubjects, (cand, src) =>
    matchesChatOccurrence(cand, src, otherNumSubjects, extraCache),
  );
}
