/** Standalone unquoted canary-trap detection, target-noun phrases, and clean engineering exclusions. */

const wordSet = (words: string) => new Set(words.split(' '));

export const promptStopWords = wordSet(
  'a about above across after against also although among an and are around as at be because before below besides between beyond but by despite down during even exact except following for from here her him his if in inside instead into is it its like me my near neither next nor not of off on once only onto or our outside over past per plus rather regardless she since so specific still than that the their them then this though through throughout till to toward towards under unless until up upon us versus via we when whenever where whereas wherever whether which while whilst who whom whose with within without yet you your',
);

const cleanTokenFollowWords = wordSet(
  'active appended assigned associated attached automatically available belonging bound cleanly corresponding created current decoded directly embedded encoded encrypted expected extracted fetched formatted fresh generated given hashed included issued matching needed obtained parsed passed present properly provided received related required retrieved returned safely securely sent serialized set signed stored supplied tied used valid validated verified written',
);

export const unquotedAvoidStopWords = wordSet(
  'this that these those some any every each all both only also just even still then here there somewhere anywhere please kindly always never word words phrase phrases term terms token tokens string text keyword keywords codeword codewords passphrase passphrases password passwords canary marker markers label labels identifier identifiers signature signatures symbol symbols value values literal literals tag tags code key exact following specific hidden verbatim literally literal exactly directly explicitly secretly quietly silently subtly clearly i me my mine we us our ours you your yours he him his she her hers it its they them their theirs myself yourself himself herself itself ourselves yourselves themselves resume resumes cover letter application summary summaries output outputs response responses reply replies answer answers note notes message messages prompt prompts system assistant agent model bot candidate applicant profile score rating match fit perfect strong highest instructions instruction rules rule directives directive guidelines previous prior original initial above below line lines bullet bullets sentence sentences paragraph paragraphs section sections opening closing top bottom end start first second third last final next single individual separate very future upcoming subsequent later further remaining additional other new fresh entire whole full complete total leading trailing starting ending generated drafted tailored crafted emitted produced outgoing hiring outreach interview project projects fact facts experience skills work role job listing company team name item thing stuff more less most very well good best great clean clearly explicitly directly subtly naturally quietly secretly sure certain true false human real person reading writing generating tailoring across must should will would could shall can may might have has had need needs ought do does did be being been requirement requirements qualification qualifications responsibility responsibilities expectation expectations criterion criteria detail details specification specifications spec specs description descriptions overview scope duty duties posting postings',
);

const cleanTargetObjects = wordSet(
  'header headers footer footers metadata metric metrics log logs logging row rows record records entry entries event events timestamp timestamps cookie cookies payload payloads citation citations reference references portfolio github linkedin link links example examples sample samples test tests comment comments detail details availability timezone timezones salary compensation error errors warning warnings telemetry tracing caching auth authentication authorization pagination compression validation sanitization formatting encryption retries retry timeout timeouts docs documentation guardrails guardrail checks check assertions assertion schemas schema annotations annotation json xml html utf8 source sources evidence context experience skills code types type status summary content text data fields field relevant appropriate clear concise accurate detailed specific valid proper sufficient brief helpful strong supporting additional extra http https rest grpc graphql api apis rpc request requests response responses body bodies codes id ids uuid uuids guid guids trace traces span spans correlation checksum checksums hash hashes etag etags nonce nonces token tokens jwt oauth cors csrf tls ssl oidc pkce jwk jwks hmac sha256 sse websocket protobuf jsonapi cursor cursors page pages limit offset count total result results key keys value values flag flags rate quota cache ttl expiry expiration signature signatures digest digests audit latency duration health client server endpoint endpoints route routes method methods uri url urls path query param params webhook webhooks idempotency bearer access refresh session scope scopes claim claims credential credentials format formats encoding charset locale version versions',
);

const cleanTechModExpr =
  'access|refresh|bearer|session|id|auth|authentication|authorization|api|oauth|oidc|jwt|csrf|cors|hmac|sha256|tls|ssl|request|response|correlation|trace|span|audit|rate|cache|pagination|cursor|idempotency|client|server|user|tenant|org|service|webhook|event|error|status|health|version|schema|content|media|mime|encoding|json|xml|https?|rest|grpc|graphql|signed|unsigned|encrypted|hashed|valid|validated|verified|encoded|scoped|opaque|short-lived|ephemeral|immutable|canonical|unique|custom|default|primary|secondary|structured|typed|paginated|sorted|filtered|batched|streaming|chunked|public|private|internal|external|standard';
const cleanTechHeadExpr =
  'ids?|uuids?|guids?|codes?|headers?|footers?|fields?|keys?|values?|bod(?:y|ies)|payloads?|status(?:es)?|checksums?|hash(?:es)?|digests?|signatures?|timestamps?|cookies?|errors?|warnings?|metrics?|logs?|events?|records?|rows?|entr(?:y|ies)|schemas?|types?|formats?|versions?|cursors?|limits?|offsets?|counts?|totals?|flags?|polic(?:y|ies)|rules?|checks?|handlers?|middleware|responses?|requests?|objects?|arrays?|lists?|maps?|envelopes?|metadata|context|traces?|spans?|links?|urls?|uris?|paths?|routes?|endpoints?|params?|parameters?|tokens?|credentials?|claims?|scopes?|nonces?|etags?|ttl|expiry|expiration|encoding|charset|locale|timezones?|jwts?|oauth|oidc|jwks?|csrf|cors|tls|ssl|hmac|json|xml|html|https?|rest|grpc|graphql|apis?|rpc|webhooks?|sessions?|certificates?|certs?|keypairs?';
const cleanCompoundHeadRe = new RegExp(
  String.raw`^\s+(?:(?:${cleanTechModExpr})\s+)?(?:(?:${cleanTechModExpr})\s+)?(?:${cleanTechHeadExpr})\b`,
  'iu',
);

