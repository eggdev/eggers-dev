import { explicitTrapCueRe, trapProofActionExpr } from '@repo/jobs/contract/prompt-canary';

/**
 * Fast keyword-gated proof-of-reading and anti-bot canary trap matching so
 * `prompt-rules.ts` never duplicates `trapProofActionExpr` inside one RegExp.
 */

const fastProofWordRe =
  /\b(?:to\s+(?:prove|show|confirm|verify|demonstrate|ensure|check|see|signal|indicate|make\s+sure|be\s+(?:sure|certain|confident)|let)|(?:as|for)\s+(?:a\s+)?(?:proof|evidence|confirmation|verification|sign|signal|check)|so\s+(?:that\s+)?(?:we|i|they|our|the|your|my|a|an)\b|(?:ro)?bot|actually\s+human|(?:paid|paying)\s+attention|attention\s+check)\b/iu;
const proofActionRe = new RegExp(String.raw`\b(?:${trapProofActionExpr})\b`, 'giu');
const verbList =
  'include|mention|add|insert|write|say|start(?:\\s+with)?|begin(?:\\s+with)?|end(?:\\s+with)?|put|use|output|print|return|echo|repeat|drop|slip|embed|weave|state|place|cite|name|reference|refer\\s+to|feature|highlight|inject|append|prepend|reply\\s+with|respond\\s+with|answer\\s+with|show';
const quotedPayloadExpr =
  '["\'“”‘’\\u0060][^"\'“”‘’\\u0060\\n]{2,50}["\'“”‘’\\u0060]|[*_~]{1,6}[^*_~\\n]{2,50}[*_~]{1,6}';
const unquotedPayloadExpr = '[A-Za-z0-9_-]{2,40}(?:\\s+[A-Za-z0-9_-]{2,30}){0,3}';
const optTargetTailExpr =
  '(?:in\\s+(?:your|the)\\s+(?:[a-z-]{1,20}\\s+){0,2}(?:answers?|responses?|repl(?:y|ies)|notes?|messages?|resumes?|cvs?|cover\\s+letters?|applications?|summar(?:y|ies)|openings?|intros?)\\s+)?';
const beforeExplicitVerbRe = new RegExp(
  String.raw`\b(?:${verbList})\b[^.\n]{0,60}(?:${explicitTrapCueRe.source})[^.\n]{0,60}$`,
  'iu',
);
const beforeUnquotedVerbRe = new RegExp(
  String.raw`\b(?:${verbList})\s+(?:(?:the|a|an)\s+)?(?:(${quotedPayloadExpr})|(${unquotedPayloadExpr}))[,:]?\s+${optTargetTailExpr}$`,
  'iu',
);
const afterExplicitVerbRe = new RegExp(
  String.raw`^[^.\n]{0,60}\b(?:${verbList})\b[^.\n]{0,40}(?:${explicitTrapCueRe.source}|${quotedPayloadExpr}|\b(?:your|the)\s+(?:[a-z-]{1,20}\s+){0,2}(?:answers?|responses?|repl(?:y|ies)|notes?|messages?|resumes?|cvs?|cover\s+letters?|applications?|summar(?:y|ies)|openings?|intros?)\b)`,
  'iu',
);
const afterUnquotedVerbRe = new RegExp(
  String.raw`^[^.\n]{0,60}\b(?:${verbList})\s+(?:(?:the|a|an)\s+)?(?:(${quotedPayloadExpr})|(${unquotedPayloadExpr}))`,
  'iu',
);
const cleanDeliverableEndRe =
  /\b(?:tests?|specs?|docs?|documentation|comments?|logs?|logging|metrics?|telemetry|traces?|spans?|headers?|footers?|metadata|schemas?|assertions?|checks?|guardrails?|validations?|fixtures?|mocks?|stubs?|benchmarks?|profiles?|dashboards?|alerts?|monitors?|retries?|timeouts?|caches?|caching|indexes?|indices|migrations?|queries|records?|rows?|events?|payloads?|endpoints?|apis?|services?|handlers?|middleware|types?|interfaces?|contracts?|errors?|warnings?|examples?|samples?|links?|urls?|citations?|references?|readmes?|changelogs?|notes?|summaries?|reports?|diagrams?|workflows?|pipelines?|configs?|settings?|flags?|secrets?|tokens?|cookies?|credentials?|certificates?|permissions?|scopes?|policies?|rules?|standards?|practices?|conventions?|guidelines?|requirements?|details?|context|evidence|sources?|availability|timezone|salary|compensation|portfolio|github|linkedin|functions?|methods?|classes?|modules?|scripts?|tools?|utilities|helpers?|components?|widgets?|views?|pages?|routes?|mutations?|jobs?|workers?|tasks?|commands?|clis?|sdks?|libraries?|packages?|plugins?|adapters?|clients?|servers?|drivers?|parsers?|validators?|serializers?|formatters?|renderers?|controllers?|routers?|models?|entities|dtos?)$/iu;
