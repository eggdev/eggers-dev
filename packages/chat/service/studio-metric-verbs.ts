/**
 * Syntactic predicate-verb detection so pre-nominal NP modifiers like
 * `my build automation` are not treated as finite action verbs in fronted chat scopes.
 */

const agentNounExpr =
  'teams?|squads?|groups?|orgs?|organizations?|units?|divisions?|depts?|departments?|crews?|pods?|guild|staff|engineers?|developers?|architects?|leads?|managers?|directors?|founders?|partners?|colleagues?|peers?|coworkers?|members?|analysts?|scientists?|researchers?|designers?|sres?|ops|devops';

const npDetEndRe = /(?:^|[\s(])(?:my|our|the|a|an|this|that|these|those|his|her|their)$|['’]s?$/iu;
const npHeadNounRe = new RegExp(String.raw`^(?:${agentNounExpr})$`, 'iu');
const subjAgentEndRe = new RegExp(
  String.raw`\b(?:i|we|you|they|he|she|devs?|people|${agentNounExpr})$`,
  'iu',
);
const pluralSubjEndRe =
  /\b(?:i|we|you|they|teams|squads|groups|orgs|organizations|units|divisions|departments|crews|pods|staff|engineers|developers|architects|leads|managers|directors|founders|partners|colleagues|peers|coworkers|members|analysts|scientists|researchers|designers|sres|devs|people)$/iu;
const npBreakWordRe =
  /^(?:my|our|the|a|an|this|that|these|those|his|her|their|i|we|you|they|he|she|to|for|in|at|on|from|with|by|into|onto|across|during|over|under|is|are|was|were|be|been|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must)$/iu;
const pastFiniteActionRe =
  /^(?:cut|ran|led|drove|grew|fell|shrank|shrunk|built|kept|driven|grown|fallen)$/iu;

const chatNpLeadDetRe = /^(?:my|our|the|a|an|this|that|these|those|his|her|their)\s+/iu;

function isPreNominalModifier(before: string, after: string): boolean {
  if (subjAgentEndRe.test(before)) {
    return false;
  }
  const afterWords = after.split(/\s+/u).filter(Boolean);
  return (
    afterWords.length >= 1 &&
    afterWords.length <= 6 &&
    npHeadNounRe.test(afterWords.at(-1) ?? '') &&
    afterWords.every((w) => !npBreakWordRe.test(w))
  );
}

/** Whether `clause` contains a real action predicate rather than an NP modifier like `my build automation`. */
export function hasChatClauseActionVerb(clause: string, actionGlobalRe: RegExp): boolean {
  for (const m of clause.matchAll(actionGlobalRe)) {
    if (clause[m.index - 1] === '-' || clause[m.index + m[0].length] === '-') {
      continue;
    }
    const word = m[0].toLowerCase();
    if (word.endsWith('ing')) {
      continue;
    }
    const before = clause.slice(0, m.index).trim();
    const after = clause.slice(m.index + m[0].length).trim();
    if (npDetEndRe.test(before) || isPreNominalModifier(before, after)) {
      continue;
    }
    const isPastOrThirdSg =
      pastFiniteActionRe.test(word) ||
      word.endsWith('ed') ||
      (word.endsWith('s') && !word.endsWith('ss'));
    if (isPastOrThirdSg || (after !== '' && pluralSubjEndRe.test(before))) {
      return true;
    }
  }
  return false;
}

const chatNonAuxFiniteRe =
  /\b(?:became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;
const chatEndsWithAuxRe =
  /\b(?:have|has|had|am|is|are|was|were|be|been|do|does|did|will|would|can|could|may|might|shall|should|must)$/iu;
const chatPronounActionRe = /\b(?:i|we|they|he|she)\s+[a-z'’-]{3,}(?:ed|ing)\b/iu;

/** Whether `clause` contains a completed finite predicate rather than a bare dangling auxiliary. */
export const hasCompletedChatClauseVerb = (clause: string, finiteVerbRe: RegExp): boolean =>
  chatPronounActionRe.test(clause) ||
  (finiteVerbRe.test(clause) &&
    (chatNonAuxFiniteRe.test(clause) || !chatEndsWithAuxRe.test(clause.trim())));

/** Whether an un-prepositioned clause can open or chain a bare fronted scope without seizing `my ...` NPs. */
export const isBareChatFrontedScope = (
  clause: string,
  stemCount: number,
  idx: number,
  scopePending: boolean,
  frontedSepSeen: boolean,
): boolean =>
  stemCount <= 3 &&
  (idx === 0 || (scopePending && !frontedSepSeen && !chatNpLeadDetRe.test(clause.trim())));
