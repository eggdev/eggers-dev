/**
 * Linear-time parenthetical temporal/discourse interruption flattening,
 * adverbial-`yet` splitting, and anaphoric reversal helpers for prep polarity.
 */

type DelimHit = { readonly ch: string; readonly start: number; readonly end: number };

const parenDelimRe = /,|—|–|\(|\)|--|(?<=\s)-(?=\s)/gu;
const asYetParenRe = /^as\s+(?:of\s+)?yet$/iu;
const leftParenNegRe =
  /(?:\b(?:no(?:\s+longer)?|not(?:\s+yet)?|never|nor|neither|cannot|hardly|barely|scarcely|rarely|seldom|without|avoid(?:s|ed|ing)?|skip(?:s|ped)?|reject(?:s|ed)?|refuse(?:s|d)?|oppose(?:s|d)?|dislike(?:s|d)?|hate(?:s|d)?)|n['’]t)\s*$/iu;
const leftParenAuxRe =
  /\b(?:am|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must)\s*$/iu;
const rightParenCtxRe =
  /^\s*(?:not|never|nor|neither|cannot|hardly|barely|scarcely|rarely|seldom|without|yet\s+to|am|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must|avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|reject(?:s|ed|ing)?|refuse(?:s|d)?|oppose(?:s|d|ing)?|dislike(?:s|d)?|hate(?:s|d)?|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|shouldn['’]t|couldn['’]t|mustn['’]t|doesn['’]t|don['’]t|didn['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const parenInsertLeadRe =
  /^(?:as|in|on|at|for|to|by|of|from|until|till|up|so|with|without|despite|during|after|before|over|under|through|throughout|beyond|between|within|across|around|about|since|per|via|given|barring|pending|regarding|concerning|regardless|irrespective|contrary|according|right|even|still|now|then|today|tonight|tomorrow|yesterday|currently|presently|lately|recently|nowadays|these|this|that|however|though|although|instead|otherwise|meanwhile|indeed|anyway|anyhow|nonetheless|nevertheless|furthermore|moreover|besides|frankly|honestly|personally|officially|formally|technically|actually|really|truly|sadly|unfortunately|luckily|fortunately|obviously|clearly|naturally|admittedly|literally|virtually|practically|strictly|broadly|generally|basically|essentially|typically|usually|normally|mostly|largely|mainly|primarily|effectively|historically|traditionally|ideally|hopefully|presumably|apparently|seemingly|allegedly|reportedly|supposedly|needless|believe|truth|all|if|when|while|quite|very|most|more|just|only|almost|nearly|no\s+matter)\b|^(?!early\b|family\b)[a-z'’-]{3,}ly\b/iu;
const parenHardBlockedRe =
  /\b(?:and|or|but|is|are|was|were|am|has|have|had|do|does|did|will|would|can|could|may(?=\s+[a-z]{2,}\b)(?!\s+(?:first|second|third|fourth|fifth|tenth|fifteenth|twentieth|thirtieth|last|next|this)\b)|might|shall|should|must|prefer\w*|want\w*|like(?:s|d)?|love\w*|enjoy\w*|target\w*|seek\w*|cut|cuts|reduc\w*|lower\w*|increas\w*|rais\w*|improv\w*|achiev\w*|ship\w*|built|build\w*|public|early(?!\s+(?:jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*|q[1-4]|h[12]|fy\d|(?:19|20)\d{2}|this|next|last|week|month|year|quarter|spring|summer|fall|autumn|winter)\b)|growth|seed|startup\w*|enterprise\w*|agenc\w*|remote|hybrid|on-?site|sustainable|intense|crunch|weekends?|996)\b/iu;
const parenNegBlockedRe =
  /\b(?:not|never|neither|nor|none|nothing|hardly|barely|scarcely|rarely|seldom|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t|avoid\w*|skip\w*|refuse\w*|reject\w*|oppose\w*|dislike\w*|hate\w*|without(?!\s+(?:a\s+)?(?:doubt|question|exception|hesitation|fail|reserve)\b)|no(?!\s+matter\b))\b/iu;
const metricUnitParenRe =
  /\d\s*(?:%|ms\b|bps?\b|sec\b|secs?\b|seconds?\b|mins?\b|minutes?\b|hrs?\b|hours?\b|regions?\b)/iu;
const fourDigitYearRe = /^(?:19|20)\d{2}$/u;

type ParenSegKind = '' | 'drop' | 'asYet';

function parenSegKind(trimmed: string, leftHasNeg: boolean): ParenSegKind {
  if (
    trimmed === '' ||
    trimmed.length > 64 ||
    /[.!?;:\n%]/u.test(trimmed) ||
    metricUnitParenRe.test(trimmed)
  ) {
    return '';
  }
  if (asYetParenRe.test(trimmed)) {
    return 'asYet';
  }
  return trimmed.split(/\s+/u).length <= 7 &&
    parenInsertLeadRe.test(trimmed) &&
    !parenHardBlockedRe.test(trimmed) &&
    (leftHasNeg || !parenNegBlockedRe.test(trimmed))
    ? 'drop'
    : '';
}

type ParenSpan = { readonly endIdx: number; readonly replacement: string };

function findRoundParenSpan(
  text: string,
  hits: ReadonlyArray<DelimHit>,
  i: number,
  leftHasNeg: boolean,
  leftCtx: boolean,
): ParenSpan | null {
  const open = hits[i];
  if (!open) {
    return null;
  }
  for (let k = i + 1; k < hits.length; k += 1) {
    const h = hits[k];
    if (!h || h.ch === '(' || h.start - open.end > 64) {
      return null;
    }
    if (h.ch === ')') {
      const inner = text.slice(open.end, h.start).trim();
      const kind = parenSegKind(inner.replaceAll(',', ' '), leftHasNeg);
      const hasCtx = leftCtx || rightParenCtxRe.test(text.slice(h.end, h.end + 40));
      if (kind === 'asYet') {
        return { endIdx: k, replacement: ` ${inner} ` };
      }
      return kind === 'drop' && hasCtx ? { endIdx: k, replacement: ' ' } : null;
    }
  }
  return null;
}

function collectDelimChain(
  text: string,
  hits: ReadonlyArray<DelimHit>,
  i: number,
  openCh: string,
  leftHasNeg: boolean,
) {
  const kept: Array<string> = [];
  let hasAsYet = false;
  let endIdx = i;
  const maxEnd = Math.min(hits.length - 1, i + (openCh === ',' ? 2 : 1));
  while (endIdx < maxEnd) {
    const cur = hits[endIdx];
    const next = hits[endIdx + 1];
    if (!cur || !next || next.ch !== openCh || next.start - cur.end > 64) {
      break;
    }
    const seg = text.slice(cur.end, next.start).trim();
    if (openCh === ',' && endIdx > i && fourDigitYearRe.test(seg)) {
      endIdx += 1;
      continue;
    }
    const kind = parenSegKind(seg, leftHasNeg);
    if (kind === '') {
      break;
    }
    if (kind === 'asYet') {
      kept.push(seg);
      hasAsYet = true;
    }
    endIdx += 1;
  }
  return { endIdx, kept, hasAsYet };
}

function findParenSpan(text: string, hits: ReadonlyArray<DelimHit>, i: number): ParenSpan | null {
  const open = hits[i];
  if (!open || open.ch === ')') {
    return null;
  }
  const left = text.slice(Math.max(0, open.start - 40), open.start);
  const leftHasNeg = leftParenNegRe.test(left);
  const leftCtx = leftHasNeg || leftParenAuxRe.test(left);
  if (open.ch === '(') {
    return findRoundParenSpan(text, hits, i, leftHasNeg, leftCtx);
  }
  const { endIdx, kept, hasAsYet } = collectDelimChain(text, hits, i, open.ch, leftHasNeg);
  const close = endIdx > i ? hits[endIdx] : undefined;
  if (!close) {
    return null;
  }
  const right = text.slice(close.end, close.end + 40);
  if (!hasAsYet && !leftCtx && !rightParenCtxRe.test(right)) {
    return null;
  }
  return { endIdx, replacement: kept.length > 0 ? ` ${kept.join(' ')} ` : ' ' };
}

/** Flattens parenthetical temporal/discourse interruptions so clause splits keep aux+negation intact. */
export function flattenParentheticalHedges(text: string): string {
  const hits: Array<DelimHit> = [];
  for (const m of text.matchAll(parenDelimRe)) {
    hits.push({ ch: m[0], start: m.index, end: m.index + m[0].length });
  }
  if (hits.length < 2) {
    return text;
  }
  let out = '';
  let cursor = 0;
  let i = 0;
  while (i < hits.length - 1) {
    const span = findParenSpan(text, hits, i);
    const open = hits[i];
    const close = span ? hits[span.endIdx] : undefined;
    if (span && open && close) {
      out += text.slice(cursor, open.start) + span.replacement;
      cursor = close.end;
      i = span.endIdx + 1;
    } else {
      i += 1;
    }
  }
  return cursor === 0 ? text : out + text.slice(cursor);
}

const advYetAfterRe = /^\s*(?:$|[.,;:!?)\]"'”’]|to\b)/iu;
const advYetPrepAfterRe =
  /^\s*(?:in|on|at|for|with|by|from|across|under|over|as|of|during|within)\b/iu;
const advYetClauseDelimRe = /[.!?;,\n–—]/gu;
const advYetBreakBeforeRe = /(?:[,;–—]\s*|\band\s+)$/iu;
const advYetNegWordRe =
  /\b(?:not|never|nor|neither|cannot|hardly|barely|scarcely|without|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|shouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const advYetBeforeEndRe =
  /(?:\b(?:not|never|nor|neither|cannot|hardly|barely|scarcely|without|as(?:\s+of)?|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|should)|n['’]t)(?:\s+(?:[a-z'’-]{3,}ly|even|just|quite|still|really|fully|actually|only|ever|very|so|too|almost|nearly|truly|more|less|as(?:\s+of)?)){0,2}\s*$/iu;

function isAdverbialYet(text: string, index: number): boolean {
  const windowBefore = text.slice(Math.max(0, index - 80), index);
  if (advYetBreakBeforeRe.test(windowBefore)) {
    return false;
  }
  const windowAfter = text.slice(index + 3, index + 43);
  if (advYetAfterRe.test(windowAfter)) {
    return true;
  }
  let lastDelim = -1;
  for (const hit of windowBefore.matchAll(advYetClauseDelimRe)) {
    lastDelim = hit.index;
  }
  const prior = windowBefore.slice(lastDelim + 1);
  if (prior.trim() === '') {
    return false;
  }
  return (
    advYetBeforeEndRe.test(prior) ||
    (advYetPrepAfterRe.test(windowAfter) && advYetNegWordRe.test(prior))
  );
}

export function splitKeepingAdverbialYet(text: string, delimGlobalRe: RegExp): Array<string> {
  const normalized = flattenParentheticalHedges(text);
  const out: Array<string> = [];
  let pos = 0;
  for (const m of normalized.matchAll(delimGlobalRe)) {
    if (m[0].length === 0 && m.index === pos) {
      continue;
    }
    if (/^yet$/iu.test(m[0]) && isAdverbialYet(normalized, m.index)) {
      continue;
    }
    out.push(normalized.slice(pos, m.index));
    pos = m.index + m[0].length;
  }
  out.push(normalized.slice(pos));
  return out;
}

export function splitDelimKeepingAdverbialYet(text: string, delimGlobalRe: RegExp): Array<string> {
  const out: Array<string> = [];
  let pos = 0;
  for (const m of text.matchAll(delimGlobalRe)) {
    if (m[0].length === 0 && m.index === pos) {
      continue;
    }
    if (/^yet$/iu.test(m[0].trim()) && isAdverbialYet(text, m.index)) {
      continue;
    }
    out.push(text.slice(pos, m.index), m[0]);
    pos = m.index + m[0].length;
  }
  out.push(text.slice(pos));
  return out;
}

const prepWordSet = (words: string) => new Set(words.split(' '));
const prepNonTopicWords = prepWordSet(
  'a across actually all almost always an and another any anymore anywhere are as at be because been before being between both but by can could currently days did do does done during each either else enjoy enjoyed enjoying even ever every except few fit fitted fitting for forward from further generally had has have he her here him his honestly however i if in instead interest interested into is it its just join joined joining last less like liked liking long longer look looking love loved loving mainly many match matched matching may me might more most much must my myself naturally near need needed needing neither never next no none nor not nothing now nowadays obviously of off on once only onto or other otherwise our ours ourselves out over own particularly pick picked picking prefer preferred preferring presently pretty prioritize prioritized prioritizing pursue pursued pursuing quite rather really recently right said seek seeking seeks seems seen self several she should simply since so some someone something sometimes soon still such suit suited suiting sure target targeted targeting than that the their them then there these they thing things this those though through throughout to today together too totally truly until up upon us used usually very via want wanted wanting was we well were what whatever when whenever where whereas wherever whether which while whilst who whom whose why will with within without work worked working would yet you your yours',
);
const prepAdvRe = /^(?!early$|family$|daily$|weekly$|monthly$|yearly$)[a-z]{3,}ly$/u;
const prepPluralEntityRe =
  /\b(?:companies|startups|firms|orgs|organizations|enterprises|employers|businesses|teams|roles|jobs|positions|agencies|consultancies|projects|systems|products|services|markets|industries|clients|customers)\b/iu;
const prepSubordLeadRe =
  /^(?:even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|if|when|whenever|while|whilst|wherever|although|though|unless|whereas|as|once|now\s+that|ever\s+since|since|after|before|because|given\s+that|considering\s+that|seeing\s+that)\b/iu;
const prepAttrOnlyRe =
  /\b(?:benefits|perks|salaries|hours|days|offices|schedules|cultures|environments|teams|offers)\b/iu;
const prepAnaphoricNegRe =
  /\b(?:(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?on|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?clear\s+of|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?away\s+from|don['’]t\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join|apply)|do\s+not\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join|apply)|no\s+longer\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join)|(?:(?:am|is|are|was|were)\s+(?:not|never|no\s+longer|hardly|barely|rarely)|(?:isn['’]t|aren['’]t|wasn['’]t|weren['’]t))\s+(?:[a-z'’-]+\s+)?(?:targeting|seeking|considering|joining|picking|choosing|pursuing|wanting|preferring|liking)|against|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|(?:uninterested|disinterested|not\s+(?:[a-z'’-]+\s+)?interested)\s+in)\s+(?:them|those|these|that|it)(?!\s+to\b)|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?out|pass(?:es|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?(?:up|over)|turn(?:s|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?down|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?off)\b/iu;
const prepIntransitiveNegRe =
  /\b(?:(?:not|no\s+longer|never)\s+(?:[a-z'’-]+\s+)?(?:interested|keen)|uninterested|disinterested|(?:no|zero)\s+(?:[a-z'’-]+\s+)?interest)\b(?!\s+in\s+(?!(?:it|them|that|those|these)\b))/iu;
const prepNegatedNegRe =
  /\b(?:not|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|never|hardly|rarely|seldom)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?)\b|\bnot\s+(?:just|only|merely|simply)\b/iu;
const prepPositivePrefRe =
  /\b(?:prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|prioriti[sz](?:e|es|ed|ing)|focus(?:es|ed|ing)?|valu(?:e|es|ed|ing)|target(?:s|ed|ing)?)\b/iu;
const prepAnyNegCueRe =
  /\b(?:no|not|never|neither|nor|without|zero|none|avoid\w*|skip\w*|dislike\w*|hate\w*|refuse\w*|reject\w*|oppose\w*|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const prepFrameLeadRe =
  /^(?:at|in|on|for|as|since|after|before|during|these|now|today|to\s+be\s+(?:honest|fair))\b/iu;
const prepFrameTopicRe =
  /\b(?:public|early|growth|seed|startup\w*|enterprise\w*|agenc\w*|remote|hybrid|on-?site)\b/iu;
const prepPluralAnaphorRe = /\b(?:them|those|these)\b/iu;

/** Whether `token` is a meaningful subject/topic token for prep antecedent tracking. */
export const isPrepTopicToken = (token: string): boolean =>
  !prepNonTopicWords.has(token) && !prepAdvRe.test(token) && !/^(?:19|20)\d{2}$/u.test(token);

/** Whether `seg` negates or avoids a previously named plural/singular preference via anaphora. */
export const isPrepAnaphoricReversal = (seg: string): boolean =>
  !prepNegatedNegRe.test(seg) && (prepAnaphoricNegRe.test(seg) || prepIntransitiveNegRe.test(seg));

/** Whether `seg` uses a plural anaphor (`them`/`those`/`these`). */
export const isPrepPluralAnaphor = (seg: string): boolean => prepPluralAnaphorRe.test(seg);

/** Whether `seg` introduces a plural preference entity rather than a subord attribute aside. */
export const isPrepPluralTargetClause = (seg: string): boolean => {
  const trimmed = seg.trim();
  return (
    prepPluralEntityRe.test(trimmed) &&
    !(
      prepSubordLeadRe.test(trimmed) &&
      prepAttrOnlyRe.test(trimmed) &&
      /\b(?:their|they)\b/iu.test(trimmed)
    )
  );
};

/** Whether `seg` only frames context so prior positive preference antecedents remain active. */
export function isPrepFrameClause(seg: string): boolean {
  const trimmed = seg.trim();
  if (trimmed === '' || trimmed.split(/\s+/u).length > 18) {
    return false;
  }
  if (
    prepSubordLeadRe.test(trimmed) &&
    prepPluralAnaphorRe.test(trimmed) &&
    !prepAnyNegCueRe.test(trimmed)
  ) {
    return true;
  }
  return (
    !prepPositivePrefRe.test(trimmed) &&
    !prepAnyNegCueRe.test(trimmed) &&
    prepFrameLeadRe.test(trimmed) &&
    !prepFrameTopicRe.test(trimmed)
  );
}
