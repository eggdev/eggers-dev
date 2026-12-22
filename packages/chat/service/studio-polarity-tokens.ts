import * as StudioPolarityHeads from '@repo/chat/service/studio-polarity-heads';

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
): string[] =>
  [
    ...(text.match(/[\p{L}\p{N}]{2,}/gu) ?? []),
    /^\s+([\p{L}\p{N}]+)/u.exec(seg.slice(end))?.[1] ?? '',
  ]
    .filter((w) => StudioPolarityHeads.genericEntityHeadRe.test(w))
    .map(stem);

const hyphenRe = /[-\u2010\u2011\u2013]/u;
const compoundTokenRe = /[\p{L}\p{N}]+(?:[-\u2010\u2011\u2013][\p{L}\p{N}]+){0,6}/gu;

const enDashUpperClauseRe =
  /(?<!\b(?:non|pro|anti|ex|mid|pre|post|sub|co|re|un|self|cross|multi|trans|pan|neo|pseudo|semi|quasi|proto))(?<=\p{Ll})\u2013(?=\p{Lu})/gu;
const enDashStarterClauseRe =
  /(?<!\b(?:do|must|to))(?<=\p{L})\u2013(?=(?:i|we|you|they|he|she|it|there|my|our|your|their|his|her|now|then|today|currently|recently|lately|actually|instead|however|but|yet|still|though|although|while|whilst|whereas|because|since|so|if|unless|when|whenever|where|wherever|not|no|never|neither|nor|without|don['’]t|do\s+not|did|didn['’]t|haven['’]t|has|hasn['’]t|had|hadn['’]t|will|won['’]t|would|wouldn['’]t|can|can['’]t|cannot|could|couldn['’]t|should|shouldn['’]t|must|prefer\w*|want\w*|lov(?:e[sd]?|ing)|enjoy\w*|seek\w*|avoid\w*|skip\w*|hat(?:e[sd]?|ing)|dislik(?:e[sd]?|ing)|refus(?:e[sd]?|ing)|reject\w*)\b)/giu;
const enDashEntityClauseRe =
  /(?<=\b(?:companies|startups|firms|orgs|organizations|employers|agencies))\u2013(?=\p{L})/giu;
const enDashRepeatClauseRe = /\b(\p{L}{2,}(?:\s+\p{L}{2,})?)\u2013(?=\1\b)/giu;

/** Splits clause-boundary en dashes while keeping compound-word en dashes intact. */
export function normalizeChatClauseEnDashes(text: string): string {
  if (!text.includes('\u2013')) {
    return text;
  }
  return text
    .replaceAll(enDashUpperClauseRe, ' \u2014 ')
    .replaceAll(enDashStarterClauseRe, ' \u2014 ')
    .replaceAll(enDashEntityClauseRe, ' \u2014 ')
    .replaceAll(enDashRepeatClauseRe, '$1 \u2014 ');
}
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
  if (StudioPolarityHeads.prepCompoundStemRe.test(main)) {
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
  sets: { positive: Set<string>; negated: Set<string>; clausePos: string[] },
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

const actionPartObjRe =
  /\b(?:starting|launching|founding|building|running|creating|bootstrapping|growing|scaling|leading|advising|mentoring|backing)\s+(?:(?!(?:and|or|but|not|never|no|without|avoid\w*|skip\w*|reject\w*|refuse\w*|oppose\w*|hate\w*|dislike\w*|for|to|from|in|on|at|with|by|of|as|that|which|who|where|when|while|if|unless|because|since|so)\b)[a-z0-9'’\u2010\u2011-]+\s+){0,4}$/iu;
const directNegBeforePartRe =
  /\b(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d|ing)?|dislike(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\s+up|without|not|never|no|against|averse\s+to|tired\s+of|done\s+with|sick\s+of|fed\s+up\s+with)\s+(?:[a-z'’-]+\s+){0,2}$/iu;
const coordPosVpBeforePartRe =
  /\band\s+(?:live|stay|work|move|travel|relocate|settle|consult|freelance|operate|remain|continue|focus|plan|build|run)\b(?:\s+(?!(?:and|or|but|not|never|no|without|avoid\w*|skip\w*|hate\w*|dislike\w*|refuse\w*|reject\w*|oppose\w*)\b)[a-z0-9'’\u2010\u2011-]+){1,5}\s+$/iu;
const prevWordBeforePartRe = /([\p{L}\p{N}]+)\s+$/u;

/** Whether a token at `index` is the object of a positive action participle in a coordinated tail. */
export const isUnnegatedActionPartObj = (seg: string, index: number): boolean => {
  const tailStart = Math.max(0, index - 96);
  const m = actionPartObjRe.exec(seg.slice(tailStart, index));
  if (!m) {
    return false;
  }
  const partIdx = tailStart + m.index;
  const beforePart = seg.slice(Math.max(0, partIdx - 80), partIdx);
  const prevWord = prevWordBeforePartRe.exec(beforePart)?.[1] ?? '';
  return (
    coordPosVpBeforePartRe.test(beforePart) &&
    !directNegBeforePartRe.test(beforePart) &&
    !(prevWord !== '' && StudioPolarityHeads.genericEntityHeadRe.test(prevWord))
  );
};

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
): string[] {
  const clausePos: string[] = [];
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
      StudioPolarityHeads.genericEntityHeadRe.test(token) &&
      StudioPolarityHeads.isQualifiedGenericHead(
        norm,
        match.index,
        end,
        opts.isTopic,
        opts.isNegToken,
      );
    const neg = opts.isNegated(match.index, end);
    if (neg && isUnnegatedActionPartObj(norm, match.index)) {
      st.pns = '';
      continue;
    }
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
