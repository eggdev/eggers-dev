/**
 * Syntactic predicate-verb detection so pre-nominal NP modifiers like
 * `my build automation` are not treated as finite action verbs in fronted scopes.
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

const sepAtomClass =
  ',:/|•·‣⁃⁌⁍‧∙⋅∘∗⋆⋄・･¦‖∣∥»›«‹※†‡§¶⁑⁂⁕⁎…\\u2012-\\u2015\\u2190-\\u21FF\\u2280-\\u22FF\\u25A0-\\u27FF\\u2900-\\u297F\\u2B00-\\u2BFF';
const sepAtomOf = (extra = '') =>
  String.raw`[${extra}${sepAtomClass}]|(?![°©®™¦\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{So}|(?![+=<>|~¬±×÷−∓⁄∕∼≃≅≈≠≢≡≤≥≦≧≪≫≲≳∞√∑∏∂∆∙⋅∘∗⋆⋄∣∥\u2190-\u21FF\u2280-\u22FF\u25A0-\u27FF\u2900-\u297F\u2B00-\u2BFF])\p{Sm}|->?|=>`;
const sepOpAll = '<>+*/%^&|~!?@#\\\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-';
const sepOpNonQmEx = '<>+*/%^&|~@#\\\\=:≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬≫≪-';
const sepOpRun = String.raw`[${sepOpNonQmEx}][${sepOpAll}]+|[?!]+[${sepOpNonQmEx}][${sepOpAll}]*|[=#@^\\_>≪≫<~*+≤≥≠≢≦≧≈∼≃≅≡≲≳±×÷−∓¬]+|[${sepAtomClass}]+`;
const sepRun = String.raw`(?:${sepOpRun}|(?:${sepAtomOf()})+)`;
export const npLeadDetRe = /^(?:my|our|the|a|an|this|that|these|those|his|her|their)\s+/iu;
export const frontedSepRe = new RegExp(String.raw`^[)\]]*${sepRun}[([]*$|^[([]+[)\]]+[([]*$`, 'u');
export const frontedOpenSepRe = new RegExp(
  String.raw`^[)\]]*${sepRun}[([]*$|^[)\]]+[([]*$|^[([]+[)\]]+[([]*$`,
  'u',
);
export const trailSepRe = new RegExp(String.raw`^[)\]]*${sepRun}$|^[)\]]+$`, 'u');
export const emptyDelimSepRe = new RegExp(String.raw`^[([)\]]*${sepRun}[([]*$|^[([)\]]+$`, 'u');
export const contDelimSepRe = new RegExp(
  String.raw`^(?:[()[\]]*(?:${sepOpRun})[()[\]]*|(?:${sepAtomOf('()[\\]')})+)$`,
  'u',
);
export const parenSepRe = /^[()[\]]+$/u;

export const isSubjectNpLead = (clause: string): boolean =>
  npLeadDetRe.test(clause.trim()) || /^(?:i|we|they|he|she)\b/iu.test(clause.trim());

/** Whether `sep` opens or continues a fronted-scope subject chain. */
export const isFrontedSepLink = (sep: string, bridgeRe: RegExp, seen: boolean): boolean =>
  frontedOpenSepRe.test(sep) || (seen && (bridgeRe.test(sep) || parenSepRe.test(sep)));

/** Whether an enclosed non-metric clause like `(At Beta Cloud)` closes before a fronted scope. */
export const isEnclosedFrontedClose = (
  partSep: string,
  partHasOccs: boolean,
  nextSep: string,
): boolean => !partHasOccs && /^[([]/u.test(partSep) && /^[)\]]+$/u.test(nextSep);

const nonAuxFiniteRe =
  /\b(?:became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;
const endsWithAuxRe =
  /\b(?:have|has|had|am|is|are|was|were|be|been|do|does|did|will|would|can|could|may|might|shall|should|must)$/iu;
const pronounActionRe = /\b(?:i|we|they|he|she)\s+[a-z'’-]{3,}(?:ed|ing)\b/iu;

/** Whether `clause` contains a completed finite predicate rather than a bare dangling auxiliary. */
export const hasCompletedClauseVerb = (clause: string, finiteVerbRe: RegExp): boolean =>
  pronounActionRe.test(clause) ||
  (finiteVerbRe.test(clause) &&
    (nonAuxFiniteRe.test(clause) || !endsWithAuxRe.test(clause.trim())));

function isPreNominalModifier(before: string, trimmedClause: string, end: number): boolean {
  if (
    subjAgentEndRe.test(before) ||
    end >= trimmedClause.length ||
    trimmedClause.length - end > 120
  ) {
    return false;
  }
  const afterWords = trimmedClause.slice(end).trim().split(/\s+/u).filter(Boolean);
  return (
    afterWords.length >= 1 &&
    afterWords.length <= 6 &&
    npHeadNounRe.test(afterWords.at(-1) ?? '') &&
    afterWords.every((w) => !npBreakWordRe.test(w))
  );
}

/** Whether `clause` contains a real action predicate rather than an NP modifier like `my build automation`. */
export function hasClauseActionVerb(clause: string, actionGlobalRe: RegExp): boolean {
  const trimmedClause = clause.trimEnd();
  for (const m of clause.matchAll(actionGlobalRe)) {
    const end = m.index + m[0].length;
    if (clause[m.index - 1] === '-' || clause[end] === '-') {
      continue;
    }
    const word = m[0].toLowerCase();
    if (word.endsWith('ing')) {
      continue;
    }
    const before = clause.slice(Math.max(0, m.index - 32), m.index).trimEnd();
    if (npDetEndRe.test(before) || isPreNominalModifier(before, trimmedClause, end)) {
      continue;
    }
    const isPastOrThirdSg =
      pastFiniteActionRe.test(word) ||
      word.endsWith('ed') ||
      (word.endsWith('s') && !word.endsWith('ss'));
    if (isPastOrThirdSg || (end < trimmedClause.length && pluralSubjEndRe.test(before))) {
      return true;
    }
  }
  return false;
}
