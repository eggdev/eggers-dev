/**
 * Clause-level polarity analysis and coordinated-list splitting for guided
 * studio interview grounding across turns and preference reversals.
 */

const wordSet = (words: string) => new Set(words.split(' '));
export const chatStopwords = wordSet(
  'a actually an and are as at basically be been but by can could did do does for frankly from had has have he her his honestly how in into is it its like looking may me might my of ok okay on or our per prefer she should sure that the their them these they this those to want was we were well will with would yes you your',
);

const chatStemRules: ReadonlyArray<readonly [number, string, string]> =
  '6:ing: 5:ed: 5:ies:y 5:es: 4:s:'.split(' ').map((entry) => {
    const [min, suf, rep = ''] = entry.split(':');
    return [Number(min), suf ?? '', rep] as const;
  });

export function stemChatWord(word: string): string {
  const lower = word.toLowerCase();
  const hit = chatStemRules.find(([min, suf]) => lower.length >= min && lower.endsWith(suf));
  return hit ? `${lower.slice(0, -hit[1].length)}${hit[2]}` : lower;
}

const hardSplitNoCommaRe =
  /[.!?;–—\n]+|\b(?:but|however|yet)\b|(?=\b(?:because|since|while|whilst|whenever|wherever|whereas|even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|although|though|unless)\b)|(?=\bas\s+(?:i|we|they|it|things|some|most|many|people|others)\b)|\bso\s+(?:i|we|they|that)\b|\band\s+(?=(?:i|we|my|our|also|still|instead|only|not|no|never)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|don['’]t|do\s+not|never)\b)|\bor\s+(?=(?:i|we|my|our|not|no|never)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|don['’]t|do\s+not)\b)/iu;

