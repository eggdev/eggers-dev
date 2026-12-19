import { flattenChatParentheticalHedges } from '@repo/chat/service/studio-polarity-cleft';
import { chatCmpNegGuard, splitChatCausalSo } from '@repo/chat/service/studio-polarity-heads';

/**
 * Clause splitting, subordinate/concessive frame classification, and plural
 * entity tracking for Studio chat polarity grounding.
 */

const hardSplitGlobalRe =
  /[.!?;—\n]+|(?<!\b(?:pay|work|billing|fiscal|calendar|school|academic|tax|business|trading|market|sprint|release|budget|shift|rotation|grace|trial|probation|notice|lockup|vesting|cooling|waiting|holding|quiet|blackout|early|late|mid|pre|post|seed|growth|full|part|long|short|half|quarter|self|co|non|cross|multi|inter|intra|in|on|off|sub|re|un|de|over|under|out|up|back|front|end|real|run|build|compile|client|server|user|rent|debt|risk|error|bug|zero|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|day|week|month|year|hour|bi|tri|semi))–|–(?!(?:periods?|weeks?|months?|years?|days?|hours?|cycles?|terms?|sprints?|quarters?|halves?|stages?|time|times|term|size|sized|profit|profits|employed|founder|founders|founded|founding|worker|workers|functional|house|site|office|call|facing|free|stack|end|source|line|scale|based|led|first|only|wide|long|round|day|week|month|year)\b)|\b(?:but|however(?![-\u2010-\u2013])|yet)\b|(?=\b(?:because|since|while|whilst|whenever(?![-\u2010\u2011])|wherever(?![-\u2010\u2011])|whereas|even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|although|though|unless)\b)|(?=\bas\s+(?:i|we|they|it|things|some|most|many|people|others)\b)|\band\s+(?=(?:i|we|my|our|instead|only|not|no|never|have|has|had|am|is|are|was|were|will|would|can|could|should|did|does|(?:also|still)(?!\s+(?:[a-z]{3,}ly\s+)?(?!(?:during|including|excluding|regarding|concerning|following|pending|according|barring|something|anything|everything|nothing|morning|evening|spring|string|bring|cling|fling|sling|sting|swing|wring|thing|bling)\b)(?:[a-z]{2,}[-\u2010-\u2013])?[a-z]{2,}ing\b))\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|ruled|filtered|screened|weeded|counted|phased|closed|passed|turned|crossed|written|wrote|struck|scratched|cast|set|put|left|steered|opted|stopped|quit|ceased|ditched|abandoned|excluded|dismissed|eschewed|shunned|boycotted|opposed|don['’]t|do\s+not|never)\b(?![-\u2010\u2011]))|\bor\s+(?=(?:i|we|my|our|not|no|never|have|has|had|am|is|are|was|were|will|would|can|could|should|did|does)\b|(?:want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|ruled|filtered|screened|weeded|counted|phased|closed|passed|turned|crossed|written|wrote|struck|scratched|cast|set|put|left|steered|opted|stopped|quit|ceased|ditched|abandoned|excluded|dismissed|eschewed|shunned|boycotted|opposed|don['’]t|do\s+not|never)\b(?![-\u2010\u2011]))/giu;

