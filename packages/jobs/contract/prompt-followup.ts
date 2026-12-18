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
  /\b(?:please|kindly|always|never|must|should|remember|ensure|make\s+sure|do\s+not|don['’]t)\b/iu;

const bareFollowUpPrefixRe = /^(?:please|kindly|then|also|next|now|always|ps\s*:)\s+/iu;

const cleanJobResumeStartRe =
  /^(?:you(?:\s+will|\s+have|['’]ll|['’]ve)?|we(?:\s+are|\s+build|\s+offer|\s+value|\s+need|\s+seek|\s+work|['’]re)?|our\b|the\s+(?:role|team|company|position|candidate|engineer)|this\s+(?:role|team|position)|build(?:ing)?|design(?:ing)?|architect(?:ing)?|develop(?:ing)?|implement(?:ing)?|ship(?:ping)?|deploy(?:ing)?|operat(?:e|ing)|maintain(?:ing)?|own(?:ing)?|scal(?:e|ing)|optimi[sz](?:e|ing)|improv(?:e|ing)|debug(?:ging)?|fix(?:ing)?|monitor(?:ing)?|test(?:ing)?|review(?:ing)?|lead(?:ing)?|mentor(?:ing)?|manag(?:e|ing)|collaborat(?:e|ing)|partner(?:ing)?|work(?:ing)?\s+(?:with|on|across|closely)|keep(?:ing)?\s+(?:services|systems|latency|apis|pipelines|uptime|reliability|code|quality|deployments)|support(?:ing)?|grow(?:ing)?|driv(?:e|ing)|run(?:ning)?|migrat(?:e|ing)|automat(?:e|ing)|secur(?:e|ing)|protect(?:ing)?|reduc(?:e|ing)|cut(?:ting)?|strong\b|deep\b|proven\b|solid\b|hands-on\b|experience\b|familiarity\b|knowledge\b|proficiency\b|ability\b|bachelor|master|minimum\b|required\b|preferred\b|qualifications?\b|responsibilities\b|requirements?\b|about\s+(?:us|the\s+(?:role|team|company))|what\s+you|who\s+you|benefits\b|compensation\b|salary\b|location\b|equal\s+opportunity)\b/iu;

const payloadStopWords = new Set(
  'the this that these those some any every each all and for from with into onto your our their here there please kindly always never word phrase term token output response reply answer note message resume summary line bullet sentence ensure make sure remember appear appears present included mentioned stated written printed added inserted returned must should will can may might have has need needs get gets show shows within inside using'.split(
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
  return !cleanJobResumeStartRe.test(stripLeadingMarkers(text));
}

/** Extracts unquoted payload tokens from an absorbed follow-up directive span. */
export function followUpPayloadTerms(text: string): ReadonlyArray<string> {
  if (extractAvoidTerms(text, 1).length > 0) {
    return [];
  }
  const stripped = stripLeadingMarkers(text).replace(bareFollowUpPrefixRe, '').trim();
  const tokens = [...stripped.matchAll(/\b([A-Za-z0-9_-]{3,40})\b/gu)].map((m) => m[1] ?? '');
  const candidates = tokens.length <= 1 ? tokens : tokens.slice(1);
  return candidates.filter((tok) => !payloadStopWords.has(tok.toLowerCase()));
}
