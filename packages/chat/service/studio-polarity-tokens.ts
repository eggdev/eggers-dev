import {
  genericEntityHeadRe,
  isQualifiedGenericHead,
  prepCompoundStemRe,
} from '@repo/chat/service/studio-polarity-heads';

/**
 * Polarity token extraction and compound-pair adjacency tracking split out of
 * `studio-polarity-heads.ts` so both modules stay compact and focused.
 */

/** Collects stemmed generic head nouns inside `text` or immediately following `end` in `seg`. */
export const collectMatchHeadStems = (
  seg: string,
  text: string,
  end: number,
  stem: (word: string) => string,
): Array<string> =>
  [
    ...(text.match(/[\p{L}\p{N}]{2,}/gu) ?? []),
    /^\s+([\p{L}\p{N}]+)/u.exec(seg.slice(end))?.[1] ?? '',
  ]
    .filter((w) => genericEntityHeadRe.test(w))
    .map(stem);

const hyphenRe = /[-\u2010\u2011]/u;
const compoundTokenRe = /[\p{L}\p{N}]+(?:[-\u2010\u2011][\p{L}\p{N}]+){0,6}/gu;
const wsOnlyRe = /^\s+$/u;

type StemParts = { readonly main: string; readonly parts: ReadonlyArray<string> };

const stemChatCompound = (
  token: string,
  stem: (word: string) => string,
  isStop: (tok: string) => boolean,
): StemParts => {
  if (!hyphenRe.test(token)) {
    return { main: stem(token), parts: [] };
  }
  const all = token.split(hyphenRe);
  const main = all.map(stem).join('-');
  if (prepCompoundStemRe.test(main)) {
    return { main, parts: [] };
  }
  const parts = all.filter((p) => p.length >= 2 && !isStop(p)).map(stem);
  return { main, parts };
};

type ChatPairState = { pns: string; pne: number; pps: string; ppe: number };
type ChatPairItem = {
  idx: number;
  end: number;
  main: string;
  hasParts: boolean;
  topicHit: boolean;
  neg: boolean;
  expand: boolean;
};

function recordChatPairAdjacency(
  norm: string,
  st: ChatPairState,
  sets: { positive: Set<string>; negated: Set<string>; clausePos: Array<string> },
  item: ChatPairItem,
): void {
  const prevStem = item.neg ? st.pns : st.pps;
  const prevEnd = item.neg ? st.pne : st.ppe;
  if (item.expand && !item.hasParts && prevStem && wsOnlyRe.test(norm.slice(prevEnd, item.idx))) {
    const pair = `${prevStem}-${item.main}`;
    (item.neg ? sets.negated : sets.positive).add(pair);
    if (item.neg) {
      sets.positive.delete(pair);
    } else if (item.topicHit) {
      sets.clausePos.push(pair);
    }
  }
  const next = item.hasParts ? '' : item.main;
  st.pns = item.neg ? next : '';
  st.pne = item.neg ? item.end : st.pne;
  st.pps = item.neg ? '' : next;
  st.ppe = item.neg ? st.ppe : item.end;
}

/** Records clause polarity tokens while keeping hyphenated compounds like `early-stage` distinct. */
export function recordChatPolarityMatches(
  norm: string,
  positive: Set<string>,
  negated: Set<string>,
  expandCompounds: boolean,
  opts: {
    readonly isStop: (tok: string) => boolean;
    readonly isNegToken: (tok: string) => boolean;
    readonly isTopic: (tok: string) => boolean;
    readonly stem: (word: string) => string;
    readonly isNegated: (start: number, end: number) => boolean;
  },
): Array<string> {
  const clausePos: Array<string> = [];
  const sets = { positive, negated, clausePos };
  const st: ChatPairState = { pns: '', pne: -1, pps: '', ppe: -1 };
  const apply = (s: string, neg: boolean, keep: boolean): void => {
    (neg ? negated : positive).add(s);
    if (!keep) {
      (neg ? positive : negated).delete(s);
    }
  };
  for (const match of norm.matchAll(compoundTokenRe)) {
    const token = match[0];
    const end = match.index + token.length;
    if (token.length < 2 || opts.isStop(token) || opts.isNegToken(token)) {
      continue;
    }
    const { main, parts } = stemChatCompound(token, opts.stem, opts.isStop);
    if (main === '') {
      continue;
    }
    const keep =
      genericEntityHeadRe.test(token) &&
      isQualifiedGenericHead(norm, match.index, end, opts.isTopic, opts.isNegToken);
    const neg = opts.isNegated(match.index, end);
    const stems = expandCompounds && parts.length > 0 ? [main, ...parts] : [main];
    for (const s of stems) {
      apply(s, neg, keep);
    }
    const topicHit =
      opts.isTopic(token) || (parts.length > 0 && token.split(hyphenRe).some(opts.isTopic));
    if (!neg && topicHit) {
      clausePos.push(...stems);
    }
    const hasParts = parts.length > 0;
    recordChatPairAdjacency(norm, st, sets, {
      idx: match.index,
      end,
      main,
      hasParts,
      topicHit,
      neg,
      expand: expandCompounds,
    });
  }
  return clausePos;
}