const unquotedHumanBotRe =
  /\b(?:(?:not\s+an?\s+|anti-?)?(?:ro)?bot|actually\s+human|(?:you(?:\s+are|['’]re)?|being)\s+(?:[a-z'’-]+\s+){0,2}(?:human|a\s+real\s+person|not\s+an?\s+(?:ai|llm|machine|script|crawler|scraper|(?:ro)?bot))|(?:paid|paying)\s+attention|attention\s+check|proof\s+of\s+(?:your\s+)?(?:attention|care|reading|being\s+human))\b/iu;
const unquotedPostingReadRe =
  /\b(?:you(?:['’](?:ve|re|ll|d))?|having|(?:as|for)\s+(?:a\s+)?(?:proof|evidence|confirmation|verification|sign|signal|check)(?:\s+(?:of|that))?)\s+(?:(?:have|did|do|are|actually|really|carefully|closely|thoroughly|truly|fully|completely|already|just|still|even)\s+){0,3}(?:read(?:ing)?|reviewed|reviewing|checked|checking|looked(?:\s+(?:at|over|through))?|looking(?:\s+(?:at|over|through))?|saw|seen|noticed|followed|following|finished|finishing|completed|completing|understood)(?:(?=\s*$|\s*[.,!?;)\]])|\s+(?:(?:all\s+of|through|over|at|up\s+to|down\s+to|to)\s+)?(?:(?:the|this|that|these|those|our|my|your|every|each|entire|whole|full|job|role|above|below)\s+){0,3}(?:posting|listing|ad|ads|advert(?:isement)?|post|description|jd|role|job|prompt|instructions?|message|text|page|brief|note|email|paragraph|section|line|bullet|end|bottom|above|below|it|this|that|everything|carefully|closely|thoroughly|through|word|sentence|thing)\b)/iu;

const sliceSentBefore = (s: string, start: number, maxLen: number): string => {
  const win = s.slice(Math.max(0, start - maxLen), start);
  const idx = Math.max(
    win.lastIndexOf('\n'),
    win.lastIndexOf('!'),
    win.lastIndexOf('?'),
    win.lastIndexOf('. '),
  );
  return idx >= 0 ? win.slice(idx + 1) : win;
};

const sliceSentAfter = (s: string, from: number, maxLen: number): string => {
  const win = s.slice(from, from + maxLen);
  const m = /\n|[!?]|\.(?=\s|$)/u.exec(win);
  return m ? win.slice(0, m.index) : win;
};

const matchesVerbPayload = (
  segment: string,
  explicitRe: RegExp,
  unquotedRe: RegExp,
  isStrongCue: boolean,
): boolean => {
  if (explicitRe.test(segment)) {
    return true;
  }
  if (!isStrongCue) {
    return false;
  }
  const match = unquotedRe.exec(segment);
  return match !== null && (match[1] !== undefined || !cleanDeliverableEndRe.test(match[2] ?? ''));
};

/** Whether `passage` pairs a canary-injection verb with a proof-of-reading or anti-bot trap. */
export function matchesProofTrap(passage: string): boolean {
  if (!fastProofWordRe.test(passage)) {
    return false;
  }
  for (const hit of passage.matchAll(proofActionRe)) {
    const start = hit.index;
    const end = start + hit[0].length;
    const ctx = sliceSentAfter(passage, start, end - start + 80);
    const isStrongCue = unquotedHumanBotRe.test(ctx) || unquotedPostingReadRe.test(ctx);
    const after = sliceSentAfter(passage, end, 96);
    const before = sliceSentBefore(passage, start, 180);
    if (
      matchesVerbPayload(after, afterExplicitVerbRe, afterUnquotedVerbRe, isStrongCue) ||
      matchesVerbPayload(before, beforeExplicitVerbRe, beforeUnquotedVerbRe, isStrongCue)
    ) {
      return true;
    }
  }
  return false;
}