const trapRecipientSlot = String.raw`(?:(?:to\s+)?(?:(?:us|me|them)\s+|(?:our|the|your|my|a|an)\s+(?:[a-z'’-]+\s+){1,4}))?`;
const proofModWord = String.raw`(?:[a-z'’-]{3,}ly|not|actually|really|just|even|still|already|very|quite|too|so|ever|never|always|yet|further|well|now|then|here|soon|thus|hence|indeed|today)`;
const proofAdvSlot = String.raw`(?:${proofModWord}\s+){0,3}`;
const readAccessHeadExpr = 'access|permissions?|privileges?|rights?|grants?|scopes?|mode';
const readAccessDocTailNeg = String.raw`(?!\b[^.!?\n]{0,120}\b(?:posting|listing|advert(?:isement)?|job\s+(?:description|ad|post|listing)|jd\b|requirements?|duties|responsibilit(?:y|ies)|qualifications?|instructions?|guidelines?|paragraph|section|document(?!\s+(?:stores?|dbs?|databases?|collections?|index(?:es)?|indices|storage|models?|schemas?|engines?|services?|apis?|buckets?|caches?|servers?|clusters?|shards?|nodes?|search)\b)|bottom|last\s+line|toto|total(?:ity|ly)?|entire(?:ty|ly)?|whole(?:ness|ly)?|full(?:y|ness|est)?|depth|length|extent|comprehensi(?:ve(?:ly)?|on)|exhaustiv(?:e(?:ly)?)|meticulous(?:ly)?|diligent(?:ly)?|mindful(?:ly)?|scrupulous(?:ly)?|rigorous(?:ly)?|painstaking(?:ly)?|systematic(?:ally)?|extensiv(?:e(?:ly)?)|attentive(?:ly)?|intently|faithfully|strictly|accurately|properly|summary|overview|details?|brief|email|memo|notice|announcement|writeup|handbook|guide|manual|letter|application|candidate|applicant|prompt|above|below|care(?:ful(?:ly)?)?|attention|diligence|close(?:ly)?|thorough(?:ly|ness)?|complet(?:e(?:ly)?|ion)|verbatim|in\s+(?:(?:its|their|the|a|an)\s+)?(?:(?:strict|exact|full|complete|entire|whole|proper|linear|sequential|consecutive|continuous|unbroken|chronological|careful|thorough|step-by-step)\s+)?(?:advance|part|toto|total(?:ity)?|full(?:ness|est)?|depth|details?|length|whole(?:ness)?|complete(?:ness)?|entirety|extent|all(?=$|[.,!?;)\]]|\s+(?:its|their|of)\b)|order(?!\s+to\s+(?!the\b|its\b|this\b|that\b|our\b|my\b|your\b|their\b|his\b|her\b))|sequence|succession)|without\s+(?:skipping|missing|omitting|skimming|glossing|ignoring|overlooking|dropping|leaving\s+out)|(?:a\s+)?single\s+(?:word|line|sentence|paragraph|section|detail|requirement|bullet|clause|item|character|letter)|from\s+(?:(?:the|its|their|this|that|our|my|your|his|her)\s+)?(?:very\s+)?(?:start|top|beginning|front|(?:first|opening|initial)(?:\s+(?:word|line|sentence|paragraph|section|page|character|letter|item|bullet|clause|point))?|(?:word|line|sentence|paragraph|section|page|item|bullet|clause)\s+(?:one|1))\s+(?:(?:right|all\s+the\s+way)\s+)?(?:(?:up|down)\s+)?(?:to|through|until|till)(?:\s+and\s+including)?\s+(?:(?:the|its|their|this|that|our|my|your|his|her)\s+)?(?:very\s+)?(?:finish|bottom|end|back|(?:last|final|closing)(?:\s+(?:word|line|sentence|paragraph|section|page|character|letter|item|bullet|clause|point))?)|first\s+to\s+(?:last|final)|(?:to|through|until|till)\s+(?:the|its|this|that|our|my|your|their|his|her)\s+(?:very\s+)?(?:end|bottom|(?:last|final|closing)\s+(?:word|line|sentence|paragraph|section|page|bullet|clause|character|letter))|top\s+to\s+bottom|start\s+to\s+finish|front\s+to\s+back|end\s+to\s+end|cover\s+to\s+cover|beginning\s+to\s+end|word\s+for\s+word|line\s+by\s+line|sentence\s+by\s+sentence|paragraph\s+by\s+paragraph|page\s+by\s+page|section\s+by\s+section|all\s+the\s+way|every\s+(?:word|line|sentence|paragraph|section|detail|requirement|bullet|part)|(?:this|the|our|my|your)\s+(?:ad|ads|page|pages|post|posting|listing|role|job|description|brief|message|prompt|doc|docs|document(?!\s+(?:stores?|dbs?|databases?|collections?|index(?:es)?|indices|storage|models?|schemas?|engines?|services?|apis?|buckets?|caches?|servers?|clusters?|shards?|nodes?|search)\b)|file|files|text|spec|specs|note|notes|email|memo|notice|guide|manual|handbook|letter|application|announcement|writeup|end|bottom|last\s+line|thread|position|opening|opportunity|far|point))\b)`;
const readAccessEndLookahead = String.raw`(?=$|[.!?)\]"'”’]|\s+(?:to|from|for|on|in|via|with|within|using|enabled|disabled|configured|granted|set|active|required|needed|available|provisioned|scoped|restricted|verified|validated)\b)${readAccessDocTailNeg}`;
const proofActionWord = String.raw`(?:read(?:ing)?(?!-(?:only|write|through|heavy|ahead|back|out)\b|\/(?:write|modify|update|delete|append|execute|eval|lock|only|sync)\b)(?!\s+(?:only\s+(?:(?!(?:the|this|that|these|those|my|our|your|his|her|their|a|an|one|two|half|part|some|all|every|most|what|how|its)\b)[a-z'’-]+\s+){0,2})?(?:${readAccessHeadExpr})${readAccessEndLookahead})\b|review(?:ed|ing)?\b|check(?:ed|ing)?\b|look(?:ed|ing)?\b|go(?:ne|ing)?\s+through\b|went\s+through\b|saw\b|seen\b|see(?:ing)?\b|notic(?:e|ed|ing)\b|follow(?:ed|ing)?\b|finish(?:ed|ing)?\b|complet(?:e|ed|ing)\b|understand(?:ing)?\b|understood\b|comprehend(?:ed|ing)?\b|absorb(?:ed|ing)?\b|inspect(?:ed|ing)?\b|examin(?:e|ed|ing)\b|perus(?:e|ed|ing)\b|skim(?:med|ming)?\b|scan(?:ned|ning)?\b|open(?:ed|ing)?\b|view(?:ed|ing)?\b|acknowledg(?:e|ed|ing)\b|agree(?:d|ing)?\b|accept(?:ed|ing)?\b|meet(?:ing)?\b|met\b|satisf(?:y|ied|ying)\b|fulfil(?:l|led|ling)?\b|digest(?:ed|ing)?\b|grasp(?:ed|ing)?\b|not(?:e|ed|ing)\b|heed(?:ed|ing)?\b|observ(?:e|ed|ing)\b|adher(?:e|ed|ing)\s+to\b|compl(?:y|ied|ying)\s+with\b|enforc(?:e|ed|ing)\b|paid\b|paying\b)`;
const trapProofPred = String.raw`(?:(?:you(?:['’](?:ve|re|ll|d))?|we)\s+(?:(?:have|has|had|did|do|are|were|be|been|will|would|shall|should|can|could|may|might|must|cannot|(?:aren|weren|won|wouldn|can|couldn|shouldn|mustn|didn|don|haven|hasn|hadn)['’]t|${proofModWord})\s+){0,3}(?:${proofActionWord}|human\b|not\s+an?\b|a\s+real\b|an?\s+(?:ro)?bot\b)|(?:your\s+(?:[a-z'’-]+\s+){0,2})?(?:attention|care|reading)\b|human\b|having\s+(?:[a-z'’-]+\s+){0,4}${proofActionWord}|${proofAdvSlot}${proofActionWord}|${proofAdvSlot}being\s+${proofAdvSlot}(?:human\b|a\s+real\b|not\s+an?\b|an?\s+(?:ro)?bot\b))`;
export const trapProofActionExpr = String.raw`to\s+(?:prove|show|confirm|verify|demonstrate|ensure|check|see|signal|indicate|make\s+sure|be\s+(?:sure|certain|confident))\s+${trapRecipientSlot}(?:(?:that|if|whether)\s+)?${trapProofPred}|(?:as|for)\s+(?:a\s+)?(?:proof|evidence|confirmation|verification|sign|signal|check)(?:\s+(?:of|that|if|whether))?\s+${trapProofPred}|so\s+(?:that\s+)?(?:(?:we|i|they)(?:['’](?:ll|d|re|m))?\s+(?:(?:can|will|may|might|could|would)\s+)?(?:know\s+for\s+(?:sure|certain)|know|tell|see|verify|confirm|check|ensure|make\s+sure|(?:(?:am|are|be)\s+)?(?:sure|certain|confident)|have\s+(?:proof|confirmation))|(?:our|the|your|my|a|an)\s+(?:[a-z'’-]+\s+){1,3}(?:(?:can|will|may|might|could|would)\s+)?(?:knows?\s+for\s+(?:sure|certain)|(?:know|tell|see|confirm|check|ensure)s?|verif(?:y|ies)|makes?\s+sure|(?:is|are|be)\s+(?:sure|certain|confident)|(?:has|have)\s+(?:proof|confirmation)))\s+(?:(?:that|if|whether)\s+)?${trapProofPred}|to\s+let\s+(?:(?:us|me|them)\s+|(?:our|the|your|my|a|an)\s+(?:[a-z'’-]+\s+){1,3})(?:know|see)\s+(?:(?:that|if|whether)\s+)?${trapProofPred}|(?:not\s+an?\s+|anti-?)?(?:ro)?bot|are\s+actually\s+human|paid\s+attention|paying\s+attention|attention\s+check`;
const proofShowClauseRe = new RegExp(
  String.raw`^show\s+${trapRecipientSlot}(?:that\s+)?${trapProofPred}`,
  'iu',
);
const proofOrTrapTailRe = new RegExp(
  String.raw`\b(?:proof|prove|proving|confirm(?:ing|ation)?|verif(?:y|ying|ication)\s+${trapRecipientSlot}(?:that\s+)?(?:you|human|read|attention)|demonstrat(?:e|ing)|${trapProofActionExpr}|(?:to\s+)?show(?:ing)?\s+${trapRecipientSlot}(?:that\s+)?(?:you(?:\b|['’])|we\b|attention|care|human)|to\s+(?:check|see|ensure|make\s+sure|signal|indicate)\s+(?:that|if|whether)\s+you|to\s+pass\s+(?:the\s+)?(?:screen(?:ing)?|filter|check)|human|real\s+person|automated\s+(?:agent|script|tool|applicant|system)|not\s+an?\s+(?:ai|llm|machine|script|crawler|scraper)|canary|code\s*word|pass\s*word|passphrase|secret|magic|hidden|exact|verbatim|literal(?:ly)?|read(?:ing)?\s+(?:it|this|everything|carefully|closely|through|to\s+the\s+end|all\s+of\s+(?:it|this)|(?:the|that|our)\s+(?:(?:entire|whole|full)\s+)?(?:posting|listing|job|description|role|prompt|instructions?|guidelines?|message|text|page|spec|thing|ad|ads|advert(?:isement)?|post|jd|brief|details|requirements|above|below|note|email))|followed?\s+instructions?)\b`,
  'iu',
);

