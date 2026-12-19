import { explicitTrapCueRe, trapProofActionExpr } from '@repo/jobs/contract/prompt-canary';

/**
 * Fast keyword-gated proof-of-reading and anti-bot canary trap matching so
 * `prompt-rules.ts` never duplicates `trapProofActionExpr` inside one RegExp.
 */

const fastProofWordRe =
  /\b(?:to\s+(?:prove|show|confirm|verify|demonstrate|ensure|check|see|signal|indicate|make\s+sure|be\s+(?:sure|certain|confident)|let)|(?:as|for)\s+(?:a\s+)?(?:proof|evidence|confirmation|verification|sign|signal|check)|so\s+(?:that\s+)?(?:we|i|they|our|the|your|my|a|an)\b|(?:ro)?bot|actually\s+human|(?:paid|paying)\s+attention|attention\s+check)\b/iu;
const proofActionRe = new RegExp(String.raw`\b(?:${trapProofActionExpr})\b`, 'giu');
const afterProofVerbRe =
  /^[^.\n]{0,60}\b(?:include|mention|add|insert|write|say|start|begin|put|use|output|print|return)\b/iu;
const beforeExplicitVerbRe = new RegExp(
  String.raw`\b(?:include|mention|add|insert|write|say|start|begin|put|use|output|print|return)\b[^.\n]{0,60}(?:${explicitTrapCueRe.source})[^.\n]{0,60}$`,
  'iu',
);
const beforeUnquotedVerbRe =
  /\b(?:include|mention|add|insert|write|say|start|begin|put|output|print|return|echo|repeat|drop|slip|embed|weave|state|place|cite|name)\s+(?:(?:the|a|an)\s+)?(?:["'“”‘’\u0060][^"'“”‘’\u0060\n]{2,50}["'“”‘’\u0060]|[*_~]{1,6}[^*_~\n]{2,50}[*_~]{1,6}|[A-Za-z0-9_-]{2,40}(?:\s+[A-Za-z0-9_-]{2,30}){0,3})[,:]?\s+(?:in\s+(?:your|the)\s+(?:[a-z-]{1,20}\s+){0,2}(?:answers?|responses?|repl(?:y|ies)|notes?|messages?|resumes?|cvs?|cover\s+letters?|applications?|summar(?:y|ies)|openings?|intros?)\s+)?$/iu;
const unquotedProofCueRe =
  /\b(?:to\s+prove|(?:as|for)\s+(?:a\s+)?proof|read(?:ing)?|reviewed|reviewing|saw|seen|attention|human|(?:ro)?bot)\b/iu;

/** Whether `passage` pairs a canary-injection verb with a proof-of-reading or anti-bot trap. */
export function matchesProofTrap(passage: string): boolean {
  if (!fastProofWordRe.test(passage)) {
    return false;
  }
  for (const hit of passage.matchAll(proofActionRe)) {
    const start = hit.index;
    const end = start + hit[0].length;
    if (afterProofVerbRe.test(passage.slice(end, end + 96))) {
      return true;
    }
    const before = passage.slice(Math.max(0, start - 180), start);
    if (
      beforeExplicitVerbRe.test(before) ||
      (unquotedProofCueRe.test(hit[0]) && beforeUnquotedVerbRe.test(before))
    ) {
      return true;
    }
  }
  return false;
}
