import * as PrepGroundingDates from '@repo/jobs/contract/prep-grounding-dates';
import type { DelimHit } from '@repo/jobs/contract/prep-grounding-dates';

/**
 * Linear-time parenthetical temporal/discourse interruption flattening,
 * adverbial-`yet` splitting, and anaphoric reversal helpers for prep polarity.
 */

const parenDelimRe = /,|—|(?<!\p{L})–|–(?!\p{L})|\(|\)|\[|\]|--|(?<=\s)-(?=\s)/gu;
const asYetParenRe = /^as\s+(?:of\s+)?yet$/iu;
const leftParenNegRe =
  /(?:\b(?:no(?:\s+longer)?|not|never|nor|neither|cannot|hardly|barely|scarcely|rarely|seldom|without|avoid(?:s|ed|ing)?|skip(?:s|ped)?|reject(?:s|ed)?|refuse(?:s|d)?|oppose(?:s|d)?|dislike(?:s|d)?|hate(?:s|d)?)|n['’]t)(?:\s+(?:yet|ever|even|still|really|actually|quite|fully|truly|once|longer|been|be|being|[a-z'’-]{3,}ly)){0,2}\s*$/iu;
const leftParenAuxRe =
  /(?:\b(?:am|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must)|(?:i|we|you|they|he|she)['’](?:m|re|s|ve|d|ll))\s*$/iu;
const rightParenCtxRe =
  /^\s*(?:not|never|nor|neither|cannot|hardly|barely|scarcely|rarely|seldom|without|yet\s+to|am|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|can|could|may|might|shall|should|must|avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|reject(?:s|ed|ing)?|refuse(?:s|d|ing)?|oppose(?:s|d|ing)?|dislike(?:s|d|ing)?|hate(?:s|d|ing)?|rul(?:e|es|ed|ing)|filter(?:s|ed|ing)?|screen(?:s|ed|ing)?|weed(?:s|ed|ing)?|turn(?:s|ed|ing)?|pass(?:es|ed|ing)?|cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|exclud(?:e|es|ed|ing)|dismiss(?:es|ed|ing)?|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|against|uninterested|disinterested|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|shouldn['’]t|couldn['’]t|mustn['’]t|doesn['’]t|don['’]t|didn['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const parenInsertLeadRe =
  /^(?:as|in|on|at|for|to|by|of|from|until|till|up|so|with|without|despite|during|after|before|over|under|through|throughout|beyond|between|within|across|around|about|since|per|via|given|barring|pending|regarding|concerning|regardless|irrespective|contrary|according|right|even|still|now|then|today|tonight|tomorrow|yesterday|currently|presently|lately|recently|nowadays|these|this|that|however|though|although|instead|otherwise|meanwhile|indeed|anyway|anyhow|nonetheless|nevertheless|furthermore|moreover|besides|frankly|honestly|personally|officially|formally|technically|actually|really|truly|sadly|unfortunately|luckily|fortunately|obviously|clearly|naturally|admittedly|literally|virtually|practically|strictly|broadly|generally|basically|essentially|typically|usually|normally|mostly|largely|mainly|primarily|effectively|historically|traditionally|ideally|hopefully|presumably|apparently|seemingly|allegedly|reportedly|supposedly|needless|believe|truth|all|if|when|while|quite|very|most|more|just|only|almost|nearly|no\s+matter)\b|^(?!early\b|family\b)[a-z'’-]{3,}ly\b/iu;
const parenHardBlockedRe =
  /\b(?:and|or|but|is|are|was|were|am|has|have|had|do|does|did|will|would|can|could|may(?=\s+[a-z]{2,}\b)(?!\s+(?:first|second|third|fourth|fifth|tenth|fifteenth|twentieth|thirtieth|last|next|this)\b)|might|shall|should|must|prefer\w*|want\w*|like(?:s|d)?|love\w*|enjoy\w*|target\w*|seek\w*|cut|cuts|reduc\w*|lower\w*|increas\w*|rais\w*|improv\w*|achiev\w*|ship\w*|built|build\w*|public|early(?!\s+(?:jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*|q[1-4]|h[12]|fy\d|(?:19|20)\d{2}|this|next|last|week|month|year|quarter|spring|summer|fall|autumn|winter)\b)|growth|seed|startup\w*|enterprise\w*|agenc\w*|remote|hybrid|on-?site|sustainable|intense|crunch|weekends?|996)\b/iu;
const parenNegBlockedRe =
  /\b(?:not|never|neither|nor|none|nothing|hardly|barely|scarcely|rarely|seldom|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t|avoid\w*|skip\w*|refuse\w*|reject\w*|oppose\w*|dislike\w*|hate\w*|without(?!\s+(?:a\s+)?(?:doubt|question|exception|hesitation|fail|reserve)\b)|no(?!\s+matter\b))\b/iu;
const metricUnitParenRe =
  /\d\s*(?:%|ms\b|bps?\b|sec\b|secs?\b|seconds?\b|mins?\b|minutes?\b|hrs?\b|hours?\b|regions?\b|kb\b|mb\b|gb\b|tb\b|pb\b|rps\b|qps\b|tps\b|us\b|ns\b|hz\b|khz\b|mhz\b|ghz\b|requests?\b|users?\b|customers?\b|clients?\b|orders?\b|rows?\b|items?\b|bytes?\b|cars?\b|units?\b|tickets?\b|dollars?\b|millions?\b|billions?\b|days?\b|weeks?\b|months?\b|years?\b)|\d\s+s\b|\b\d{1,3}s\b/iu;
const closeDelimMap: Readonly<globalThis.Record<string, string>> = { '(': ')', '[': ']' };

type ParenSegKind = '' | 'drop' | 'asYet';

function parenSegKind(trimmed: string, leftHasNeg: boolean): ParenSegKind {
  const clean = PrepGroundingDates.stripDateTimePunct(trimmed);
  if (
    clean === '' ||
    clean.length > 64 ||
    /[.!?;:\n%()[\]]/u.test(clean) ||
    metricUnitParenRe.test(trimmed)
  ) {
    return '';
  }
  if (asYetParenRe.test(clean)) {
    return 'asYet';
  }
  return clean.split(/\s+/u).length <= 10 &&
    parenInsertLeadRe.test(clean) &&
    !parenHardBlockedRe.test(clean) &&
    (leftHasNeg || !parenNegBlockedRe.test(clean))
    ? 'drop'
    : '';
}

type ParenSpan = { readonly endIdx: number; readonly replacement: string | null };

function evalEnclosedInner(inner: string, leftHasNeg: boolean) {
  const kept: string[] = [];
  let hasAsYet = false;
  let validLead = false;
  for (const [p, raw] of inner.split(',').entries()) {
    const seg = raw.trim();
    if (seg === '') {
      return { ok: false, kept, hasAsYet };
    }
    if (validLead && PrepGroundingDates.isDateTimeCont(seg, metricUnitParenRe.test(seg))) {
      continue;
    }
    const kind = parenSegKind(seg, leftHasNeg);
    if (kind === '') {
      if (p === 0 && PrepGroundingDates.isBareDateLead(seg, metricUnitParenRe.test(seg))) {
        validLead = true;
        continue;
      }
      return { ok: false, kept, hasAsYet };
    }
    validLead = true;
    if (kind === 'asYet') {
      kept.push(seg);
      hasAsYet = true;
    }
  }
  return { ok: validLead, kept, hasAsYet };
}

function findEnclosedParenSpan(
  text: string,
  hits: ReadonlyArray<DelimHit>,
  i: number,
  closeCh: string,
  leftHasNeg: boolean,
  leftCtx: boolean,
): ParenSpan | null {
  const open = hits[i];
  if (!open) {
    return null;
  }
  const allowInnerParen = open.ch !== '(' && open.ch !== '[';
  let depth = 0;
  for (let k = i + 1; k < hits.length; k += 1) {
    const h = hits[k];
    if (!h || h.start - open.end > 160) {
      return null;
    }
    if (h.ch === closeCh && depth === 0) {
      const inner = text.slice(open.end, h.start).trim();
      const { ok, kept, hasAsYet } = evalEnclosedInner(inner, leftHasNeg);
      if (!ok || (!hasAsYet && !leftCtx && !rightParenCtxRe.test(text.slice(h.end, h.end + 40)))) {
        return null;
      }
      return { endIdx: k, replacement: kept.length > 0 ? ` ${kept.join(' ')} ` : ' ' };
    }
    if (allowInnerParen && h.ch === '(' && depth === 0) {
      depth = 1;
    } else if (allowInnerParen && h.ch === ')' && depth === 1) {
      depth = 0;
    } else if (h.ch !== ',') {
      return null;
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
  const kept: string[] = [];
  let hasAsYet = false;
  let endIdx = i;
  for (let segs = 0; ; segs += 1) {
    const nextIdx = PrepGroundingDates.nextDelimAtDepth0(hits, endIdx, openCh);
    const cur = hits[endIdx];
    const next = hits[nextIdx];
    if (nextIdx < 0 || !cur || !next) {
      break;
    }
    const seg = text.slice(cur.end, next.start).trim();
    const hm = metricUnitParenRe.test(seg);
    if (
      (segs > 0 ? PrepGroundingDates.isDateTimeCont : PrepGroundingDates.isBareDateLead)(seg, hm)
    ) {
      endIdx = nextIdx;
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
    endIdx = nextIdx;
  }
  return { endIdx, kept, hasAsYet };
}

function findParenSpan(text: string, hits: ReadonlyArray<DelimHit>, i: number): ParenSpan | null {
  const open = hits[i];
  if (!open || open.ch === ')' || open.ch === ']') {
    return null;
  }
  const left = text.slice(Math.max(0, open.start - 40), open.start);
  const leftHasNeg = leftParenNegRe.test(left);
  const leftCtx = leftHasNeg || leftParenAuxRe.test(left);
  if (open.ch !== ',') {
    return findEnclosedParenSpan(
      text,
      hits,
      i,
      closeDelimMap[open.ch] ?? open.ch,
      leftHasNeg,
      leftCtx,
    );
  }
  const { endIdx, kept, hasAsYet } = collectDelimChain(text, hits, i, open.ch, leftHasNeg);
  const close = endIdx > i ? hits[endIdx] : undefined;
  if (!close) {
    return null;
  }
  if (!hasAsYet && !leftCtx && !rightParenCtxRe.test(text.slice(close.end, close.end + 40))) {
    return { endIdx, replacement: null };
  }
  return { endIdx, replacement: kept.length > 0 ? ` ${kept.join(' ')} ` : ' ' };
}

/** Flattens parenthetical temporal/discourse interruptions so clause splits keep aux+negation intact. */
export function flattenParentheticalHedges(text: string): string {
  const hits: DelimHit[] = [...text.matchAll(parenDelimRe)].map((m) => ({
    ch: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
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
    if (span && span.replacement !== null && open && close) {
      out += text.slice(cursor, open.start) + span.replacement;
      cursor = close.end;
      i = span.endIdx + 1;
    } else {
      i = span ? Math.max(i + 1, span.endIdx) : i + 1;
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

export function isAdverbialYet(text: string, index: number): boolean {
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

export function splitKeepingAdverbialYet(text: string, delimGlobalRe: RegExp): string[] {
  const normalized = flattenParentheticalHedges(text);
  const out: string[] = [];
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

export function splitDelimKeepingAdverbialYet(text: string, delimGlobalRe: RegExp): string[] {
  const out: string[] = [];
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
  'a abandoned across actually all almost always an and another any anymore anywhere are as aside at away avoid avoided avoiding be because been before being between both boycott boycotted boycotting burned burnt but by can cast ceased ceasing clear close closed completely could count counted counting cross crossed crossing currently days deprioritize deprioritized deprioritizing did disinterested dismiss dismissed dismissing ditch ditched do does done down during each either else enjoy enjoyed enjoying entirely eschew eschewed eschewing even ever every except exclude excluded excluding fed few filter filtered filtering finished fit fitted fitting for forgo forgone forwent forward from further gave generally given give had has hate hated hating have he her here him his honestly however i if in instead interest interested into is it its just join joined joining last leave left less like liked liking little ll long longer look looking love loved loving mainly many match matched matching may me might more most much move moved moving must my myself naturally near need needed needing neither never next nix nixed no none nor not nothing now nowadays obviously of off on once only onto oppose opposed opposing opt or other otherwise our ours ourselves out over own particularly pass passed passing past phase phased phasing pick picked picking prefer preferred preferring presently pretty prioritize prioritized prioritizing pursue pursued pursuing put quit quitting quite rather really recently re refuse refused refusing reject rejected rejecting right rule ruled ruling said scratch scratched screen screened screening seek seeking seeks seems seen self several she should shun shunned shunning sick simply since skip skipped skipping so some someone something sometimes soon spurn spurned stay step still stopped stopping strike struck such suit suited suiting sure swear sworn swore target targeted targeting than that the their them then there these they thing things this those though through throughout tired to today together too totally truly turn turned turning uninterested until up upon us used usually ve very veto vetoed via walk want wanted wanting was we weed weeded weeding well were what whatever when whenever where whereas wherever whether which while whilst who whom whose why will with within without work worked working would write written writing wrote yet you your yours zero',
);
const prepAdvRe = /^(?!early$|family$|daily$|weekly$|monthly$|yearly$)[a-z]{3,}ly$/u;
const prepPluralEntityRe =
  /\b(?:companies|startups|firms|orgs|organizations|enterprises|employers|businesses|teams|roles|jobs|positions|agencies|consultancies|projects|systems|products|services|markets|industries|clients|customers)\b/iu;
const prepSubordLeadRe =
  /^(?:even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|if|when|whenever|while|whilst|wherever|although|though|unless|whereas|as|once|now\s+that|ever\s+since|since|after|before|because|given\s+that|considering\s+that|seeing\s+that)\b/iu;
const prepAttrOnlyRe =
  /\b(?:benefits|perks|salaries|hours|days|offices|schedules|cultures|environments|teams|offers)\b/iu;
const anaphorExpr = '(?:them|those|these|that|it)(?!\\s+to\\b)';
export const optGap2 = "(?:[a-z'’-]+\\s+){0,2}";
export const directRejectVerbExpr =
  'avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|dislike(?:s|d|ing)?|hate(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|exclud(?:e|es|ed|ing)|deprioriti[sz](?:e|es|ed|ing)|ditch(?:es|ed|ing)?|abandon(?:s|ed|ing)?|forgo(?:es|ing)?|forwent|forgone|spurn(?:s|ed|ing)?|nix(?:es|ed|ing)?|veto(?:es|ed|ing)?';
const phrasalRejectPreObjExpr = `(?:pass(?:es|ed|ing)?\\s+${optGap2}on|opt(?:s|ed|ing)?\\s+${optGap2}out\\s+of|steer(?:s|ed|ing)?\\s+${optGap2}clear\\s+of|(?:stay|walk|step|back)(?:s|ed|ing)?\\s+${optGap2}away\\s+from|mov(?:e|es|ed|ing)\\s+(?:${optGap2}away\\s+from|on\\s+from|past)|(?:giv(?:e|es|en|ing)|gave)\\s+up\\s+on|sw(?:ear(?:s|ing)?|ore|orn)\\s+off|burn(?:ed|t)\\s+out\\s+(?:on|from|by)|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\\s+out)`;
export const phrasalRejectPostObjExpr = `(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing))\\s+${anaphorExpr}\\s+(?:[a-z'’-]+\\s+)?out|pass(?:es|ed|ing)?\\s+${anaphorExpr}\\s+(?:[a-z'’-]+\\s+)?(?:up|over)|turn(?:s|ed|ing)?\\s+${anaphorExpr}\\s+(?:[a-z'’-]+\\s+)?down|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\\s+${anaphorExpr}\\s+(?:[a-z'’-]+\\s+)?off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\\s+${anaphorExpr}\\s+(?:[a-z'’-]+\\s+)?aside|(?:leav(?:e|es|ing)|left)\\s+${anaphorExpr}\\s+(?:[a-z'’-]+\\s+)?out`;
const negAuxLeadExpr =
  "(?:don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|couldn['’]t|shouldn['’]t|haven['’]t|hasn['’]t|hadn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|(?:(?:do|does|did|am|is|are|was|were|have|has|had|will|would|can|could|should|may|might)\\s+|(?:i|we|you|they|he|she)['’](?:m|re|s|ve|d)\\s+)?(?:not|rather\\s+not|never|no\\s+longer|hardly|barely|rarely|seldom))";
const negPrefBridgeExpr =
  "(?:[a-z'’-]+\\s+)?(?:(?:be|been|being|(?:want|plan|intend|try|hope|care|like|love|prefer|choose|seek|need|look|expect|go)(?:s|ed|ing)?\\s+to)\\s+)?";
const negPrefVerbExpr =
  '(?:want(?:s|ed|ing)?|prefer(?:s|red|ring)?|like(?:s|d|ing)?|love(?:s|d|ing)?|enjoy(?:s|ed|ing)?|target(?:s|ed|ing)?|seek(?:s|ing)?|sought|consider(?:s|ed|ing)?|join(?:s|ed|ing)?|appl(?:y|ies|ied|ying)(?:\\s+to)?|pick(?:s|ed|ing)?|choos(?:e|es|ing)|chose|chosen|pursu(?:e|es|ed|ing)|prioriti[sz](?:e|es|ed|ing)|entertain(?:s|ed|ing)?|explor(?:e|es|ed|ing)|look(?:s|ed|ing)?\\s+(?:at|for|into)|stand)';
export const cessativePrefVerbExpr =
  '(?:stop(?:s|ped|ping)?|quit(?:s|ting)?|ceas(?:e|es|ed|ing)|(?:giv(?:e|es|en|ing)|gave)\\s+up)\\s+(?:targeting|seeking|considering|joining|applying\\s+to|picking|choosing|pursuing|wanting|preferring|liking|exploring|entertaining)';
const stativeNegExpr =
  "(?:against|averse\\s+to|opposed\\s+to|done\\s+with|finished\\s+with|through\\s+with|tired\\s+of|sick\\s+of|fed\\s+up\\s+with|(?:uninterested|disinterested)\\s+in|(?:not|no\\s+longer|never)\\s+(?:[a-z'’-]+\\s+)?(?:interested\\s+in|keen\\s+on|open\\s+to|into|looking\\s+(?:at|for|into)))";
export const prepAnaphoricNegRe = new RegExp(
  String.raw`\b(?:(?:${directRejectVerbExpr}|${phrasalRejectPreObjExpr}|${negAuxLeadExpr}\s+${negPrefBridgeExpr}${negPrefVerbExpr}|${cessativePrefVerbExpr}|${stativeNegExpr})\s+${anaphorExpr}|${phrasalRejectPostObjExpr})\b`,
  'iu',
);
export const prepIntransitiveNegRe =
  /\b(?:(?:not|no\s+longer|never)\s+(?:[a-z'’-]+\s+)?(?:interested|keen)|uninterested|disinterested|(?:no|zero)\s+(?:[a-z'’-]+\s+)?interest)\b(?!\s+in\s+(?!(?:it|them|that|those|these)\b))/iu;
export const parenGap8 = (stop: string) =>
  `(?:(?!(?:${stop}|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|shall|should|must|but|however|yet|while|though|although)(?=\\s))[\\p{L}\\p{N}/&+#'’\\u2010\\u2011-]+\\s+){0,8}?`;
export const phrasalRejectAnyExpr = `(?:pass(?:es|ed|ing)?\\s+${parenGap8('on|up|over')}(?:on|up|over)|turn(?:s|ed|ing)?\\s+${parenGap8('down')}down|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\\s+${parenGap8('out')}out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\\s+${parenGap8('off')}off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\\s+${parenGap8('aside')}aside|(?:leav(?:e|es|ing)|left)\\s+${parenGap8('out')}out|steer(?:s|ed|ing)?\\s+${parenGap8('clear')}clear\\s+of|opt(?:s|ed|ing)?\\s+${parenGap8('out')}out\\s+of|(?:stay|walk|step|back)(?:s|ed|ing)?\\s+${parenGap8('away')}away\\s+from|mov(?:e|es|ed|ing)\\s+(?:${parenGap8('away')}away\\s+from|on\\s+from|past)|(?:giv(?:e|es|en|ing)|gave)\\s+up\\s+on|sw(?:ear(?:s|ing)?|ore|orn)\\s+off)`;
const prepNegatedNegRe = new RegExp(
  String.raw`\b(?:(?:haven['’]t|hasn['’]t|hadn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|couldn['’]t|shouldn['’]t|(?:have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|should)\s+not|(?:i|we|you|they|he|she)['’](?:m|re|s|ve|d)\s+(?:not|never)|not|never|hardly|rarely|seldom)\s+${optGap2}(?:${directRejectVerbExpr}|${cessativePrefVerbExpr}|${phrasalRejectPreObjExpr}|${phrasalRejectPostObjExpr}|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing)|leav(?:e|es|ing)|left)\s+${parenGap8('out')}out|pass(?:es|ed|ing)?\s+${parenGap8('up|over')}(?:up|over)|turn(?:s|ed|ing)?\s+${parenGap8('down')}down|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\s+${parenGap8('off')}off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\s+${parenGap8('aside')}aside))\b|\bnot\s+(?:just|only|merely|simply|solely)\b`,
  'iu',
);
export const prepNotJustOnlyRe = /\bnot\s+(?:just|only|merely|simply|solely)\b/iu;
const prepNegatedNegGlobalRe = new RegExp(prepNegatedNegRe.source, 'giu');
export const maskPrepCancelledNeg = (seg: string): string =>
  prepNegatedNegRe.test(seg)
    ? seg.replaceAll(prepNegatedNegGlobalRe, (m) => ' '.repeat(m.length))
    : seg;
export const prepPositivePrefRe =
  /\b(?:prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|prioriti[sz](?:e|es|ed|ing)|focus(?:es|ed|ing)?|valu(?:e|es|ed|ing)|target(?:s|ed|ing)?)\b/iu;
const prepAnyNegCueRe = new RegExp(
  String.raw`\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|not(?!\s+(?:(?:more|less|fewer|greater|higher|lower)\s+than|exceeding)\s+(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost)\s+)?(?:[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?)?\d)|never|neither|nor|without|zero|none|${directRejectVerbExpr}|${phrasalRejectPreObjExpr}|uninterested|disinterested|against|averse|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|couldn['’]t|shouldn['’]t|(?:isn|aren|wasn|weren)['’]t(?!\s+(?:(?:more|less|fewer|greater|higher|lower)\s+than|exceeding)\s+(?:(?:about|around|approx\.?|approximately|roughly|nearly|almost)\s+)?(?:[-+−~≈$€£¥]\s*(?:[$€£¥+−-]\s*)?)?\d)|haven['’]t|hasn['’]t|hadn['’]t)\b`,
  'iu',
);
const prepReversalSignalRe = new RegExp(
  String.raw`\b(?:${directRejectVerbExpr}|${phrasalRejectPreObjExpr}|anymore|no\s+longer|for\s+(?:me|us)|anything\s+to\s+do\s+with)\b`,
  'iu',
);
const prepFrameLeadRe =
  /^(?:at|in|on|for|as|since|after|before|during|these|now|today|to\s+be\s+(?:honest|fair))\b/iu;
const prepFrameTopicRe =
  /\b(?:public|early|growth|seed|startup\w*|enterprise\w*|agenc\w*|remote|hybrid|on-?site)\b/iu;
const prepPluralAnaphorRe = /\b(?:them|those|these)\b/iu;

/** Whether `token` is a meaningful subject/topic token for prep antecedent tracking. */
export const isPrepTopicToken = (token: string): boolean =>
  !prepNonTopicWords.has(token) && !prepAdvRe.test(token) && !/^(?:19|20)\d{2}$/u.test(token);

const hasPrepTopicToken = (seg: string): boolean =>
  [...seg.toLowerCase().matchAll(/[\p{L}\p{N}]{2,}/gu)].some((m) => isPrepTopicToken(m[0]));

/** Whether `seg` negates or avoids a previously named plural/singular preference via anaphora. */
export const isPrepAnaphoricReversal = (seg: string, m = maskPrepCancelledNeg(seg)): boolean =>
  !prepNotJustOnlyRe.test(seg) &&
  (prepAnaphoricNegRe.test(m) ||
    prepIntransitiveNegRe.test(m) ||
    (prepAnyNegCueRe.test(m) &&
      !/\d/u.test(m.replaceAll(/\b(?:19|20)\d{2}\b/gu, '')) &&
      prepReversalSignalRe.test(m) &&
      !hasPrepTopicToken(m)));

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