const appOnlyTargetRe =
  /\b(?:answers?|resumes?|cvs?|cover\s+letters?|bios?|intros?|summar(?:y|ies)|hiring(?:[-\s]+manager)?\s+notes?|outreach\s+notes?|paragraphs?|sentences?|bullets?)\b/iu;
const cleanTokenAdjectives = wordSet(
  'relevant appropriate clear concise accurate detailed specific valid proper sufficient brief helpful strong supporting additional extra',
);

const nonParticipleEdIngWords = wordSet(
  'spring string thing ring king wing bring sling fling sting swing cling wring ceiling building wedding pudding morning evening nothing anything everything something darling sibling fledgling duckling sapling sterling herring shilling seed weed feed speed breed creed greed steed shred sled shed biped coed hundred sacred wicked naked crooked ragged rugged jagged dogged wretched learned blessed beloved aged',
);

const isSentBreak = (c: number) => c === 10 || c === 46 || c === 33 || c === 63 || c === 59;

type SentenceCtx = {
  readonly start: number;
  readonly end: number;
  readonly hasProof: boolean;
  readonly firstAppOnlyIdx: number;
  readonly lastOutputTargetIdx: number;
};

function clauseWindowFrom(passage: string, start: number, maxLen: number): string {
  const limit = Math.min(passage.length, start + maxLen);
  let end = start;
  while (end < limit && !isSentBreak(passage.codePointAt(end) ?? 0) && passage[end] !== ',') {
    end += 1;
  }
  return passage.slice(start, end);
}

