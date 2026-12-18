/**
 * Linear-time parenthetical temporal and discourse interruption scanner so
 * clause splitting keeps auxiliary verbs and negation cues intact.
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
  /\b(?:and|or|but|is|are|was|were|am|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must|prefer\w*|want\w*|like(?:s|d)?|love\w*|enjoy\w*|target\w*|seek\w*|cut|cuts|reduc\w*|lower\w*|increas\w*|rais\w*|improv\w*|achiev\w*|ship\w*|built|build\w*|public|early|growth|seed|startup\w*|enterprise\w*|agenc\w*|remote|hybrid|on-?site|sustainable|intense|crunch|weekends?|996)\b/iu;
const parenNegBlockedRe =
  /\b(?:not|never|neither|nor|none|nothing|hardly|barely|scarcely|rarely|seldom|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t|avoid\w*|skip\w*|refuse\w*|reject\w*|oppose\w*|dislike\w*|hate\w*|without(?!\s+(?:a\s+)?(?:doubt|question|exception|hesitation|fail|reserve)\b)|no(?!\s+matter\b))\b/iu;

type ParenSegKind = '' | 'drop' | 'keepCtx' | 'asYet';

function parenSegKind(trimmed: string, leftHasNeg: boolean): ParenSegKind {
  if (trimmed === '' || trimmed.length > 64 || /[.!?;:\n%]/u.test(trimmed)) {
    return '';
  }
  if (asYetParenRe.test(trimmed)) {
    return 'asYet';
  }
  const wordCount = trimmed.split(/\s+/u).length;
  if (
    wordCount <= 7 &&
    parenInsertLeadRe.test(trimmed) &&
    !parenHardBlockedRe.test(trimmed) &&
    (leftHasNeg || !parenNegBlockedRe.test(trimmed))
  ) {
    if (/\d|\b[A-Z]{2,}\b/u.test(trimmed)) {
      return wordCount <= 4 ? 'keepCtx' : '';
    }
    return 'drop';
  }
  return '';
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
      if (kind === 'asYet' || (kind === 'keepCtx' && hasCtx)) {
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
    const kind = parenSegKind(seg, leftHasNeg);
    if (kind === '') {
      break;
    }
    if (kind !== 'drop') {
      kept.push(seg);
      hasAsYet ||= kind === 'asYet';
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