const listTailBreakRe =
  /[([]|\b(?:that|which|whichever|who|whoever|whom|whomever|whose|where|wherever|wherein|whereby|when|whenever|while|whilst|because|since|as|if|unless|although|though|despite|so|until|before|after|even\s+(?:if|though|when|whenever|while|whilst|where|wherever|as|after|before|since))\b(?!-)/iu;

const clauseBreakStartRe =
  /^(?:not|no|never|neither|nor|without|except|rather|instead|i|we|my|our|it|that|this|they|there|actually|only|(?:still|also)(?!\s+(?:[a-z]{3,}ly\s+)?(?!(?:during|including|excluding|regarding|concerning|following|pending|according|barring|something|anything|everything|nothing|morning|evening|spring|string|bring|cling|fling|sling|sting|swing|wring|thing|bling)\b)(?:[a-z]{2,}[-\u2010-\u2013])?[a-z]{2,}ing\b)|want|prefer|like|love|enjoy|prioriti[sz]\w*|focus\w*|care|need|seek\w*|valu\w*|avoid\w*|skip\w*|hate|dislike|refuse|reject|oppose\w*|don['’]t|do\s+not)\b/iu;

const coordConjStartRe = /^(?:and|or|nor)\b/iu;
const inlineCoordRe = /(?<!\s)\s+(?:and|or|nor)\s+(\S[\s\S]*)$/iu;

const listGap8 = (stop: string) =>
  `(?:(?!(?:${stop}|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|shall|should|must|but|however|yet|while|though|although)(?=\\s))[\\p{L}\\p{N}/&+#'’\\u2010\\u2011-]+\\s+){0,8}?`;
const negListVerbRe = new RegExp(
  String.raw`\b(?:yet\s+to|avoid(?:s|ed|ing)?|skip(?:s|ped|ping)?|hate(?:s|d|ing)?|dislike(?:s|d|ing)?|refuse(?:s|d|ing)?|reject(?:s|ed|ing)?|oppose(?:s|d|ing)?|dismiss(?:es|ed|ing)?|eschew(?:s|ed|ing)?|shun(?:s|ned|ning)?|boycott(?:s|ed|ing)?|uninterested|disinterested|against|averse|reluctant|hesitant|unwilling|lack(?:s|ed|ing)?|hardly|barely|scarcely|rarely|seldom|exclud(?:e|ed|es|ing)|except(?:ing)?|done\s+with|finished\s+with|through\s+with|tired\s+of|sick\s+of|fed\s+up\s+with|burn(?:ed|t)\s+out\s+(?:on|from|by)|(?:stay|walk|step|back|mov)(?:s|ed|es|ing)?\s+${listGap8('away')}away\s+from|pass(?:es|ed|ing)?\s+${listGap8('on|up|over')}(?:on|up|over)|turn(?:s|ed|ing)?\s+${listGap8('down')}down|(?:rul(?:e|es|ed|ing)|(?:filter|screen|weed|count)(?:s|ed|ing)?|phas(?:e|es|ed|ing)|clos(?:e|es|ed|ing))\s+${listGap8('out')}out|(?:cross(?:es|ed|ing)?|writ(?:e|es|ing|ten)|wrote|stri(?:ke|kes|king)|struck|scratch(?:es|ed|ing)?)\s+${listGap8('off')}off|(?:cast(?:s|ing)?|set(?:s|ting)?|put(?:s|ting)?)\s+${listGap8('aside')}aside|(?:leav(?:e|es|ing)|left)\s+${listGap8('out')}out|steer(?:s|ed|ing)?\s+${listGap8('clear')}clear\s+of|opt(?:s|ed|ing)?\s+${listGap8('out')}out\s+of|neither|without|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|couldn['’]t|mustn['’]t|(?:isn|aren|wasn|weren)['’]t${chatCmpNegGuard}|haven['’]t|hasn['’]t|hadn['’]t|not${chatCmpNegGuard}|never|no\s+longer)\b|\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|zero|little|none)\b[^,]{1,48}\b(?:in|for|to|on|at|of|toward|towards|about|regarding|with)\b|\b(?:i|we|have|has|had|want(?:s|ed)?|seek(?:s|ing)?|need(?:s|ed)?|feel(?:s)?|hold(?:s)?|take(?:s)?|accept(?:s)?|consider(?:s)?|join(?:s)?|entertain(?:s)?)\b[^,]{0,24}\b(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|zero|little)\b|^(?:no(?!\s+(?:more|less|fewer|greater|higher|lower|worse|better|later|earlier|longer|shorter|larger|smaller|faster|slower)\s+than\b)|zero)\s+(?:early|seed|pre-?seed|series|growth|late|public|private|big|large|small|legacy|enterprise|agency|consulting)\b`,
  'iu',
);

export const finiteClauseVerbRe =
  /\b(?:is|are|was|were|will|would|can|could|may|might|should|has|have|had|am|prefer\w*|want\w*|likes|liked|love\w*|need\w*|seek\w*|valu\w*)\b/iu;

const contactRelRe =
  /(?<!\s)\s+(?:i|we|you|they|he|she|my|our|your|their|his|her|the|some|most|many|people|everyone|someone)\b/iu;
const listHeadNounRe =
  /\b(?:compan(?:y|ies)|startups?|firms?|orgs?|organizations?|enterprises?|employers?|businesses?|teams?|roles?|jobs?|positions?|workplaces?|cultures?|workweeks?|schedules?|environments?|shops?|places?|outfits?|groups?|brands?|vendors?|studios?|agencies?|labs?|ventures?|corporations?|gigs?)\b/giu;
const adverbAfterNounRe =
  /^(?:often|always|usually|still|really|also|just|only|never|rarely|typically|generally|normally|commonly|frequently|mostly|largely|actually|certainly|definitely|truly|clearly|simply|merely|already|currently|recently|increasingly|traditionally|historically)$/iu;

const nextTwoWordsRe = /\s*(\S+)(?:\s+(\S+))?/uy;

function stripHeadNounRelativeTail(text: string): string {
  for (const nounHit of text.matchAll(listHeadNounRe)) {
    const end = nounHit.index + nounHit[0].length;
    nextTwoWordsRe.lastIndex = end;
    const nextWords = nextTwoWordsRe.exec(text);
    const firstAfter = nextWords?.[1] ?? '';
    if (firstAfter === '') {
      continue;
    }
    const secondAfter = nextWords?.[2] ?? '';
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

function commaGroupEnd(
  parts: ReadonlyArray<string>,
  start: number,
): { readonly end: number; readonly scannedTo: number; readonly hasNegVerb: boolean } {
  const first = parts[start] ?? '';
  const hasNegVerb = negListVerbRe.test(first);
  let groupEnd = start;
  for (let j = start + 1; j < parts.length; j += 1) {
    const next = parts[j] ?? '';
    const headPart = next.split(listTailBreakRe, 1)[0]?.trim() ?? next;
    const cleanHead = stripHeadNounRelativeTail(headPart);
    if (coordConjStartRe.test(cleanHead)) {
      const rest = cleanHead.replace(coordConjStartRe, '').trim();
      return {
        end: clauseBreakStartRe.test(rest) ? groupEnd : j,
        scannedTo: j,
        hasNegVerb,
      };
    }
    if (clauseBreakStartRe.test(cleanHead)) {
      return { end: groupEnd, scannedTo: j, hasNegVerb };
    }
    const inline = cleanHead.match(inlineCoordRe);
    if (inline) {
      const beforeConj = cleanHead.slice(0, inline.index ?? 0);
      const coordTail = (inline[1] ?? '').trim();
      if (!finiteClauseVerbRe.test(beforeConj)) {
        return {
          end: clauseBreakStartRe.test(coordTail) ? groupEnd : j,
          scannedTo: j,
          hasNegVerb,
        };
      }
    }
    const bareHead = cleanHead.split(contactRelRe, 1)[0] ?? cleanHead;
    if (cleanHead === '' || finiteClauseVerbRe.test(bareHead)) {
      return { end: groupEnd, scannedTo: j, hasNegVerb };
    }
    if (hasNegVerb) {
      groupEnd = j;
    }
  }
  return { end: groupEnd, scannedTo: parts.length, hasNegVerb };
}

export type FrameClauseChecks = {
  readonly hasPositivePref: boolean;
  readonly hasFiniteVerb: boolean;
  readonly hasNegation: boolean;
  readonly hasCancelledNeg: boolean;
};

const topicSwitchIntroRe =
  /^(?:as\s+(?:for|to)|regarding|concerning|(?:with|in)\s+(?:regards?|respect|reference)\s+to|in\s+terms\s+of|on\s+(?:the\s+)?(?:subject|topic|matter|question|issue|front)\s+of|when\s+it\s+comes\s+to|speaking\s+of|talking\s+(?:of|about)|turning\s+to|moving\s+on\s+to|about)\b/iu;

const frameTopicRe =
  /\b(?:remote|hybrid|on-?site|in-?office|early[-\s]?stage|growth[-\s]?stage|mid[-\s]?stage|late[-\s]?stage|pre[-\s]?seed|seed|series\s+[a-f]|startups?|public(?:ly)?\s+(?:traded|listed|compan(?:y|ies)|markets?|enterprises?)|established\s+(?:compan(?:y|ies)|enterprises?|orgs?)|big\s+tech|post[-\s]?ipo|enterprises?|agenc(?:y|ies)|consulting|consultanc(?:y|ies)|freelanc(?:e|ing)|contract(?:ing|or)?|staffing|recruiting|management|weekends?|travel|commut(?:e|ing)|crunch|burnout|on-?call)\b/iu;

const frameLeadRe =
  /^(?:at|in|on|for|by|as|from|since|until|till|during|after|before|over|under|to|into|through|throughout|within|beyond|despite|across|between|around|near|past|per|upon|toward|towards|among|along|following|because\s+of|regardless\s+of|irrespective\s+of|out\s+of|up\s+to|this|that|these|those|next|last|every|all|right|just|even|still|now|then|today|tonight|tomorrow|yesterday|lately|recently|currently|nowadays|presently|effective|henceforth|hereafter|otherwise|instead|meanwhile|long[-\s]?term|short[-\s]?term|day[-\s]?to[-\s]?day|going[-\s]?forward|given|based|compared|considered|provided|granted|starting|beginning|commencing|moving|going|looking|heading|stepping|shifting|turning|pivoting|speaking|talking|putting|stating|being|having|considering|assuming|judging|taking|keeping|seeing|knowing|realizing|reflecting|thinking|weighing|counting|barring|pending|facing|entering|leaving|coming|returning|continuing|proceeding)\b|^(?!early\b|family\b)[a-z]{3,}ly\b/iu;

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
  `^(?:${subordLeadRe.source.slice(1)}|despite|in\\s+spite\\s+of|because\\s+of|due\\s+to|owing\\s+to|thanks\\s+to|regardless\\s+of|irrespective\\s+of|even\\s+(?:with|without|at|in|on|for|from|despite|given|under|over)|given|with|without|for|over|about|aside\\s+from|apart\\s+from|except\\s+for|beyond|under|from)\\s+(?:their|they)\\b`,
  'iu',
);
const concessiveLeadRe =
  /^(?:even\s+(?:if|though|when|whenever|while|whilst|with|without)|although|though|despite|in\s+spite\s+of|regardless\s+of|irrespective\s+of|no\s+matter)\b/iu;
const concessiveOwnerRe =
  /^(?:even\s+(?:if|though|when|whenever|while|whilst|with|without)|although|though|despite|in\s+spite\s+of|regardless\s+of|irrespective\s+of|no\s+matter)\s+(?:my|our)\b/iu;
const careerTopicSubjectLeadRe =
  /^(?:ever\s+since|since|after|before|because(?:\s+of)?|during|until|till|despite|following|given|regardless\s+of|irrespective\s+of|when|whenever|while|whilst|wherever|even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|although|though|unless|if|once|now\s+that)\s+(?:(?:the|my|our|this|that|these|those|a|an)\s+)?(?:(?:new|old|full|part|daily|weekly|long|short|local|big|large|small|tech|software|product|private|public|remote|hybrid)\s+)?(?:remote|hybrid|on-?site|in-?office|early|growth|mid|late|pre-?seed|seed|series|startup|public|established|big\s+tech|post-?ipo|enterprise|agenc|consulting|consultanc|freelanc|contract(?:ing|or)|staffing|recruiting|management|weekend|travel(?:ing)?|commut(?:e|ing)|crunch|burnout|on-?call)/iu;
const pastEmployerFrameRe =
  /^(?:because\s+of|since|after)\s+(?:my|our)\s+last\s+(?:startup|company|employer|firm|agency|enterprise|role|job)$/iu;
const topicSubjectLeadRe =
  /^(?:ever\s+since|since|after|before|because(?:\s+of)?|during|until|till|despite|following|given|regardless\s+of|irrespective\s+of|when|whenever|while|whilst|wherever|even\s+(?:though|if|when|whenever|while|whilst|where|wherever|as|after|before|since)|although|though|unless|if|once|now\s+that)\s+(?:(?:the|my|our|this|that|these|those|a|an)\s+)?(?:(?!(?:i|we|you|they|he|she|it|working|switching|going|moving|leaving|joining|being|having|trying|starting|taking|picking|choosing|visiting|interviewing)\b)[a-z'’-]+\s+)?(?:(?!(?:i|we|you|they|he|she|it|working|switching|going|moving|leaving|joining|being|having|trying|starting|taking|picking|choosing|visiting|interviewing)\b)[a-z'’-]+\s+)?(?:remote|hybrid|on-?site|in-?office|early|growth|mid|late|pre-?seed|seed|series|startup|public|established|big\s+tech|post-?ipo|enterprise|agenc|consulting|consultanc|freelanc|contract|staffing|recruiting|management|weekend|travel|commut|crunch|burnout|on-?call|jobs?|roles?|positions?|teams?|offices?|schedules?|offers?)/iu;

const pluralEntityNounRe =
  /\b(?:companies|startups|firms|orgs|organizations|enterprises|employers|businesses|teams|roles|jobs|positions|workplaces|cultures|schedules|environments|shops|places|outfits|groups|brands|vendors|studios|agencies|labs|ventures|corporations|gigs|consultancies|offers|projects|systems|products|services|markets|industries|clients|customers|founders|managers|engineers|developers|candidates|recruiters|weekends|hours|days|perks|benefits|salaries|offices)\b/iu;

const pluralEmployerAttrRe =
  /\b(?:benefits|perks|salaries|hours|days|offices|schedules|cultures|environments|teams|offers)\b/iu;

const nonAttrPluralNounRe =
  /\b(?:companies|startups|firms|orgs|organizations|enterprises|employers|businesses|workplaces|shops|places|outfits|groups|brands|vendors|studios|agencies|labs|ventures|corporations|consultancies|projects|systems|products|services|markets|industries|clients|customers|founders|managers|engineers|developers|candidates|recruiters|weekends)\b/iu;

const ownerAnyRefRe = /\b(?:i|we|me|us|my|our)\b/iu;
const ownerPossNonEntity =
  "(?:my|our)\\s+(?!(?:companies|startups|firms|orgs|organizations|enterprises|employers|businesses|teams|roles|jobs|positions|clients|customers|founders|managers|engineers|developers|candidates|recruiters|friends|colleagues|coworkers|peers)\\b)[a-z'’-]+";
const ownerExpUnit = `(?:me|us|${ownerPossNonEntity})`;
const ownerExpCoordTail = `(?:me|us|${ownerPossNonEntity}|(?:i|we)(?=\\s*(?:[,.;!?–—]|$|\\b(?:too|anymore|nowadays|as\\s+well)\\b)))`;
const ownerExpObjExpr = `${ownerExpUnit}(?:(?:,\\s+${ownerExpUnit}){0,2},?\\s+(?:and|or)\\s+${ownerExpCoordTail})?`;
const freeRelBlocked =
  'companies|startups?|firms?|orgs?|organizations?|enterprises?|employers?|businesses?|teams?|roles?|jobs?|positions?|remote|hybrid|on-?site|in-?office|early|growth|mid|late|pre-?seed|seed|series|public|established|agencies|consulting|weekends?|benefits?|perks?|salaries|hours|days|offices?|schedules?|cultures?|environments?|offers?|friends|colleagues|coworkers|peers|clients|customers|founders|managers|engineers|developers|candidates|recruiters';
const freeRelListItem = `(?:(?:my|our)\\s+)?(?!(?:${freeRelBlocked})\\b)[a-z'’-]+`;
const ownerFreeRelSubj = `(?:(?:i|we)(?:['’](?:m|re|ve|d|ll))?|${ownerPossNonEntity})(?:(?:,\\s+${freeRelListItem}){0,2},?\\s+(?:and|or)\\s+(?:i|we|${freeRelListItem}))?`;
const freeRelWord = `(?:(?!(?:${freeRelBlocked})\\b)[a-z'’-]+)`;
const freeRelIntro =
  '(?:what|how|(?:something|anything|everything|nothing|(?:the\\s+)?(?:ones?|things?|kind|type|sort|level|quality)|a\\s+thing)(?:\\s+(?:that|which))?)';
const impersonalMidWord = `(?:(?!(?:i|we|my|our|${freeRelBlocked})\\b)[a-z'’-]+\\s+)`;
const ownerFreeRelExpr = `${freeRelIntro}\\s+${ownerFreeRelSubj}(?:\\s+${freeRelWord}){1,7}|what\\s+(?:${impersonalMidWord}){0,3}(?:work(?:s|ed)?|matter(?:s|ed)?|fit(?:s|ted)?|suit(?:s|ed)?|mak(?:e|es|ing)\\s+sense|made\\s+sense)(?:\\s+(?:${impersonalMidWord}){0,2}(?:for|to)\\s+${ownerExpObjExpr})?`;
const expTargetExpr = `(?:${ownerExpObjExpr}|${ownerFreeRelExpr})`;
const ownerExpPrepRe = new RegExp(
  String.raw`\b(?:(?:for|to|from|with|suit(?:s|ed|ing)?|fit(?:s|ted|ting)?|match(?:es|ed|ing)?|meet(?:s|ing)?|met|satisf(?:y|ies|ied|ying)|align(?:s|ed|ing)?\s+with|work(?:s|ed|ing)?\s+for|appeal(?:s|ed|ing)?\s+to|matter(?:s|ed)?\s+to)\s+${expTargetExpr}|${ownerFreeRelExpr})\b`,
  'giu',
);

export const stripOwnerExperiencer = (text: string): string => text.replaceAll(ownerExpPrepRe, ' ');

const leadingCoordWordRe = /^(?:and|or)\b/iu;
const commaGlobalRe = /,/gu;
const chatAdvYetAfterRe = /^\s*(?:$|[.,;:!?)\]"'”’]|to\b)/iu;
const chatAdvYetPrepAfterRe =
  /^\s*(?:in|on|at|for|with|by|from|across|under|over|as|of|during|within)\b/iu;
const chatAdvYetDelimRe = /[.!?;,\n–—]/gu;
const chatAdvYetBreakBeforeRe = /(?:[,;–—]\s*|\band\s+)$/iu;
const chatAdvYetNegWordRe =
  /\b(?:not|never|nor|neither|cannot|hardly|barely|scarcely|without|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|shouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const chatAdvYetBeforeEndRe =
  /(?:\b(?:not|never|nor|neither|cannot|hardly|barely|scarcely|without|as(?:\s+of)?|have|has|had|am|is|are|was|were|do|does|did|will|would|can|could|may|might|should)|n['’]t)(?:\s+(?:[a-z'’-]{3,}ly|even|just|quite|still|really|fully|actually|only|ever|very|so|too|almost|nearly|truly|more|less|as(?:\s+of)?)){0,2}\s*$/iu;

function isChatAdverbialYet(text: string, index: number): boolean {
  const windowBefore = text.slice(Math.max(0, index - 80), index);
  if (chatAdvYetBreakBeforeRe.test(windowBefore)) {
    return false;
  }
  const windowAfter = text.slice(index + 3, index + 43);
  if (chatAdvYetAfterRe.test(windowAfter)) {
    return true;
  }
  let lastDelim = -1;
  for (const hit of windowBefore.matchAll(chatAdvYetDelimRe)) {
    lastDelim = hit.index;
  }
  const prior = windowBefore.slice(lastDelim + 1);
  if (prior.trim() === '') {
    return false;
  }
  return (
    chatAdvYetBeforeEndRe.test(prior) ||
    (chatAdvYetPrepAfterRe.test(windowAfter) && chatAdvYetNegWordRe.test(prior))
  );
}

/** Splits `sentence` preserving delimiters while keeping adverbial `yet` inside its clause. */
export function splitChatDelimKeepingAdverbialYet(
  text: string,
  delimGlobalRe: RegExp,
): Array<string> {
  const out: Array<string> = [];
  let pos = 0;
  for (const m of text.matchAll(delimGlobalRe)) {
    if (m[0].length === 0 && m.index === pos) {
      continue;
    }
    if (/^yet$/iu.test(m[0].trim()) && isChatAdverbialYet(text, m.index)) {
      continue;
    }
    out.push(text.slice(pos, m.index), m[0]);
    pos = m.index + m[0].length;
  }
  out.push(text.slice(pos));
  return out;
}

const liveRelBeforeRe = /\blive(?:\s+[a-z'’\u2010\u2011-]{1,20}){0,4}\s+$/iu;
const liveRelAtRe = /^(?:wherever|whenever|however)(?![-\u2010\u2011])\b/iu;
const isLiveRelativeSplit = (text: string, idx: number, matchText: string): boolean =>
  (matchText === ''
    ? liveRelAtRe.test(text.slice(idx, idx + 12))
    : /^however$/iu.test(matchText)) &&
  liveRelBeforeRe.test(text.slice(Math.max(0, idx - 64), idx));

function splitRespectingExpSpans(
  text: string,
  delimRe: RegExp,
  shouldSkip: (matchText: string) => boolean,
): Array<string> {
  const expSpans = [...text.matchAll(ownerExpPrepRe)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }));
  const out: Array<string> = [];
  let pos = 0;
  let sIdx = 0;
  for (const m of text.matchAll(delimRe)) {
    if (m[0].length === 0 && m.index === pos) {
      continue;
    }
    if (
      (/^yet$/iu.test(m[0]) && isChatAdverbialYet(text, m.index)) ||
      isLiveRelativeSplit(text, m.index, m[0])
    ) {
      continue;
    }
    while (sIdx < expSpans.length && (expSpans[sIdx]?.end ?? 0) <= m.index) {
      sIdx += 1;
    }
    const span = expSpans[sIdx];
    if (span && shouldSkip(m[0]) && m.index >= span.start && m.index < span.end) {
      continue;
    }
    out.push(text.slice(pos, m.index));
    pos = m.index + m[0].length;
  }
  out.push(text.slice(pos));
  return out;
}

function splitCommaClauses(hardSeg: string): ReadonlyArray<string> {
  const parts = splitRespectingExpSpans(hardSeg, commaGlobalRe, () => true)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length <= 1) {
    return parts;
  }
  const out: Array<string> = [];
  let i = 0;
  let deadEnd = -1;
  while (i < parts.length) {
    const cur = parts[i] ?? '';
    if (i < deadEnd && !negListVerbRe.test(cur)) {
      out.push(cur);
      i += 1;
      continue;
    }
    const { end, scannedTo, hasNegVerb } = commaGroupEnd(parts, i);
    if (!hasNegVerb && end === i) {
      deadEnd = Math.max(deadEnd, scannedTo);
    }
    out.push(end > i ? parts.slice(i, end + 1).join(', ') : cur);
    i = end + 1;
  }
  return out;
}

/** Splits `text` into comma-preserving polarity clauses without breaking coordinated lists. */
export function splitClauses(text: string): ReadonlyArray<string> {
  return splitRespectingExpSpans(flattenChatParentheticalHedges(text), hardSplitGlobalRe, (tok) =>
    leadingCoordWordRe.test(tok),
  )
    .flatMap(splitChatCausalSo)
    .flatMap((seg) => splitCommaClauses(seg));
}

const externalModRe = /\b(?:external|outside|third-?party|independent|freelance|agency)\b/iu;

const bareDefiniteRoleSubordRe = new RegExp(
  `^${subordLeadRe.source.slice(1)}\\s+the\\s+(?:[a-z'’-]+\\s+)?(?:roles|jobs|positions|gigs)\\b`,
  'iu',
);

const ownerPronounRe = /\b(?:i|we)\b/iu;

const isSubordEmployerAttrOnly = (trimmed: string): boolean =>
  subordLeadRe.test(trimmed) &&
  !ownerAnyRefRe.test(stripOwnerExperiencer(trimmed)) &&
  !careerTopicSubjectLeadRe.test(trimmed) &&
  !externalModRe.test(trimmed) &&
  !nonAttrPluralNounRe.test(trimmed) &&
  (pluralEmployerAttrRe.test(trimmed) || bareDefiniteRoleSubordRe.test(trimmed));

/** Whether `seg` names a plural preference target that plural anaphors (`them`/`those`) resolve to. */
export function isPluralTargetClause(seg: string): boolean {
  const trimmed = seg.trim();
  return pluralEntityNounRe.test(trimmed) && !isSubordEmployerAttrOnly(trimmed);
}

const hasFrameNegation = (
  trimmed: string,
  checks: FrameClauseChecks,
  frameExempt: boolean,
): boolean =>
  checks.hasNegation &&
  !(
    frameExempt &&
    (checks.hasCancelledNeg || !ownerPronounRe.test(stripOwnerExperiencer(trimmed)))
  );

const isTopicIntroFrame = (trimmed: string): boolean =>
  topicSwitchIntroRe.test(trimmed) ||
  (topicSubjectLeadRe.test(trimmed) && !pastEmployerFrameRe.test(trimmed));

function isFrameExempt(trimmed: string, hasPositivePref: boolean): boolean {
  const anaphoric =
    ((subordLeadRe.test(trimmed) && anaphoricRefRe.test(trimmed)) ||
      anaphoricStartTheirRe.test(trimmed)) &&
    !careerTopicSubjectLeadRe.test(trimmed);
  const concessive =
    concessiveLeadRe.test(trimmed) &&
    !careerTopicSubjectLeadRe.test(trimmed) &&
    !concessiveOwnerRe.test(trimmed);
  const pluralAttrSubord = !hasPositivePref && isSubordEmployerAttrOnly(trimmed);
  return anaphoric || concessive || pluralAttrSubord;
}

/** Whether `seg` only frames context rather than introducing a standalone polarity target. */
export function isFrameClause(seg: string, checks: FrameClauseChecks): boolean {
  const trimmed = seg.trim();
  const words = trimmed.split(/\s+/u).filter(Boolean);
  const frameExempt = isFrameExempt(trimmed, checks.hasPositivePref);
  if (
    words.length === 0 ||
    words.length > 18 ||
    (!frameExempt && isTopicIntroFrame(trimmed)) ||
    (checks.hasPositivePref && !frameExempt) ||
    hasFrameNegation(trimmed, checks, frameExempt)
  ) {
    return false;
  }
  if (subordFrameRe.test(trimmed) || frameExempt) {
    return true;
  }
  if (checks.hasFiniteVerb) {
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