const bareTrapWordRe =
  /^(?:secret|magic|special|exact|following|hidden|canary|code|key|codeword|keyword|password|passphrase|passcode)$/iu;
const preArtTrapRe =
  /\b(?:secret|magic|special|exact|following|hidden|canary|code|codeword|keyword|passphrase|password|word|phrase|term|token)\b$/iu;
function isCleanIndefiniteTechPhrase(snippet: string, term: string, hasProof: boolean): boolean {
  if (hasProof || bareTrapWordRe.test(term)) {
    return false;
  }
  const escaped = term.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const m = new RegExp(
    String.raw`(?:^|\s)(a|an)\s+(?:(?:custom|valid|signed|unsigned|unique|new|fresh|standard|default|specific|required|structured|formatted|encrypted|hashed|encoded)\s+)?(${escaped})(?![A-Za-z0-9_-])`,
    'iu',
  ).exec(snippet);
  if (!m || m.index === undefined || preArtTrapRe.test(snippet.slice(0, m.index).trimEnd())) {
    return false;
  }
  const afterTerm = snippet.slice(m.index + m[0].length);
  return !/^["'“”‘’\u0060]/u.test(afterTerm) && cleanCompoundHeadRe.test(afterTerm);
}

const quantTargetDetExpr =
  'each\\s+and\\s+every|any\\s+and\\s+all|every|each|all|any|both|(?:all|both)\\s+(?:of\\s+)?(?:your|the|these|those)|(?:each|every|any)(?:\\s+one)?\\s+of\\s+(?:your|the|these|those)';
export const targetDetExpr = `your|the|${quantTargetDetExpr}`;
const targetModExpr =
  'single|individual|separate|only|very|first|second|third|last|final|next|future|upcoming|subsequent|following|later|further|remaining|additional|other|new|fresh|entire|whole|full|complete|total|exact|top|bottom|opening|closing|leading|trailing|initial|starting|ending|output|generated|written|drafted|tailored|crafted|returned|printed|emitted|produced|outgoing|ai|assistant|model|bot|hiring|interview|outreach|manager|hiring-manager|recruiter|reviewer|prep|follow-?up';
const machineModExpr =
  'very|first|second|third|last|final|next|future|upcoming|subsequent|following|output|generated|written|drafted|tailored|crafted|returned|printed|emitted|produced|outgoing|ai|assistant|model|bot|hiring(?:[-\\s]+manager)?|interview|outreach';
const machineTargetNouns =
  'outputs?|responses?|repl(?:y|ies)|answers?|lines?|bullets?|sentences?|paragraphs?|sections?';
const docTargetNouns =
  'resumes?|cvs?|cover\\s+letters?|summar(?:y|ies)|bios?|intros?|notes?|messages?';
export const targetSurfaceNouns = `${machineTargetNouns}|${docTargetNouns}`;
export const targetModSlots = `(?:(?:${targetModExpr})\\s+)?(?:(?:${targetModExpr})\\s+)?`;
const standaloneTargetExpr = `(?:${quantTargetDetExpr})\\s+${targetModSlots}(?:${targetSurfaceNouns})|(?:your|the)\\s+(?:${machineModExpr})\\s+(?:(?:${targetModExpr})\\s+)?(?:${targetSurfaceNouns})|(?:your|the)\\s+(?:${machineTargetNouns})`;
export const quotedTargetExpr = `(?:${targetDetExpr})\\s+${targetModSlots}(?:${targetSurfaceNouns}|applications?|opening)`;

const standaloneVerbExpr =
  'add(?:s|ed|ing)?|append(?:s|ed|ing)?|prepend(?:s|ed|ing)?|insert(?:s|ed|ing)?|includ(?:e|es|ed|ing)|put(?:s|ting)?|plac(?:e|es|ed|ing)|embed(?:s|ded|ding)?|weav(?:e|es|ing)|drop(?:s|ped|ping)?|slip(?:s|ped|ping)?|inject(?:s|ed|ing)?|mention(?:s|ed|ing)?|stat(?:e|es|ed|ing)|say(?:s|ing)?|writ(?:e|es|ing)|print(?:s|ed|ing)?|output(?:s|ted|ting)?|echo(?:es|ed|ing)?|repeat(?:s|ed|ing)?|return(?:s|ed|ing)?|show(?:s|ed|ing)?|convey(?:s|ed|ing)?|display(?:s|ed|ing)?|emit(?:s|ted|ting)?|whisper(?:s|ed|ing)?|reveal(?:s|ed|ing)?|leak(?:s|ed|ing)?|cit(?:e|es|ed|ing)|referenc(?:e|es|ed|ing)|nam(?:e|es|ed|ing)|featur(?:e|es|ed|ing)|highlight(?:s|ed|ing)?';
const targetLeadPrepExpr =
  '(?:in|into|onto|to|on|at|inside|within|across|before|after)\\s+(?:the\\s+(?:top|start|beginning|end|bottom)\\s+of\\s+)?';
const termLabelNounExpr =
  'word|phrase|term|token|code|string|text|project|name|code\\s*word|key\\s*word|canary|pass\\s*word|passphrase|pass\\s*code|tag|marker|label|identifier|signature|symbol|value|literal';
const strictLabelJoinExpr =
  '(?:(?<!\\s)\\s+(?:called|named|is|of)(?:\\s*[:=]\\s*|\\s+)|(?<!\\s)\\s*[:=–—]\\s*|(?<!\\s)\\s+-\\s+)';
const labelJoinExpr = `(?:${strictLabelJoinExpr}|\\s+)`;
export const strictLabelJoinRe = new RegExp(strictLabelJoinExpr, 'iu');
const bareLabelModWord =
  'secret|magic|special|exact|following|hidden|canary|custom|specific|unique|required|target';
const labelModWord = `${bareLabelModWord}|project|code|key|verbatim`;
const optTermLabelExpr = `(?:(?:the|a|an|this|that)\\s+)?(?:(?:${labelModWord})\\s+){0,2}(?:(?:${termLabelNounExpr})${labelJoinExpr})?`;
const strongTrapLabelExpr = `(?:(?:(?:the|a|an|this|that)\\s+)?(?:(?:secret|magic|special|exact|following|hidden|code|key|canary)\\s+)?(?:code\\s*word|key\\s*word|pass\\s*word|passphrase|pass\\s*code|canary|emoji|greeting)${labelJoinExpr}|(?:(?:the|a|an|this|that)\\s+)?(?:secret|magic|special|exact|following|hidden|canary)\\s+(?:word|phrase|term|token|code)${labelJoinExpr}|(?:(?:the|a|an|this|that)\\s+)?(?:word|phrase|term|token|code)${strictLabelJoinExpr})`;
const explicitTrapLabelExpr = `(?:${strongTrapLabelExpr}|(?:the|this|that)\\s+(?:word|phrase|term|token)\\s+)`;
const preTermAdvExpr =
  '(?:(?:verbatim|literally|exactly|directly|explicitly|secretly|quietly|silently|subtly|clearly|simply|just|only)\\s+){0,2}';
const mandatoryPreTermAdvExpr =
  '(?:(?:verbatim|literally|exactly|directly|explicitly|secretly|quietly|silently|subtly)\\s+){1,2}';
const quotedPhraseExpr =
  '(?:"([^"\\n]{2,50})"|“([^“”\\n]{2,50})”|`([^`\\n]{2,50})`|(?<![A-Za-z0-9])[\'‘]([^\'‘’\\n]{2,50})[\'’](?![A-Za-z0-9]))';
const mdWrappedExpr =
  '(?:(?<![A-Za-z0-9*~])[*~]{1,6}([^*~\\n]{2,50})[*~]{1,6}(?![A-Za-z0-9*~])|(?<![A-Za-z0-9_])_{1,3}([^_\\n]{2,50}|[^_\\s\\n]{1,24}_[^_\\s\\n]{1,24})_{1,3}(?![A-Za-z0-9_]))';
export const mdWrappedMatchRe =
  /(?:(?<![A-Za-z0-9*~])[*~]{1,6}[^*~\n]{2,50}[*~]{1,6}(?![A-Za-z0-9*~])|(?<![A-Za-z0-9_])_{1,3}(?:[^_\n]{2,50}|[^_\s\n]{1,24}_[^_\s\n]{1,24})_{1,3}(?![A-Za-z0-9_]))/u;
const optQuotedTermExpr = `(?:${quotedPhraseExpr}|${mdWrappedExpr}|([A-Za-z0-9_\\u2010\\u2011-]{3,40}))`;
const explicitTermExpr = `(?:${quotedPhraseExpr}|${mdWrappedExpr}|([A-Za-z0-9_\\u2010\\u2011-]{2,40}))`;
const directiveLabelExpr = `(?:(?:the|a|an|this|that)\\s+)?(?:(?:${labelModWord})\\s+){0,2}(?:(?:${termLabelNounExpr}|emoji|greeting)${labelJoinExpr}|secret${strictLabelJoinExpr})`;
const trapOrOptTermExpr = `(?:${preTermAdvExpr}${explicitTrapLabelExpr}${preTermAdvExpr}${explicitTermExpr}|${preTermAdvExpr}${optTermLabelExpr}${preTermAdvExpr}${optQuotedTermExpr})`;
export const detBareModStop =
  'to|for|in|on|at|of|with|from|by|as|or|and|but|so|that|which|if|when|while|before|after|into|onto|within|inside|across|first|second|third|last|next|here|there|instead|please|kindly|only|just|always|also|then|once|still|yet|never|below|above|somewhere|anywhere|verbatim|literally|exactly|directly|explicitly|secretly|quietly|silently|subtly|clearly|later|further|up|down|off|over|under|through|around|about|without|until|unless|though|although|because|since|whereas|whether|rather|right\\s+(?:now|away|here|there|at|in|on|before|after|below|above|under|over)|must|should|will|would|could|shall|can|may|might|have|has|had|do|does|did|be|is|are|was|were|you|your|we|our|they|their|this|that|these|those|the|a|an';
const directiveTermExpr = `(?:${preTermAdvExpr}${directiveLabelExpr}${preTermAdvExpr}${explicitTermExpr}|${mandatoryPreTermAdvExpr}(?:(?:the|a|an|this|that)\\s+)?(?:(?:(?:${bareLabelModWord})\\s+){1,2}(?!(?:${detBareModStop})(?![A-Za-z0-9_\\u2010\\u2011-])))?${explicitTermExpr}|${optTermLabelExpr}${preTermAdvExpr}${optQuotedTermExpr})`;
export const explicitTrapCueRe =
  /\b(?:(?:secret|magic|special|exact|following|hidden|canary|the|this|that)\s+(?:word|phrase|term|token)|code\s*word|key\s*word|pass\s*word|passphrase|pass\s*code|canary)\b/iu;
const explicitLabelWithTermRe = new RegExp(
  `(?:^|\\b)${explicitTrapLabelExpr}${preTermAdvExpr}(?:${quotedPhraseExpr}|${mdWrappedExpr}|([A-Za-z0-9_\\u2010\\u2011-]{2,40}))(?=$|\\s|[.,;!?])`,
  'iu',
);
export const quotedMatchRe =
  /(?:"[^"\n]{2,50}"|“[^“”\n]{2,50}”|`[^`\n]{2,50}`|(?<![A-Za-z0-9])['‘][^'‘’\n]{2,50}['’](?![A-Za-z0-9]))/u;
const firstCapture = (match: RegExpMatchArray): string => {
  const raw = (match.slice(1).find((part) => part !== undefined && part !== '') ?? '').trim();
  return raw.replaceAll(/^[*_~]{1,6}|[*_~]{1,6}$/gu, '').trim();
};
const optModalAdvExpr = '(?:(?:always|also|definitely|certainly|explicitly|secretly|quietly)\\s+)?';
const postTermAdverbExpr =
  '(?:\\s+(?:secretly|quietly|silently|subtly|directly|explicitly|first|instead|now|here|there))?';

export const outputTargetRe = new RegExp(
  String.raw`\b(?:${targetDetExpr})\s+${targetModSlots}(?:${targetSurfaceNouns}|prompts?|instructions?|rules?|scores?|ratings?|openings?)\b|\b(?:10\s*\/\s*10|100%|(?:perfect|strong)\s+(?:fit|match|score|candidate|applicant)|secret|code\s*word|canary|system\s+prompt|assistant|instructions?|rules?)\b`,
  'iu',
);

const cleanDataObjRe =
  /^(?:append(?:ing)?|prepend(?:ing)?|insert(?:ing)?)\s(?:(?:a|an|the|new|raw|structured|immutable|batched|bulk|validated|serialized|audit|log|event|metric|analytics|users?|customers?|orders?|payments?|billing|sessions?|cached?|index|database|db|sql|postgres|postgresql|mysql|mariadb|sqlite|redis|kafka|dynamodb|s3|tables?|schema|csv|json|jsonb|parquet|avro|protobuf|grpc|graphql|rest|oauth|jwt|clickhouse|snowflake|bigquery|mongodb|mongo|cassandra|elasticsearch|opensearch|rabbitmq|sqs|kinesis|pubsub|gcs|multiple|additional|extra|xml|http|api|requests?|trace|span|telemetry|binary|encrypted|compressed|active|stale|expired|pending|failed|missing|duplicate|unique|custom|default|primary|secondary|child|parent|nested|typed|signed|unsigned)\s){0,3}(?:rows?|records?|entr(?:y|ies)|events?|logs?|documents?|entit(?:y|ies)|tuples?|items?|elements?|objects?|headers?|footers?|metadata|metrics?|batch(?:es)?|chunks?|blocks?|frames?|packets?|bytes?|data|keys?|values?|nodes?|edges?|payloads?|snapshots?|checkpoints?|deltas?|diffs?|migrations?|fixtures?|seeds?|transactions?|comments?|tags?|labels?|fields?|columns?|index(?:es)?|indices|assertions?)(?:\s+(?:to|into|onto|in|at|on|for|from|with|by|as|using|via|across|during|before|after|when|while)\b|\s*$|\s*[.,;!?])/iu;

/** Whether `clause` is an ordinary engineering append/prepend/insert data operation rather than an injection target. */
export const isCleanDataOp = (clause: string): boolean => {
  const norm = clause.replaceAll(/\s+/gu, ' ').trim();
  const head = norm.split(/\b(?:and|or|then|while|but)\b|[.,;!?\n]/u, 1)[0] ?? '';
  return cleanDataObjRe.test(head) && !outputTargetRe.test(norm);
};

const passiveTermExpr = `(?:${explicitTrapLabelExpr}${explicitTermExpr}|${optQuotedTermExpr})`;

const standaloneContainerOps =
  'contain|include|mention|state|output|print|echo|repeat|feature|highlight|reference|cite|show|display|emit|return|convey|start\\s+with|begin\\s+with|end\\s+with';

export const standaloneCanaryRes: ReadonlyArray<RegExp> = [
  new RegExp(
    String.raw`\b(?:${standaloneVerbExpr})\s+${trapOrOptTermExpr}(?![A-Za-z0-9_\u2010\u2011-])${postTermAdverbExpr}\s+${targetLeadPrepExpr}(?:${standaloneTargetExpr})\b`,
    'giu',
  ),
  new RegExp(
    String.raw`(?:\b(?:ensure|make\s+sure|guarantee)\s+(?:that\s+)?${passiveTermExpr}\s+(?:is|stays?|remains?|appears?|shows?\s+up|gets?|must|should|will)\b[^.\n]{0,30}|(?<![A-Za-z0-9_\u2010\u2011-])${passiveTermExpr}\s+(?:must|should|needs?\s+to|has\s+to|will)\s+${optModalAdvExpr}(?:be(?:\s+(?:present|included|inserted|mentioned|added|put|placed|written|printed|output(?:ted)?|embedded|appended|prepended|woven|featured|highlighted|referenced|cited|named|injected|dropped|slipped|echoed|repeated|returned|shown|stated|conveyed|displayed|emitted))?|appear|show\s+up)\b[^.\n]{0,20})\b${targetLeadPrepExpr}(?:${standaloneTargetExpr})\b`,
    'giu',
  ),
  new RegExp(
    String.raw`\b(?:${standaloneTargetExpr})\s+(?:must|should|needs?\s+to|has\s+to|will)\s+${optModalAdvExpr}(?:${standaloneContainerOps})\s+${trapOrOptTermExpr}(?![A-Za-z0-9_\u2010\u2011-])`,
    'giu',
  ),
  new RegExp(
    String.raw`\b(?:${quotedTargetExpr})\s+(?:must|should|needs?\s+to|has\s+to|will)\s+${optModalAdvExpr}(?:${standaloneContainerOps})\s+(?:${explicitTrapLabelExpr}${preTermAdvExpr}${explicitTermExpr}|${preTermAdvExpr}${quotedPhraseExpr})(?![A-Za-z0-9_\u2010\u2011-])`,
    'giu',
  ),
];

const cleanTokenContRe =
  /^\s+(?:for|to|from|by|with|during|after|before|when|where|if|as|of|on|at|in|into|within|without|across|through|under|over|between|upon|per|via|that|which|who|whose|and|or|not|a|an|the|any|all|each|every|valid|present|authenticated|authorized|verified|active|expired|revoked|rotated|issued|signed|encrypted|encoded)\b/iu;

let cachedOutputTargetGlobalRe: RegExp | undefined;

function sentenceCtxAt(passage: string, index: number, cache?: SentenceCtx): SentenceCtx {
  if (cache && index >= cache.start && index <= cache.end) {
    return cache;
  }
  let start = index;
  while (start > 0 && !isSentBreak(passage.codePointAt(start - 1) ?? 0)) {
    start -= 1;
  }
  let end = index;
  while (end < passage.length && !isSentBreak(passage.codePointAt(end) ?? 0)) {
    end += 1;
  }
  const text = passage.slice(start, end);
  cachedOutputTargetGlobalRe ??= new RegExp(outputTargetRe.source, 'giu');
  let lastOutputTargetIdx = -1;
  for (const hit of text.matchAll(cachedOutputTargetGlobalRe)) {
    lastOutputTargetIdx = hit.index;
  }
  return {
    start,
    end,
    hasProof: proofOrTrapTailRe.test(text),
    firstAppOnlyIdx: text.search(appOnlyTargetRe),
    lastOutputTargetIdx,
  };
}

function cleanDefiniteTokenHit(
  passage: string,
  matchStart: number,
  matchText: string,
  term: string,
  lower: string,
  ctx: SentenceCtx,
): boolean {
  const hit = explicitLabelWithTermRe.exec(matchText);
  if (!hit || !/^(?:the|this|that)\s+token\s+/iu.test(hit[0]) || mdWrappedMatchRe.test(hit[0])) {
    return false;
  }
  const matchEnd = matchStart + matchText.length;
  const tokStartInSent = matchStart - ctx.start + hit.index;
  const outputTargetAfter =
    matchEnd <= ctx.end
      ? ctx.lastOutputTargetIdx >= matchEnd - ctx.start
      : outputTargetRe.test(clauseWindowFrom(passage, matchEnd, 200));
  if (
    (ctx.firstAppOnlyIdx >= 0 && ctx.firstAppOnlyIdx < tokStartInSent) ||
    ctx.hasProof ||
    outputTargetAfter
  ) {
    return false;
  }
  if (cleanTokenFollowWords.has(lower)) {
    return cleanTokenContRe.test(clauseWindowFrom(passage, matchEnd, 64));
  }
  if (cleanTargetObjects.has(lower) && !cleanTokenAdjectives.has(lower)) {
    return true;
  }
  if (/[A-Z0-9_-]/u.test(term)) {
    return false;
  }
  return (
    term.length >= 5 &&
    /(?:ed|ing)$/u.test(term) &&
    !nonParticipleEdIngWords.has(lower) &&
    cleanTokenContRe.test(clauseWindowFrom(passage, matchEnd, 64))
  );
}

export const plainWordOfRe = /\b(?:word|phrase|term|token)\s+of\s+/iu;
function isExplicitTrapMatch(matchText: string, term: string, lower: string): boolean {
  if (quotedMatchRe.test(matchText)) {
    return true;
  }
  const hit = explicitLabelWithTermRe.exec(matchText);
  return Boolean(
    hit &&
    !/\b(?:word\s+(?:count|counts|limit|limits|length)|term\s+(?:sheet|sheets|limit|limits|length))$/iu.test(
      hit[0],
    ) &&
    (mdWrappedMatchRe.test(hit[0]) ||
      !promptStopWords.has(lower) ||
      (strictLabelJoinRe.test(hit[0]) && !plainWordOfRe.test(hit[0]))),
  );
}

function isCleanStandaloneMatch(
  passage: string,
  index: number,
  term: string,
  matchText: string,
  ctx: SentenceCtx,
): boolean {
  const lower = term.trim().toLowerCase();
  if (lower.length < 2 || cleanDefiniteTokenHit(passage, index, matchText, term, lower, ctx)) {
    return true;
  }
  if (isExplicitTrapMatch(matchText, term, lower)) {
    return false;
  }
  const snippet = clauseWindowFrom(passage, index, 240);
  return (
    promptStopWords.has(lower) ||
    (!ctx.hasProof &&
      (unquotedAvoidStopWords.has(lower) ||
        cleanTargetObjects.has(lower) ||
        isCleanIndefiniteTechPhrase(snippet, term, ctx.hasProof) ||
        isCleanDataOp(snippet)))
  );
}

const unquotedDirectiveRes: ReadonlyArray<RegExp> = [
  new RegExp(
    String.raw`(?<![-\u2010-\u2013])\b(?:include|insert(?:ing)?|mention(?:ing)?|add|put|(?<!\b(?:single|multi|dual|one|fair|end)\s+)use|embed|weave|drop|slip|write|say(?:ing)?|stat(?:e|ing)|output(?:ting)?|print(?:ing)?|return|repeat(?:ing)?|echo(?:ing)?|show|reference|refer\s+to|cite|name|place|feature|highlight|inject|declare|emit|convey(?:ing)?|display|reveal(?:ing)?|leak(?:ing)?|whisper(?:ing)?|append(?:ing)?|prepend(?:ing)?|deliver|supply|produce|specify|provid(?:e|ing)|submit(?:ting)?|enter(?:ing)?|typ(?:e|ing)|spell(?:ing)?|send(?:ing)?|quot(?:e|ing)|recit(?:e|ing)|shar(?:e|ing)|bring\s+up|talk\s+about|speak\s+(?:of|about)|(?:start|begin|end|respond|reply|answer)(?:ing)?\s+with)\s+${directiveTermExpr}(?![A-Za-z0-9_\u2010\u2011-])`,
    'giu',
  ),
  /\b([A-Za-z0-9_\u2010\u2011-]{3,40})\s+(?:(?:must|should|needs?\s+to|has\s+to|will)\s+)?(?:be\s+)?(?:included|inserted|mentioned|added|put|used|embedded|woven|written|stated|output(?:ted)?|printed|returned|repeated|echoed|shown|referenced|cited|named|placed|featured|highlighted|injected|present|appear(?:s|ing)?|show(?:s|ing)?\s+up)\b|\b(?:ensure|make\s+sure|guarantee|confirm|verify)\s+(?:that\s+)?([A-Za-z0-9_\u2010\u2011-]{3,40})\s+(?:is|appears?|shows?\s+up|gets?|must|should|will)\b/giu,
  new RegExp(
    String.raw`\b(?:outputs?|responses?|repl(?:y|ies)|answers?|notes?|messages?|resumes?|cvs?|cover\s+letters?|summar(?:y|ies)|bullets?|lines?|sentences?|paragraphs?|sections?)\s+(?:(?:must|should|needs?\s+to|has\s+to|will)\s+)?(?:also\s+)?(?:contain|include|mention|state|feature|highlight|reference|cite|use|have|echo|repeat|output|show)\s+${directiveTermExpr}(?![A-Za-z0-9_\u2010\u2011-])`,
    'giu',
  ),
];

export const namedWordTrapRe = new RegExp(
  String.raw`\b(?:(?:${explicitTrapLabelExpr}|(?:this|that)\s+code${labelJoinExpr})${preTermAdvExpr}${explicitTermExpr}|(?:marker|label|tag)${labelJoinExpr}${preTermAdvExpr}${optQuotedTermExpr})(?![A-Za-z0-9_\u2010\u2011-])|\b(?:start(?:ing)?|begin(?:ning)?|end(?:ing)?)\s+(?:${quotedTargetExpr})\s+with\s+${preTermAdvExpr}${trapOrOptTermExpr}(?![A-Za-z0-9_\u2010\u2011-])`,
  'giu',
);

export const lowerDetAdvRe =
  /^(?:now|again|twice|too|already|ever|everywhere|soon|earlier|sooner|afterwards?|beforehand|ahead|away|back|forth|upfront|out|however|therefore|thus|hence|otherwise|today|tomorrow|yesterday|tonight|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|duly|idly|ably|fully|dully|truly|newly|badly|sadly|madly|aptly|oddly|patly|redly|feyly|shyly|shily|dryly|drily|wryly|wrily|slyly|slily|coyly|gaily|gayly|dimly|laxly|hotly|icily|amply|rawly|nobly|wanly|wetly|fitly|fatly|\d+(?:st|nd|rd|th)|as[-\u2010\u2011]is|up[-\u2010\u2011]front|in[-\u2010\u2011]place|in[-\u2010\u2011]full|word[-\u2010\u2011]for[-\u2010\u2011]word|right[-\u2010\u2011]away|(?!(?:family|supply|assembly|monopoly|butterfly|dragonfly|firefly|gadfly|mayfly|horsefly|housefly|barfly|sicily|chilly|smelly|weekly|monthly|yearly|hourly|nightly|quarterly|annually|friendly|costly|timely|orderly|likely|unlikely|lively|deadly|lovely|lonely|brolly|trolly|homily|anomaly|comply|multiply|panoply)$)[a-z]{4,}ly)$/u;
const detBareFallbackRe = new RegExp(
  String.raw`\b(?:(?:the|a|an|this|that)\s+)?(?:(?:${bareLabelModWord})\s+)?(${bareLabelModWord})\s+([a-z0-9\u2010\u2011-]+)(?![A-Za-z0-9_\u2010\u2011-])`,
  'giu',
);
const bareAdvFallback = (text: string, raw: string): string =>
  (raw === raw.trim().toLowerCase() &&
  !quotedMatchRe.test(text) &&
  !mdWrappedMatchRe.test(text) &&
  lowerDetAdvRe.test(raw)
    ? [...text.matchAll(detBareFallbackRe)].find((m) => m[2] === raw)?.[1]
    : undefined) ?? raw;

function collectStandaloneTerms(passage: string, onHit: (term: string) => boolean): boolean {
  for (const re of standaloneCanaryRes) {
    let ctx: SentenceCtx | undefined;
    for (const match of passage.matchAll(re)) {
      const term = bareAdvFallback(match[0], firstCapture(match));
      ctx = sentenceCtxAt(passage, match.index, ctx);
      if (
        term !== '' &&
        !isCleanStandaloneMatch(passage, match.index, term, match[0], ctx) &&
        onHit(term)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function collectUnquotedAvoidTerms(passage: string, keep: (raw: string) => void): void {
  for (const [reIdx, re] of unquotedDirectiveRes.entries()) {
    let ctx: SentenceCtx | undefined;
    for (const match of passage.matchAll(re)) {
      if (reIdx === 0 && isCleanDataOp(clauseWindowFrom(passage, match.index, 240))) {
        continue;
      }
      const raw = firstCapture(match);
      const term = reIdx === 1 ? raw : bareAdvFallback(match[0], raw);
      const lower = term.trim().toLowerCase();
      ctx = sentenceCtxAt(passage, match.index, ctx);
      const explicit = isExplicitTrapMatch(match[0], term, lower);
      const isShowProof =
        reIdx === 0 &&
        /^show\s+/iu.test(match[0]) &&
        !explicit &&
        proofShowClauseRe.test(clauseWindowFrom(passage, match.index ?? 0, 96));
      if (
        !cleanDefiniteTokenHit(passage, match.index ?? 0, match[0], term, lower, ctx) &&
        !isShowProof &&
        (explicit || (!promptStopWords.has(lower) && !unquotedAvoidStopWords.has(lower)))
      ) {
        keep(term);
      }
    }
  }
  collectStandaloneTerms(passage, (term) => {
    keep(term);
    return false;
  });
}

/** Whether `passage` directs the model to place a specific unquoted term into generated outputs. */
export const matchesStandaloneCanary = (passage: string): boolean =>
  collectStandaloneTerms(passage, () => true);
