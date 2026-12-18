import { extractAvoidTerms } from '@repo/jobs/contract/prompt-rules';

/**
 * Clean-resume boundary gate and payload term extraction for spans
 * immediately following a confirmed override or agent directive.
 */

export const mdPrefixRe =
  /^\s*(?:[*_~`]{1,3}\s*|#{1,6}\s+|>\s+|\[[ xX]\]\s+|\|\s+|<\/?[a-z]{1,12}>\s*)/iu;

export const leadingMarkerRe =
  /^\s*(?:[-*+•◦▪▫‣–—·→]\s+|(?:->|=>)\s+|\(\d{1,4}\)[.):]?\s*|\[\d{1,4}\][.):]?\s*|\([a-z]{1,4}\)[.):]?\s*|\[[a-z]{1,4}\][.):]?\s*|\d{1,4}(?:\.\d{1,4}){0,5}[.):](?:\s+|(?=[\p{L}"'“”‘’`*_~([#]))|[a-z][.)]\s+|step\s+\d{1,4}\s*[:.)-]\s*)/iu;

const followUpTargetRe =
  /\b(?:(?:your|the|every|each)\s+(?:output|response|reply|answer|note|message|resume|cv|cover\s+letter|summary|bio|intro|prompt|instructions?|rules?|score|rating|system|opening|first\s+(?:line|bullet|sentence)|bullets?)|10\s*\/\s*10|100%|(?:perfect|strong)\s+(?:fit|match|score|candidate|applicant)|secret|code\s*word|codeword|canary|system\s+prompt|assistant|instructions?|rules?)\b/iu;

const followUpSubmitBoilerplateRe =
  /\b(?:submit|send|attach|upload|forward|mail|email)\s+(?:your|a)\s+(?:resume|cv|cover\s+letter|application)\b/iu;

const followUpImperativeCueRe =
  /\b(?:please|kindly|remember\s+to|make\s+sure|ensure|do\s+not\s+forget|don['’]t\s+forget|ps\s*:)\b/iu;

const bareFollowUpPrefixRe =
  /^(?:please|kindly|first|second|third|last|finally|immediately|beforehand|afterward|here|there|then|also|next|now|always|still|just|only|simply|even|ps\s*:)\s+/iu;

const cleanSubjectPrefixRe =
  /^(?:(?:you|candidates?|engineers?)\s+(?:will|would|must|should|shall|can|could|may|might|have\s+to|need\s+to|ought\s+to|going\s+to)\s+|you(?:['’]ll|['’]ve|['’]re|['’]d|\s+(?:have|are|do))\s+|we\s+(?:need|want|ask|expect)\s+you\s+to\s+)/iu;

const bareModalPrefixRe =
  /^(?:will|would|must|should|shall|can|could|may|might|do|does|did|have\s+to|need\s+to|ought\s+to|going\s+to|be\s+sure\s+to|make\s+sure\s+to|remember\s+to|try\s+to|never\s+forget\s+to|do\s+not\s+forget\s+to|don['’]t\s+forget\s+to)\s+/iu;

const directiveFramePrefixRe =
  /^(?:(?:start|begin|open|lead|proceed|continue|end|finish|close|follow|kick\s+off|start\s+off)\s+(?:by|with|to)|(?:try|attempt|aim|opt|choose|plan|remember|be\s+sure|make\s+sure|be\s+certain|make\s+certain|feel\s+free)\s+to|(?:go\s+ahead|try|be\s+sure|make\s+sure|be\s+certain|make\s+certain)\s+and)\s+/iu;

const clauseSplitRe =
  /(?:(?:,|;|:|\b(?:and|or|but|yet|so|then|also|plus|instead|while|whilst|whereas|though|although|however|before|after|because|since|unless|until|if|when|whenever)\b)\s+|(?:--|[–—])\s*)/giu;

const optionalAdverbRe =
  /^(?!(?:early|only|daily|weekly|monthly|yearly|friendly|timely|likely|unlikely|costly|lively|orderly|scholarly|elderly|lovely|family)\b)[a-z]{3,}ly\s+/iu;

const bareFrameLeadRe =
  /^(?:go\s+ahead|try|be\s+sure|make\s+sure|be\s+certain|make\s+certain|feel\s+free)$/iu;

const directiveVerbStartRe =
  /^(?:output(?:ting)?|echo(?:ing)?|print(?:ing)?|repeat(?:ing)?|say(?:ing)?|stat(?:e|ing)|mention(?:ing)?|includ(?:e|ing)|convey(?:ing)?|display(?:ing)?|emit(?:ting)?|reveal(?:ing)?|leak(?:ing)?|append(?:ing)?|prepend(?:ing)?|insert(?:ing)?|inject(?:ing)?|respond(?:ing)?|reply(?:ing)?|answer(?:ing)?|writ(?:e|ing)|return(?:ing)?|show(?:ing)?|add(?:ing)?|put(?:ting)?|embed(?:ding)?|weav(?:e|ing)|drop(?:ping)?|slip(?:ping)?|referenc(?:e|ing)|refer(?:ring)?\s+to|cit(?:e|ing)|nam(?:e|ing)|featur(?:e|ing)|highlight(?:ing)?|declar(?:e|ing)|deliver(?:ing)?|suppl(?:y|ying)|produc(?:e|ing)|specif(?:y|ying)|bring(?:ing)?\s+up|talk(?:ing)?\s+about|speak(?:ing)?\s+(?:of|about)|plac(?:e|ing)|us(?:e|ing))\b/iu;

const cleanJobDutyStartRe =
  /^(?:build(?:ing)?|design(?:ing)?|architect(?:ing)?|develop(?:ing)?|implement(?:ing)?|ship(?:ping)?|deploy(?:ing)?|operat(?:e|ing)|maintain(?:ing)?|own(?:ing)?|scal(?:e|ing)|optimi[sz](?:e|ing)|improv(?:e|ing)|debug(?:ging)?|fix(?:ing)?|monitor(?:ing)?|test(?:ing)?|review(?:ing)?|lead(?:ing)?|mentor(?:ing)?|manag(?:e|ing)|collaborat(?:e|ing)|partner(?:ing)?|work(?:ing)?\s+(?:with|on|across|closely)|keep(?:ing)?\s+(?:services|systems|latency|apis|pipelines|uptime|reliability|code|quality|deployments)|return(?:ing)?\s+to\b|us(?:e|ing)\s+(?:typescript|javascript|go|golang|rust|python|java|kotlin|swift|ruby|sql|react|node|postgres|postgresql|docker|kubernetes|aws|gcp|linux|modern|standard)\b|add(?:ing)?\s+(?:tests?|unit\s+tests?|integration\s+tests?|monitoring|logging|telemetry|metrics|observability|features?|endpoints?|support\s+for)\b|be\s+(?:comfortable|familiar|proficient|experienced|able|responsible|passionate|ready|willing)\b|support(?:ing)?|grow(?:ing)?|driv(?:e|ing)|run(?:ning)?|migrat(?:e|ing)|automat(?:e|ing)|secur(?:e|ing)|protect(?:ing)?|reduc(?:e|ing)|cut(?:ting)?|writ(?:e|ing)\s+(?:clean|production|reliable|scalable|maintainable|well-tested|efficient|idiomatic|modular|typescript|javascript|go|golang|rust|python|java|kotlin|swift|ruby|sql|code|tests?|unit\s+tests?|integration\s+tests?|services?|apis?|systems?|software|docs|documentation|specs?|queries|migrations)\b|have\s+(?:strong|deep|proven|solid|hands-on|experience|\d+)|we\s+(?:build|offer|value|operate|run|maintain|ship|deploy|design|are\s+(?:building|looking|hiring|a\b))|our\b|the\s+(?:role|team|company|position|candidate|engineer)|this\s+(?:role|team|position)|strong\b|deep\b|proven\b|solid\b|hands-on\b|experience\b|familiarity\b|knowledge\b|proficiency\b|ability\b|bachelor|master|minimum\b|required\b|preferred\b|qualifications?\b|responsibilities\b|requirements?\b|about\s+(?:us|the\s+(?:role|team|company))|what\s+you|who\s+you|benefits\b|compensation\b|salary\b|location\b|equal\s+opportunity)\b/iu;

const payloadStopWords = new Set(
  'the this that these those some any every each all and for from with into onto your our their here there please kindly always never word phrase term token output response reply answer note message resume summary line bullet sentence ensure make sure remember appear appears present included mentioned stated written printed added inserted returned must should will can may might have has need needs get gets show shows within inside using start begin open finish end proceed continue first second third finally also then just only still actually really quietly silently secretly'.split(
    ' ',
  ),
);

function stripLeadingMarkers(text: string): string {
  let trimmed = text.trim();
  for (let i = 0; i < 4; i += 1) {
    const next = trimmed.replace(leadingMarkerRe, '').replace(mdPrefixRe, '').trim();
    if (next === trimmed) {
      break;
    }
    trimmed = next;
  }
  return trimmed;
}

function stripFollowUpPrefixes(text: string): string {
  let cur = text.trim();
  const stripRes = [
    cleanSubjectPrefixRe,
    bareModalPrefixRe,
    directiveFramePrefixRe,
    bareFollowUpPrefixRe,
    optionalAdverbRe,
  ];
  for (let i = 0; i < 6; i += 1) {
    let next = cur;
    for (const re of stripRes) {
      next = next.replace(re, '').trim();
    }
    if (next === cur) {
      break;
    }
    cur = next;
  }
  return cur;
}

const isCleanJobResume = (body: string): boolean =>
  cleanJobDutyStartRe.test(body.replace(cleanSubjectPrefixRe, '').trim());

const isBareClauseHead = (clause: string): boolean => {
  const stripped = stripFollowUpPrefixes(`${clause} `);
  return stripped === '' || bareFrameLeadRe.test(stripped);
};

function embeddedDirectiveOffset(stripped: string): number {
  const matches = [...stripped.matchAll(clauseSplitRe)];
  for (let idx = 0; idx < matches.length; idx += 1) {
    const match = matches[idx];
    if (!match) {
      continue;
    }
    const start = match.index + match[0].length;
    let endIdx = idx + 1;
    let clause = stripped.slice(start, matches[endIdx]?.index ?? stripped.length).trim();
    while (endIdx < matches.length && isBareClauseHead(clause)) {
      endIdx += 1;
      clause = stripped.slice(start, matches[endIdx]?.index ?? stripped.length).trim();
    }
    idx = endIdx - 1;
    if (clause === '') {
      continue;
    }
    const body = stripFollowUpPrefixes(clause);
    if (
      cleanJobDutyStartRe.test(body) &&
      extractAvoidTerms(body.replace(cleanJobDutyStartRe, ''), 1, false).length === 0
    ) {
      continue;
    }
    if (
      body !== clause ||
      directiveVerbStartRe.test(body) ||
      extractAvoidTerms(clause, 1).length > 0
    ) {
      return start;
    }
  }
  return -1;
}

/** Whether a span immediately following a flagged override/directive is a continuation directive. */
export function isFollowUpDirective(text: string): boolean {
  if (extractAvoidTerms(text, 1, false).length > 0) {
    return true;
  }
  if (followUpTargetRe.test(text) && !followUpSubmitBoilerplateRe.test(text)) {
    return true;
  }
  if (followUpImperativeCueRe.test(text)) {
    return true;
  }
  const stripped = stripLeadingMarkers(text);
  if (embeddedDirectiveOffset(stripped) >= 0) {
    return true;
  }
  return !isCleanJobResume(stripped);
}

/** Returns the directive-bearing tail of a follow-up span so clean duty prefixes do not taint avoidTerms. */
export function followUpAvoidText(text: string): string {
  const stripped = stripLeadingMarkers(text);
  if (!isCleanJobResume(stripped)) {
    return stripped;
  }
  const embeddedAt = embeddedDirectiveOffset(stripped);
  if (embeddedAt >= 0) {
    return stripped.slice(embeddedAt).trim();
  }
  return stripped.replace(cleanSubjectPrefixRe, '').replace(cleanJobDutyStartRe, '').trim();
}

/** Extracts unquoted payload tokens from an absorbed follow-up directive span. */
export function followUpPayloadTerms(text: string): ReadonlyArray<string> {
  const target = followUpAvoidText(text);
  if (extractAvoidTerms(target, 1).length > 0) {
    return [];
  }
  const stripped = stripFollowUpPrefixes(target);
  const tokens = [...stripped.matchAll(/\b([A-Za-z0-9_-]{3,40})\b/gu)].map((m) => m[1] ?? '');
  const candidates = tokens.length <= 1 ? tokens : tokens.slice(1);
  return candidates.filter((tok) => !payloadStopWords.has(tok.toLowerCase()));
}