const listTailBreakRe =
  /[([]|\b(?:that|which|whichever|who|whoever|whom|whomever|whose|where|wherever|wherein|whereby|when|whenever|while|whilst|because|since|as|if|unless|although|though|despite|so|until|before|after|even\s+(?:if|though|when|whenever|while|whilst|where|wherever|as|after|before|since))\b(?!-)/iu;

const clauseBreakStartRe =
  /^(?:not|no|never|neither|nor|without|except|rather|instead|i|we|my|our|it|that|this|they|there|actually|only|still|also|want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|oppose\w*|don['’]t|do\s+not)\b/iu;

const coordConjStartRe = /^(?:and|or|nor)\b/iu;
const inlineCoordRe = /\s+(?:and|or|nor)\s+(.+)$/iu;

const negListVerbRe =
  /\b(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d)?|dislike(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|uninterested|disinterested|opposed|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|hardly|barely|scarcely|rarely|seldom|exclud(?:e|ed|es|ing)|except(?:ing)?|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?away\s+from|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:on|up|over)|turn(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?down|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?off|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?clear\s+of|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|neither|without|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t|not|never|no\s+longer)\b|\b(?:no|zero|little|none)\b[^,]{1,48}\b(?:in|for|to|on|at|of|toward|towards|about|regarding|with)\b|\b(?:i|we|have|has|had|want(?:s|ed)?|seek(?:s|ing)?|need(?:s|ed)?|feel(?:s)?|hold(?:s)?|take(?:s)?|accept(?:s)?|consider(?:s)?|join(?:s)?|entertain(?:s)?)\b[^,]{0,24}\b(?:no|zero|little)\b|^(?:no|zero)\s+(?:early|seed|pre-?seed|series|growth|late|public|private|big|large|small|legacy|enterprise|agency|consulting)\b/iu;

const finiteClauseVerbRe =
  /\b(?:is|are|was|were|will|would|can|could|may|might|should|has|have|had|am|prefer\w*|want\w*|likes|liked|love\w*|need\w*|seek\w*|valu\w*)\b/iu;

const negationCueRe =
  /\b(?:no|not|never|neither|nor|without|zero|none|avoid(?:s|ed|ing)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|skip(?:s|ped|ping)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|uninterested|disinterested|opposed|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|hardly|barely|scarcely|rarely|seldom|exclud(?:e|ed|es|ing)|except(?:ing)?|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?away\s+from|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:on|up|over)|turn(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?down|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?off|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?clear\s+of|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b|\b(?:no|zero|little|none)\b[^,]{1,48}\b(?:in|for|to|on|at|of|toward|towards|about|regarding|with)\b/iu;

const negationWordRe = new RegExp(`^(?:${negationCueRe.source.replaceAll('\\b', '')})$`, 'iu');

const trailingCopulaNegRe =
  /\b(?:(?:is|are|was|were|has|have|had|will|would|can|could|may|might|should|does|do|did)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:not|never|rarely|hardly|no\s+longer)|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|doesn['’]t|don['’]t|didn['’]t)\b/iu;

const subordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;

const positivePrefVerbRe =
  /\b(?:prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|prioriti[sz](?:e|es|ed|ing)|focus(?:es|ed|ing)?|valu(?:e|es|ed|ing)|target(?:s|ed|ing)?)\b/iu;

const copulaRe = /\b(?:is|are|was|were|seems?|feels?)\b/iu;
const relOrPronRe = /\b(?:that|which)\b|\b(?=(?:i|we)\b)/iu;
const cleftBreakInLeftRe =
  /\b(?:and|but|however|because|since|when|where|if|unless|until|before|after|so|while|whilst|though|although)\b/iu;
const cleftOwnerRefRe = /\b(?:i|we|me|us|my|our)\b/iu;
const cleftDoubleNegRe = /\b(?:don['’]t|do\s+not)\s+mind\b|\b(?:can['’]t|cannot)\s+wait\b/iu;
const cleftImpersonalNegRe =
  /\b(?:not|never|no\s+longer|hardly|barely|rarely|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot)\b[^.!?;,\n]{0,32}\b(?:for\s+(?:me|us)|a\s+(?:fit|match|priority|preference|goal)|my\s+(?:preference|goal|priority|style)|work\s+for\s+(?:me|us))\b/iu;

const contactRelRe =
  /\s+(?:i|we|you|they|he|she|my|our|your|their|his|her|the|some|most|many|people|everyone|someone)\b/iu;
const listHeadNounRe =
  /\b(?:compan(?:y|ies)|startups?|firms?|orgs?|organizations?|enterprises?|employers?|businesses?|teams?|roles?|jobs?|positions?|workplaces?|cultures?|workweeks?|schedules?|environments?|shops?|places?|outfits?|groups?|brands?|vendors?|studios?|agencies?|labs?|ventures?|corporations?|gigs?)\b/giu;
const adverbAfterNounRe =
  /^(?:often|always|usually|still|really|also|just|only|never|rarely|typically|generally|normally|commonly|frequently|mostly|largely|actually|certainly|definitely|truly|clearly|simply|merely|already|currently|recently|increasingly|traditionally|historically)$/iu;

function stripHeadNounRelativeTail(text: string): string {
  for (const nounHit of text.matchAll(listHeadNounRe)) {
    const end = nounHit.index + nounHit[0].length;
    const afterNoun = text.slice(end).trim();
    if (afterNoun === '') {
      continue;
    }
    const words = afterNoun.split(/\s+/u);
    const firstAfter = words[0] ?? '';
    const secondAfter = words[1] ?? '';
    if (
      /^(?:and|or|nor)$/iu.test(firstAfter) ||
      finiteClauseVerbRe.test(firstAfter) ||
      (adverbAfterNounRe.test(firstAfter) && finiteClauseVerbRe.test(secondAfter))
    ) {
      continue;
    }
    return text.slice(0, end);
  }
  return text;
}

function commaGroupEnd(parts: ReadonlyArray<string>, start: number): number {
  const first = parts[start] ?? '';
  const hasNegVerb = negListVerbRe.test(first);
  let groupEnd = start;
  for (let j = start + 1; j < parts.length; j += 1) {
    const next = parts[j] ?? '';
    const headPart = next.split(listTailBreakRe, 1)[0]?.trim() ?? next;
    const cleanHead = stripHeadNounRelativeTail(headPart);
    if (coordConjStartRe.test(cleanHead)) {
      const rest = cleanHead.replace(coordConjStartRe, '').trim();
      return clauseBreakStartRe.test(rest) ? groupEnd : j;
    }
    if (clauseBreakStartRe.test(cleanHead)) {
      return groupEnd;
    }
    const inline = cleanHead.match(inlineCoordRe);
    if (inline) {
      const beforeConj = cleanHead.slice(0, inline.index ?? 0);
      const coordTail = (inline[1] ?? '').trim();
      if (!finiteClauseVerbRe.test(beforeConj)) {
        return clauseBreakStartRe.test(coordTail) ? groupEnd : j;
      }
    }
    const bareHead = cleanHead.split(contactRelRe, 1)[0] ?? cleanHead;
    if (cleanHead === '' || finiteClauseVerbRe.test(bareHead)) {
      return groupEnd;
    }
    if (hasNegVerb) {
      groupEnd = j;
    }
  }
  return groupEnd;
}

function splitCommaClauses(hardSeg: string): ReadonlyArray<string> {
  const parts = hardSeg
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length <= 1) {
    return parts;
  }
  const out: Array<string> = [];
  let i = 0;
  while (i < parts.length) {
    const end = commaGroupEnd(parts, i);
    out.push(end > i ? parts.slice(i, end + 1).join(', ') : (parts[i] ?? ''));
    i = end + 1;
  }
  return out;
}

function splitClauses(text: string): ReadonlyArray<string> {
  return text.split(hardSplitNoCommaRe).flatMap((seg) => splitCommaClauses(seg));
}

function hasCleftRelativeNegation(before: string, after: string): boolean {
  const relMatch = relOrPronRe.exec(after);
  if (!relMatch) {
    return false;
  }
  const leftOfRel = after.slice(0, relMatch.index);
  const copulaMatch = copulaRe.exec(leftOfRel);
  if (!copulaMatch) {
    return false;
  }
  if (positivePrefVerbRe.test(leftOfRel.slice(0, copulaMatch.index))) {
    return false;
  }
  if (leftOfRel.trim().split(/\s+/u).filter(Boolean).length > 8) {
    return false;
  }
  const tailBefore = before.split(/\b(?:and|or)\b/iu).at(-1) ?? before;
  if (positivePrefVerbRe.test(tailBefore) && /\b(?:and|or)\b/iu.test(leftOfRel)) {
    return false;
  }
  if (cleftBreakInLeftRe.test(leftOfRel.slice(copulaMatch.index))) {
    return false;
  }
  const rightOfRel = after.slice(relMatch.index + relMatch[0].length);
  const relClause =
    rightOfRel.split(/[.!?;,\n–—]+|\b(?:but|however|though|although|whereas)\b/iu, 1)[0] ??
    rightOfRel;
  if (cleftDoubleNegRe.test(relClause)) {
    return false;
  }
  return (
    (cleftOwnerRefRe.test(relClause) && negationCueRe.test(relClause)) ||
    cleftImpersonalNegRe.test(relClause)
  );
}

function hasTrailingNegation(before: string, after: string): boolean {
  if (hasCleftRelativeNegation(before, after)) {
    return true;
  }
  const hit = trailingCopulaNegRe.exec(after);
  if (!hit) {
    return false;
  }
  const between = after.slice(0, hit.index);
  if (subordinatorRe.test(between) || between.trim().split(/\s+/u).filter(Boolean).length > 8) {
    return false;
  }
  const tailBefore = before.split(/\b(?:and|or)\b/iu).at(-1) ?? before;
  return !(positivePrefVerbRe.test(tailBefore) && /\b(?:and|or)\b/iu.test(between));
}

const isNegatedInSegment = (seg: string, start: number, end: number): boolean =>
  negationCueRe.test(seg.slice(0, start)) ||
  hasTrailingNegation(seg.slice(0, start), seg.slice(end));

const negationCueGlobalRe = new RegExp(negationCueRe.source, 'giu');

const reversalNonTopicWords = wordSet(
  'am now today anymore longer recently currently instead rather actually really totally completely definitely honestly simply genuinely absolutely utterly just only still ever either neither both all any some none every what which who whom whose where when why too much many more less very quite well here there one ones thing things something anything nothing days nowadays lately presently forward prefer preferred preferring want wanted wanting like liked love loved enjoy enjoyed interest interested care cared consider considered join joined apply applied pick picked choose chose target targeted seek sought need needed fit match suit appeal work worked do did does done going used seem seems feel feels',
);

const reversalAdverbRe = /^(?!early$|family$|daily$|weekly$|monthly$|yearly$)[a-z]{3,}ly$/u;
const yearTokenRe = /^(?:19|20)\d{2}$/u;

const isPolarityTopicToken = (t: string): boolean =>
  !chatStopwords.has(t) &&
  !negationWordRe.test(t) &&
  !reversalNonTopicWords.has(t) &&
  !reversalAdverbRe.test(t) &&
  !yearTokenRe.test(t);

function clauseTopicStemsOf(seg: string): ReadonlyArray<string> {
  const stripped = seg.replace(negationCueGlobalRe, ' ');
  const stems: Array<string> = [];
  for (const match of stripped.toLowerCase().matchAll(/[\p{L}\p{N}]{2,}/gu)) {
    const token = match[0];
    if (!isPolarityTopicToken(token)) {
      continue;
    }
    stems.push(stemChatWord(token));
  }
  return stems;
}

const nonReversalNegRe = /\bnot\s+(?:just|only|merely|simply)\b/iu;

const anaphoricNegObjectRe =
  /\b(?:(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?on|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?clear\s+of|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?away\s+from|don['’]t\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join|apply)|do\s+not\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join|apply)|no\s+longer\s+(?:[a-z'’-]+\s+)?(?:want|prefer|like|target|seek|consider|join)|against|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|(?:uninterested|disinterested|not\s+(?:[a-z'’-]+\s+)?interested)\s+in)\s+(?:them|those|these|that|it)(?!\s+to\b)|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?out|pass(?:es|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?(?:up|over)|turn(?:s|ed|ing)?\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?down|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:them|those|these|that|it)\s+(?:[a-z'’-]+\s+)?off)\b/iu;

const negatedNegVerbRe =
  /\b(?:not|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|never|hardly|rarely|seldom)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|dislike(?:s|d)?|hate(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:on|up|over)|turn(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?down|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?off|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?clear\s+of|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?away\s+from)\b/iu;

const reversalSignalRe =
  /\b(?:avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d)?|dislike(?:s|d)?|refuse(?:s|d)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|uninterested|disinterested|opposed|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|done\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?away\s+from|pass(?:es|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?(?:on|up|over)|turn(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?down|(?:rule|filter|screen|weed)(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing)|wrote)\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?off|steer(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?(?:[a-z'’-]+\s+)?clear\s+of|opt(?:s|ed|ing)?\s+(?:[a-z'’-]+\s+)?out\s+of|anymore|no\s+longer|prefer(?:s|red|ring)?|want(?:s|ed|ing)?|like(?:s|d)?|love(?:s|d)?|enjoy(?:s|ed|ing)?|interest(?:s|ed|ing)?|care(?:s|d)?|consider(?:s|ed|ing)?|join(?:s|ed|ing)?|appl(?:y|ies|ied|ying)|pick(?:s|ed|ing)?|choos(?:e|es|ing)|chose|target(?:s|ed|ing)?|seek(?:s|ing)?|need(?:s|ed|ing)?|fit(?:s|ted|ting)?|match(?:es|ed|ing)?|suit(?:s|ed|ing)?|appeal(?:s|ed|ing)?|for\s+(?:me|us)|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|do|did|does)\b/iu;

const topicSwitchIntroRe =
  /^(?:as\s+(?:for|to)|regarding|concerning|(?:with|in)\s+(?:regards?|respect|reference)\s+to|in\s+terms\s+of|on\s+(?:the\s+)?(?:subject|topic|matter|question|issue|front)\s+of|when\s+it\s+comes\s+to|speaking\s+of|talking\s+(?:of|about)|turning\s+to|moving\s+on\s+to|about)\b/iu;

const frameTopicRe =
  /\b(?:remote|hybrid|on-?site|in-?office|early[-\s]?stage|growth[-\s]?stage|mid[-\s]?stage|late[-\s]?stage|pre[-\s]?seed|seed|series\s+[a-f]|startups?|public(?:ly)?\s+(?:traded|listed|compan(?:y|ies)|markets?|enterprises?)|established\s+(?:compan(?:y|ies)|enterprises?|orgs?)|big\s+tech|post[-\s]?ipo|enterprises?|agenc(?:y|ies)|consulting|consultanc(?:y|ies)|freelanc(?:e|ing)|contract(?:ing|or)?|staffing|recruiting|management|weekends?|travel|commut(?:e|ing)|crunch|burnout|on-?call)\b/iu;

const frameLeadRe =
  /^(?:at|in|on|for|by|as|from|since|until|till|during|after|before|over|under|to|into|through|throughout|within|beyond|despite|across|between|around|near|past|per|upon|toward|towards|among|along|following|because\s+of|regardless\s+of|irrespective\s+of|out\s+of|up\s+to|as\s+of|as\s+far\s+as|this|that|these|those|next|last|every|all|right|just|even|still|now|then|today|tonight|tomorrow|yesterday|lately|recently|currently|nowadays|presently|effective|henceforth|hereafter|otherwise|instead|meanwhile|long[-\s]?term|short[-\s]?term|near[-\s]?term|day[-\s]?to[-\s]?day|going[-\s]?forward|given|based|compared|considered|provided|granted|starting|beginning|commencing|moving|going|looking|heading|stepping|shifting|turning|pivoting|speaking|talking|putting|stating|being|having|considering|assuming|judging|taking|keeping|seeing|knowing|realizing|reflecting|thinking|weighing|counting|barring|pending|facing|entering|leaving|coming|returning|continuing|proceeding)\b|^(?!early\b|family\b)[a-z]{3,}ly\b/iu;

const subordFrameRe =
  /^(?:(?:if|when|whenever|while|whilst|wherever|although|though|unless|as|once|now\s+that|ever\s+since|since|after|before|because|given\s+that|considering\s+that|seeing\s+that)\s+(?:i|we|it|things|times|(?:(?:my|our)\s+)?(?:life|circumstances|priorities|goals|needs|plans|preferences|situation|career|focus|perspective|views|thinking)|the\s+(?:market|industry|economy|reorg|layoffs?|shift))\b|to\s+be\s+(?:honest|fair|frank|clear|candid|direct)\b|truth\s+be\s+told\b|that\s+said\b|all\s+things\s+considered\b)/iu;
const temporalGerundRe =
  /^(?:ever\s+since|since|after|before|while|whilst|when|upon|by)\s+[a-z]{3,}ing\b/iu;
const subordClauseWithSubjectRe =
  /^(?:ever\s+since|since|after|before|when|whenever|while|whilst|wherever|although|though|unless|if|once|now\s+that|because)\s+(?:the|my|our|a|an|this|that|these|those)\s+[a-z'’-]+\s+[a-z'’-]+/iu;
const subordLeadRe =
  /^(?:even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|if|when|whenever|while|whilst|wherever|although|though|unless|whereas|as|once|now\s+that|ever\s+since|since|after|before|because|given\s+that|considering\s+that|seeing\s+that)\b/iu;
const anaphoricRefRe = /\b(?:them|those|these|that|it|there)\b/iu;
const anaphoricStartTheirRe = new RegExp(
  `^(?:${subordLeadRe.source.slice(1)}|despite|regardless\\s+of|irrespective\\s+of)\\s+(?:their|they)\\b`,
  'iu',
);
const careerTopicSubjectLeadRe =
  /^(?:ever\s+since|since|after|before|because(?:\s+of)?|during|until|till|despite|following|given|regardless\s+of|irrespective\s+of|when|whenever|while|whilst|wherever|even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|although|though|unless|if|once|now\s+that)\s+(?:(?:the|my|our|this|that|these|those|a|an)\s+)?(?:(?:new|old|full|part|daily|weekly|long|short|local|big|large|small|tech|software|product|private|public|remote|hybrid)\s+)?(?:remote|hybrid|on-?site|in-?office|early|growth|mid|late|pre-?seed|seed|series|startup|public|established|big\s+tech|post-?ipo|enterprise|agenc|consulting|consultanc|freelanc|contract(?:ing|or)|staffing|recruiting|management|weekend|travel(?:ing)?|commut(?:e|ing)|crunch|burnout|on-?call)/iu;
const pastEmployerFrameRe =
  /^(?:because\s+of|since|after)\s+(?:my|our)\s+last\s+(?:startup|company|employer|firm|agency|enterprise|role|job)$/iu;
const topicSubjectLeadRe =
  /^(?:ever\s+since|since|after|before|because(?:\s+of)?|during|until|till|despite|following|given|regardless\s+of|irrespective\s+of|when|whenever|while|whilst|wherever|even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|although|though|unless|if|once|now\s+that)\s+(?:(?:the|my|our|this|that|these|those|a|an)\s+)?(?:(?!(?:i|we|you|they|he|she|it|working|switching|going|moving|leaving|joining|being|having|trying|starting|taking|picking|choosing|visiting|interviewing)\b)[a-z'’-]+\s+)?(?:(?!(?:i|we|you|they|he|she|it|working|switching|going|moving|leaving|joining|being|having|trying|starting|taking|picking|choosing|visiting|interviewing)\b)[a-z'’-]+\s+)?(?:remote|hybrid|on-?site|in-?office|early|growth|mid|late|pre-?seed|seed|series|startup|public|established|big\s+tech|post-?ipo|enterprise|agenc|consulting|consultanc|freelanc|contract|staffing|recruiting|management|weekend|travel|commut|crunch|burnout|on-?call|jobs?|roles?|positions?|teams?|offices?|schedules?|offers?)/iu;
const intransitiveNotInterestedRe =
  /\b(?:(?:not|no\s+longer|never)\s+(?:[a-z'’-]+\s+)?(?:interested|keen)|uninterested|disinterested|(?:no|zero)\s+(?:[a-z'’-]+\s+)?interest)\b(?!\s+in\s+(?!(?:it|them|that|those|these)\b))/iu;
const hasFrameNegation = (trimmed: string, anaphoric: boolean): boolean =>
  negationCueRe.test(trimmed) &&
  !(anaphoric && (negatedNegVerbRe.test(trimmed) || cleftDoubleNegRe.test(trimmed)));
const isTopicIntroFrame = (trimmed: string): boolean =>
  topicSwitchIntroRe.test(trimmed) ||
  (topicSubjectLeadRe.test(trimmed) && !pastEmployerFrameRe.test(trimmed));
function isFrameClause(seg: string): boolean {
  const trimmed = seg.trim();
  const words = trimmed.split(/\s+/u).filter(Boolean);
  const anaphoric =
    ((subordLeadRe.test(trimmed) && anaphoricRefRe.test(trimmed)) ||
      anaphoricStartTheirRe.test(trimmed)) &&
    !careerTopicSubjectLeadRe.test(trimmed);
  if (
    words.length === 0 ||
    words.length > 14 ||
    (!anaphoric && isTopicIntroFrame(trimmed)) ||
    (positivePrefVerbRe.test(trimmed) && !anaphoric) ||
    hasFrameNegation(trimmed, anaphoric)
  ) {
    return false;
  }
  if (subordFrameRe.test(trimmed) || anaphoric) {
    return true;
  }
  if (finiteClauseVerbRe.test(trimmed)) {
    return false;
  }
  return (
    pastEmployerFrameRe.test(trimmed) ||
    temporalGerundRe.test(trimmed) ||
    (frameLeadRe.test(trimmed) &&
      !frameTopicRe.test(trimmed) &&
      !subordClauseWithSubjectRe.test(trimmed))
  );
}

const isAnaphoricReversal = (seg: string): boolean =>
  negationCueRe.test(seg) &&
  !negatedNegVerbRe.test(seg) &&
  !cleftDoubleNegRe.test(seg) &&
  !nonReversalNegRe.test(seg) &&
  (anaphoricNegObjectRe.test(seg) ||
    intransitiveNotInterestedRe.test(seg) ||
    (!/\d/u.test(seg.replaceAll(/\b(?:19|20)\d{2}\b/gu, '')) &&
      reversalSignalRe.test(seg) &&
      clauseTopicStemsOf(seg).length === 0));

/** Tracks final positive vs negated stem polarity across chronologically ordered owner turns. */
export function polarityStemsOf(texts: ReadonlyArray<string>): {
  readonly positive: ReadonlySet<string>;
  readonly negated: ReadonlySet<string>;
} {
  const positive = new Set<string>();
  const negated = new Set<string>();
  let lastPositiveStems: Array<string> = [];
  for (const text of texts) {
    for (const seg of splitClauses(text.toLowerCase())) {
      if (isAnaphoricReversal(seg) && lastPositiveStems.length > 0) {
        for (const stemmed of lastPositiveStems) {
          negated.add(stemmed);
          positive.delete(stemmed);
        }
        lastPositiveStems = [];
        continue;
      }
      const clausePos: Array<string> = [];
      for (const match of seg.matchAll(/[\p{L}\p{N}]{2,}/gu)) {
        const token = match[0];
        if (chatStopwords.has(token) || negationWordRe.test(token)) {
          continue;
        }
        const stemmed = stemChatWord(token);
        if (isNegatedInSegment(seg, match.index, match.index + token.length)) {
          negated.add(stemmed);
          positive.delete(stemmed);
        } else {
          positive.add(stemmed);
          negated.delete(stemmed);
          if (isPolarityTopicToken(token)) {
            clausePos.push(stemmed);
          }
        }
      }
      const frameOnly = isFrameClause(seg);
      if (clausePos.length > 0 && !frameOnly) {
        lastPositiveStems = clausePos;
      } else if (clauseTopicStemsOf(seg).length > 0 && !frameOnly) {
        lastPositiveStems = [];
      }
    }
  }
  return { positive, negated };
}

/** Returns whether `pattern` ends in a non-negated state across chronologically ordered turns. */
export function hasActivePositiveMatch(
  texts: ReadonlyArray<string>,
  pattern: RegExp,
  alsoPositive?: (text: string) => boolean,
): boolean {
  let active = false;
  let lastClausePositive = false;
  for (const text of texts) {
    for (const seg of splitClauses(text)) {
      const hits = [...seg.matchAll(new RegExp(pattern.source, 'giu'))];
      if (hits.length > 0) {
        for (const match of hits) {
          active = !isNegatedInSegment(seg, match.index, match.index + match[0].length);
        }
        lastClausePositive = active;
      } else if (lastClausePositive && isAnaphoricReversal(seg)) {
        active = false;
        lastClausePositive = false;
      } else if (clauseTopicStemsOf(seg).length > 0 && !isFrameClause(seg)) {
        lastClausePositive = false;
      }
    }
    if (alsoPositive?.(text)) {
      active = true;
      lastClausePositive = true;
    }
  }
  return active;
}
