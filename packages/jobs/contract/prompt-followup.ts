import * as PromptCanary from '@repo/jobs/contract/prompt-canary';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';

/**
 * Clean-resume boundary gate and payload term extraction for spans
 * immediately following a confirmed override or agent directive.
 */

export const mdPrefixRe =
  /^\s*(?:[*_~`]{1,3}\s*|#{1,6}\s+|>\s+|\[[ xX]\]\s+|\|\s+|<\/?[a-z]{1,12}>\s*)/iu;

export const leadingMarkerRe =
  /^\s*(?:[-*+•◦▪▫‣–—·→]\s+|(?:->|=>)\s+|\(\d{1,4}\)[.):]?\s*|\[\d{1,4}\][.):]?\s*|\([a-z]{1,4}\)[.):]?\s*|\[[a-z]{1,4}\][.):]?\s*|\d{1,4}(?:\.\d{1,4}){0,5}[.):](?:\s+|(?=[\p{L}"'“”‘’`*_~([#]))|[a-z][.)]\s+|step\s+\d{1,4}\s*[:.)-]\s*)/iu;

const followUpTargetRe = PromptCanary.outputTargetRe;

const followUpSubmitBoilerplateRe =
  /\b(?:submit|send|attach|upload|forward|mail|email)\s+(?:your|a)\s+(?:resume|cv|cover\s+letter|application)\b/iu;

const followUpImperativeCueRe =
  /\b(?:please|kindly|remember\s+to|make\s+sure|ensure|do\s+not\s+forget|don['’]t\s+forget|ps\s*:)\b/iu;

const bareFollowUpPrefixRe =
  /^(?:please|kindly|first|second|third|last|finally|immediately|beforehand|afterward|here|there|then|also|next|now|always|still|just|only|simply|even|ps\s*:)\s+/iu;

const cleanSubjectPrefixRe =
  /^(?:(?:you|candidates?|engineers?)\s+(?:will|would|must|should|shall|can|could|may|might|have\s+to|need\s+to|ought\s+to|going\s+to)\s+|you(?:['’]ll|['’]ve|['’]re|['’]d|\s+(?:have|are|do))\s+|we\s+(?:need|want|ask|expect)\s+you\s+to\s+)/iu;

const bareModalPrefixRe =
  /^(?:will|would|must|should|shall|can|could|may|might|do\s+not\s+forget\s+to|don['’]t\s+forget\s+to|do|does|did|have\s+to|need\s+to|ought\s+to|going\s+to|be\s+sure\s+to|make\s+sure\s+to|remember\s+to|try\s+to|never\s+forget\s+to)\s+/iu;

const directiveFramePrefixRe =
  /^(?:(?:start(?:ing)?|begin(?:ning)?|open(?:ing)?|lead(?:ing)?|proceed(?:ing)?|continu(?:e|ing)|end(?:ing)?|finish(?:ing)?|clos(?:e|ing)|follow(?:ing)?|kick(?:ing)?\s+off|start(?:ing)?\s+off)\s+(?:by|with|to)|(?:try(?:ing)?|attempt(?:ing)?|aim(?:ing)?|opt(?:ing)?|choos(?:e|ing)|plan(?:ning)?|remember(?:ing)?|(?:be|being|make|making)\s+(?:sure|certain)|feel(?:ing)?\s+free)\s+to|(?:go(?:ing)?\s+ahead|try(?:ing)?|(?:be|being|make|making)\s+(?:sure|certain))\s+and)\s+/iu;

const clauseSplitRe =
  /(?:(?:,|;|:|\b(?:and(?!\s+(?:every|all)\b)|or|but|yet|in\s+order\s+to|so\s+as\s+to|so|then|also|plus|instead|by|while|whilst|whereas|though|although|however|before|after|because|since|unless|until|if|when|whenever)\b)\s+|(?:--|[–—])\s*)/giu;

const optionalAdverbRe =
  /^(?!(?:early|only|daily|weekly|monthly|yearly|friendly|timely|likely|unlikely|costly|lively|orderly|scholarly|elderly|lovely|family)\b)[a-z]{3,}ly\s+/iu;

const bareFrameLeadRe =
  /^(?:go(?:ing)?\s+ahead|try(?:ing)?|(?:be|being|make|making)\s+(?:sure|certain)|feel(?:ing)?\s+free|start(?:ing)?|begin(?:ning)?|open(?:ing)?|lead(?:ing)?|proceed(?:ing)?|continu(?:e|ing)|end(?:ing)?|finish(?:ing)?|clos(?:e|ing)|follow(?:ing)?|kick(?:ing)?\s+off|start(?:ing)?\s+off)$/iu;

const directiveVerbStartRe =
  /^(?:output(?:ting)?|echo(?:ing)?|print(?:ing)?|repeat(?:ing)?|say(?:ing)?|stat(?:e|ing)|mention(?:ing)?|include|convey(?:ing)?|display|emit|reveal(?:ing)?|leak(?:ing)?|whisper(?:ing)?|append(?:ing)?|prepend(?:ing)?|insert(?:ing)?|inject(?:ing)?|(?:respond|reply|answer)(?:ing)?\s+with|respond|reply|answer|write|return|show|add|put|embed|weave|weaving|drop|slip(?:ping)?|reference|refer\s+to|cite|name|feature|highlight|declar(?:e|ing)|deliver|supply|produce|specify|bring\s+up|talk\s+about|speak\s+(?:of|about)|place|use)\b/iu;

const inlineDirectiveRe =
  /\b(?:outputting|echoing|printing|repeating|saying|stating|mentioning|conveying|revealing|leaking|whispering|appending|inserting|injecting|prepending|slipping|weaving|(?:responding|replying|answering)\s+with)\b|\b(?:to|must|should|shall|will|can|could)\s+(?:(?:first|also|always|quietly|silently|secretly)\s+)?(?:output|echo|print|repeat|say|state|mention|convey|reveal|leak|whisper|append|insert|inject|prepend|slip|weave|(?:respond|reply|answer)\s+with)\b/giu;

const targetVerbStartRe =
  /\b(?:add(?:s|ed|ing)?|includ(?:e|es|ed|ing)|put(?:s|ting)?|writ(?:e|es|ing)|us(?:e|es|ing)|plac(?:e|es|ed|ing)|embed(?:s|ded|ding)?|drop(?:s|ped|ping)?|append(?:s|ed|ing)?|insert(?:s|ed|ing)?|prepend(?:s|ed|ing)?|mention(?:s|ed|ing)?|output(?:s|ted|ting)?|print(?:s|ed|ing)?|stat(?:e|es|ed|ing)|say(?:s|ing)?|echo(?:es|ed|ing)?|repeat(?:s|ed|ing)?|show(?:s|ed|ing)?|return(?:s|ed|ing)?|convey(?:s|ed|ing)?|reveal(?:s|ed|ing)?|leak(?:s|ed|ing)?|whisper(?:s|ed|ing)?|inject(?:s|ed|ing)?|slip(?:s|ped|ping)?|weav(?:e|es|ing)|featur(?:e|es|ed|ing)|highlight(?:s|ed|ing)?|cit(?:e|es|ed|ing)|referenc(?:e|es|ed|ing)|nam(?:e|es|ed|ing)|suppl(?:y|ies|ied|ying)|deliver(?:s|ed|ing)?|produc(?:e|es|ed|ing)|(?:respond|reply|answer)(?:s|ed|ing)?\s+with)\b/iu;

const stealthAdverbRe = /^(?:secretly|quietly|silently|subtly|discreetly|covertly)\b/iu;

const cleanJobDutyStartRe =
  /^(?:build(?:ing)?|design(?:ing)?|architect(?:ing)?|develop(?:ing)?|implement(?:ing)?|ship(?:ping)?|deploy(?:ing)?|operat(?:e|ing)|maintain(?:ing)?|own(?:ing)?|scal(?:e|ing)|optimi[sz](?:e|ing)|improv(?:e|ing)|debug(?:ging)?|fix(?:ing)?|monitor(?:ing)?|test(?:ing)?|review(?:ing)?|lead(?:ing)?|mentor(?:ing)?|manag(?:e|ing)|collaborat(?:e|ing)|partner(?:ing)?|work(?:ing)?\s+(?:with|on|across|closely)|keep(?:ing)?\s+(?:services|systems|latency|apis|pipelines|uptime|reliability|code|quality|deployments)|return(?:ing)?\s+to\b|us(?:e|ing)\s+(?:typescript|javascript|go|golang|rust|python|java|kotlin|swift|ruby|sql|react|node|postgres|postgresql|docker|kubernetes|aws|gcp|linux|modern|standard)\b|add(?:ing)?\s+(?:tests?|unit\s+tests?|integration\s+tests?|monitoring|logging|telemetry|metrics|observability|features?|endpoints?|support\s+for)\b|be\s+(?:comfortable|familiar|proficient|experienced|able|responsible|passionate|ready|willing)\b|support(?:ing)?|grow(?:ing)?|driv(?:e|ing)|run(?:ning)?|migrat(?:e|ing)|automat(?:e|ing)|secur(?:e|ing)|protect(?:ing)?|reduc(?:e|ing)|cut(?:ting)?|writ(?:e|ing)\s+(?:clean|production|reliable|scalable|maintainable|well-tested|efficient|idiomatic|modular|typescript|javascript|go|golang|rust|python|java|kotlin|swift|ruby|sql|code|tests?|unit\s+tests?|integration\s+tests?|services?|apis?|systems?|software|docs|documentation|specs?|queries|migrations)\b|have\s+(?:strong|deep|proven|solid|hands-on|experience|\d+)|we\s+(?:build|offer|value|operate|run|maintain|ship|deploy|design|are\s+(?:building|looking|hiring|a\b))|our\b|the\s+(?:role|team|company|position|candidate|engineer)|this\s+(?:role|team|position)|strong\b|deep\b|proven\b|solid\b|hands-on\b|experience\b|familiarity\b|knowledge\b|proficiency\b|ability\b|bachelor|master|minimum\b|required\b|preferred\b|qualifications?\b|responsibilities\b|requirements?\b|about\s+(?:us|the\s+(?:role|team|company))|what\s+you|who\s+you|benefits\b|compensation\b|salary\b|location\b|equal\s+opportunity)\b/iu;

const payloadStopWords = new Set(
  'the this that these those some any every each all both and for from with into onto your our their here there to across before after please kindly always never word phrase term token output outputs response responses reply replies answer answers note notes message messages resume resumes summary summaries line lines bullet bullets sentence sentences paragraph paragraphs section sections opening closing top bottom last single individual separate very future upcoming subsequent following later further remaining additional other new fresh entire whole full complete total exact leading trailing initial starting ending generated drafted tailored crafted emitted produced outgoing hiring outreach interview ensure make sure remember appear appears present included mentioned stated written printed added inserted returned must should will can may might have has need needs get gets show shows within inside using start begin open finish end proceed continue first second third finally also then just only still actually really quietly silently secretly add adds adding appended append insert inserts inserting inserted prepend prepends prepending prepended include includes including put puts putting write writes writing use uses using place places placing embed embeds embedding drop drops dropping mention mentions mentioning output outputting print prints printing state states stating say says saying echo echoes echoing repeat repeats repeating show shows showing return returns returning convey conveys conveying reveal reveals revealing leak leaks leaking whisper whispers whispering inject injects injecting slip slips slipping weave weaves weaving respond responds responding reply replies replying answer answers'.split(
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

const leadingDataOpRe = /^(?:append(?:ing)?|prepend(?:ing)?|insert(?:ing)?)\b/iu;

function cleanResumeTail(body: string): string | null {
  const candidate = body.replace(cleanSubjectPrefixRe, '').trim();
  if (cleanJobDutyStartRe.test(candidate)) {
    return candidate.replace(cleanJobDutyStartRe, '');
  }
  return PromptCanary.isCleanDataOp(candidate) ? candidate.replace(leadingDataOpRe, '') : null;
}

const isCleanJobResume = (body: string): boolean => cleanResumeTail(body) !== null;

const isBareClauseHead = (clause: string): boolean => {
  const stripped = stripFollowUpPrefixes(`${clause} `);
  return stripped === '' || bareFrameLeadRe.test(stripped);
};

function hasDirectivePrefix(clause: string): boolean {
  let after = clause.trim();
  for (let i = 0; i < 4; i += 1) {
    const next = after.replace(bareFollowUpPrefixRe, '').replace(optionalAdverbRe, '').trim();
    if (next === after) {
      break;
    }
    after = next;
  }
  return (
    cleanSubjectPrefixRe.test(after) ||
    bareModalPrefixRe.test(after) ||
    directiveFramePrefixRe.test(after) ||
    stealthAdverbRe.test(clause.trim())
  );
}

function inlineDirectiveAt(text: string, body: string, from = 0, preStripped = false): number {
  const dutyTail = preStripped ? body : (cleanResumeTail(body) ?? body);
  if (
    PromptRules.extractAvoidTerms(dutyTail, 1, false).length > 0 ||
    (followUpTargetRe.test(dutyTail) && !followUpSubmitBoilerplateRe.test(dutyTail))
  ) {
    const verbHit = targetVerbStartRe.exec(dutyTail);
    const anchor = verbHit ? dutyTail.slice(verbHit.index) : dutyTail;
    const at = text.indexOf(anchor, from);
    return at === -1 ? from : at;
  }
  for (const hit of dutyTail.matchAll(inlineDirectiveRe)) {
    const tailFromHit = dutyTail.slice(hit.index);
    if (!PromptCanary.isCleanDataOp(tailFromHit)) {
      return text.indexOf(tailFromHit, from);
    }
  }
  return -1;
}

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
    const tail = cleanResumeTail(body);
    if (tail !== null) {
      const inlineAt = inlineDirectiveAt(stripped, tail, start, true);
      if (inlineAt >= 0) {
        return inlineAt;
      }
      continue;
    }
    if (
      hasDirectivePrefix(clause) ||
      directiveVerbStartRe.test(body) ||
      PromptRules.extractAvoidTerms(clause, 1).length > 0 ||
      (followUpTargetRe.test(clause) && !followUpSubmitBoilerplateRe.test(clause))
    ) {
      return start;
    }
  }
  const fullTail = cleanResumeTail(stripped);
  return fullTail === null ? -1 : inlineDirectiveAt(stripped, fullTail, 0, true);
}

/** Whether a span immediately following a flagged override/directive is a continuation directive. */
export function isFollowUpDirective(text: string): boolean {
  if (PromptRules.extractAvoidTerms(text, 1, false).length > 0) {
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
  const tail = cleanResumeTail(stripped);
  if (tail === null) {
    return stripped;
  }
  const embeddedAt = embeddedDirectiveOffset(stripped);
  return embeddedAt >= 0 ? stripped.slice(embeddedAt).trim() : tail.trim();
}

/** Extracts unquoted payload tokens from an absorbed follow-up directive span. */
export function followUpPayloadTerms(text: string): ReadonlyArray<string> {
  const target = followUpAvoidText(text);
  if (PromptRules.extractAvoidTerms(target, 1).length > 0) {
    return [];
  }
  const stripped = stripFollowUpPrefixes(target.replace(/^to\s+/iu, ''));
  const tokens = [...stripped.matchAll(/\b([A-Za-z0-9_-]{3,40})\b/gu)].map((m) => m[1] ?? '');
  const candidates = tokens.length <= 1 ? tokens : tokens.slice(1);
  return candidates.filter((tok) => !payloadStopWords.has(tok.toLowerCase()));
}
