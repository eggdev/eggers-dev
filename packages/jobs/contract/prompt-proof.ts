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
  String.raw`^[^.\n]{0,140}\b(?:${verbList})\b[^.\n]{0,60}(?:${explicitTrapCueRe.source}|${quotedPayloadExpr}|\b(?:your|the)\s+(?:[a-z-]{1,20}\s+){0,2}(?:answers?|responses?|repl(?:y|ies)|notes?|messages?|resumes?|cvs?|cover\s+letters?|applications?|summar(?:y|ies)|openings?|intros?)\b)`,
  'iu',
);
const afterUnquotedVerbRe = new RegExp(
  String.raw`^[^.\n]{0,140}\b(?:${verbList})\s+(?:(?:the|a|an)\s+)?(?:(${quotedPayloadExpr})|(${unquotedPayloadExpr}))`,
  'iu',
);
const cleanDeliverableEndRe =
  /\b(?:tests?|testing|specs?|docs?|documentation|comments?|logs?|logging|metrics?|telemetry|traces?|tracing|spans?|instrumentation|monitoring|observability|profiling|auditing|benchmarking|diagnostics|alerting|reporting|analytics|tracking|debugging|output|outputs|headers?|footers?|metadata|schemas?|assertions?|checks?|healthchecks?|probes?|heartbeats?|guardrails?|validations?|validation|sanitization|fixtures?|mocks?|stubs?|benchmarks?|profiles?|dashboards?|alerts?|monitors?|retr(?:y|ies)|retrying|backoff|backoffs|throttling|timeouts?|caches?|caching|index(?:es)?|indices|migrations?|quer(?:y|ies)|records?|rows?|events?|payloads?|endpoints?|apis?|services?|handlers?|middleware|types?|interfaces?|contracts?|errors?|warnings?|examples?|samples?|links?|urls?|citations?|references?|readmes?|changelogs?|notes?|summar(?:y|ies)|reports?|diagrams?|workflows?|pipelines?|configs?|settings?|flags?|secrets?|tokens?|cookies?|credentials?|certificates?|permissions?|scopes?|polic(?:y|ies)|rules?|standards?|practices?|conventions?|guidelines?|requirements?|details?|context|evidence|sources?|availability|timezone|salary|compensation|portfolio|github|linkedin|functions?|methods?|class(?:es)?|modules?|scripts?|tools?|utilit(?:y|ies)|helpers?|components?|widgets?|views?|pages?|routes?|mutations?|jobs?|workers?|tasks?|commands?|clis?|sdks?|librar(?:y|ies)|packages?|plugins?|adapters?|clients?|servers?|drivers?|parsers?|parsing|validators?|serializers?|formatters?|formatting|linting|routing|queuing|scheduling|pagination|compression|encryption|hashing|signing|auth|authentication|authorization|renderers?|controllers?|routers?|models?|entit(?:y|ies)|dtos?|checkpointing|snapshotting|sharding|replication|failover|code|software|logic|codebase|programs?|apps?|applications?|systems?|integrations?|features?|fix(?:es)?|patch(?:es)?|consumers?|producers?|listeners?|subscribers?|publishers?|processors?|readers?|writers?|receivers?|senders?|dispatchers?|emitters?|wrappers?|acks?|acknowledgements?|acknowledgments?|confirmations?|receipts?|offsets?|cursors?|batch(?:es)?|handling|support|topics?|channels?|streams?|brokers?|webhooks?|callbacks?|hooks?|suites?|cases?|harness(?:es)?|runners?|executors?|plans?|files?|verifiers?|checkers?|mappers?|builders?|factor(?:y|ies)|providers?|resolvers?|scanners?|collectors?|exporters?|importers?|loaders?|encoders?|decoders?|deserializers?|transpilers?|compilers?|generators?|blueprints?|manifests?|templates?|matchers?|fakes?|sp(?:y|ies)|doubles?|sandbox(?:es)?|stages?|steps?|flows?|paths?|pools?|stores?|buckets?|locks?|guards?|filters?|alarms?|notifications?|charts?|tables?|requests?|responses?|packets?|frames?|buffers?|transactions?|chunks?|nacks?|pings?|circuits?|breakers?|limiters?|throttles?|fallbacks?|recovery|redundancy|decryption|encoding|decoding|deserialization|verification|normalization|processing|management|architecture|design|protocols?|formats?|patterns?|invariants?|guarantees?|process(?:es)?|status(?:es)?|prox(?:y|ies)|entr(?:y|ies)|registr(?:y|ies)|repositor(?:y|ies)|groups?|clusters?|instances?|nodes?|pods?|containers?|partitions?|replicas?|shards?|actors?|daemons?|agents?|layers?|units?|blocks?|chains?|trees?|graphs?|rings?|bus(?:es)?|meshes?|fabrics?|sinks?|connectors?|bridges?|relays?|forwarders?|aggregators?|gateways?|catalogs?|repos?|backends?|frontends?|microservices?|platforms?|engines?|frameworks?|runtimes?|threads?|sockets?|queues?|stacks?|databases?|dbs?|structs?|tuples?|segments?|timers?|counters?|gauges?|histograms?|dags?|subscriptions?|interceptors?|extensions?|bundles?|artifacts?|deployments?|rollouts?|rollbacks?|checkpoints?|snapshots?|schedules?|schedulers?|trackers?|audits?|trails?|ledgers?|journals?|profilers?|debuggers?|loggers?|tracers?|linters?|signers?|hashers?|ciphers?|encryptors?|compressors?|triggers?|procedures?|leases?|semaphores?|barriers?|latches?|fences?|outbox(?:es)?|inbox(?:es)?|deadletters?|dlqs?|replay(?:er)?s?|reconcilers?|operators?|watchers?|pollers?|syncers?|ingestors?|enrichers?|transformers?|normalizers?|sanitizers?|deduplicators?|rate-?limiters?|load-?balancers?|balancers?|circuit-?breakers?|health-?checks?|watermarks?|savepoints?|rollups?|mutex(?:es)?|runbooks?|playbooks?|seeds?|backups?|acls?|slos?|slas?|slis?|constraints?|https?|http[23]?|tls|ssl|mtls|grpc|graphql|rest|oauth|oidc|jwt|pkce|jwk|jwks|cors|csrf|hmac|sha256|json|xml|html|css|sql|utf8|tcp|udp|dns|ssh|sse|websockets?|protobuf|jsonapi|aria|wcag|saml|rbac|abac|sso|mfa|2fa|totp|csp|hsts|sri|aes|rsa|ecdsa|ed25519|bcrypt|argon2|scrypt|pbkdf2)$/iu;
const unquotedHumanBotRe =
  /\b(?:(?:not\s+an?\s+|anti-?)?(?:ro)?bot|actually\s+human|(?:you(?:\s+are|['’]re)?|being)\s+(?:[a-z'’-]+\s+){0,2}(?:human|a\s+real\s+person|not\s+an?\s+(?:ai|llm|machine|script|crawler|scraper|(?:ro)?bot))|(?:paid|paying)\s+attention|attention\s+check|proof\s+of\s+(?:your\s+)?(?:attention|care|reading|being\s+human))\b/iu;
const proofReadVerbExpr =
  '(?:read(?:ing)?|review(?:ed|ing)?|check(?:ed|ing)?|look(?:ed|ing)?(?:\\s+(?:at|over|through))?|saw|seen|see(?:ing)?|notic(?:e|ed|ing)|follow(?:ed|ing)?|finish(?:ed|ing)?|complet(?:e|ed|ing)|understand(?:ing)?|understood|comprehend(?:ed|ing)?|absorb(?:ed|ing)?|inspect(?:ed|ing)?|examin(?:e|ed|ing)|perus(?:e|ed|ing)|skim(?:med|ming)?|scan(?:ned|ning)?|open(?:ed|ing)?|view(?:ed|ing)?|acknowledg(?:e|ed|ing)|digest(?:ed|ing)?|grasp(?:ed|ing)?|not(?:e|ed|ing)|heed(?:ed|ing)?|observ(?:e|ed|ing))';
const coordProofReadVerbExpr = `(?:${proofReadVerbExpr})(?:(?:,\\s*|\\s+(?:and|or|&)\\s+)(?:(?:actually|really|carefully|closely|thoroughly|truly|fully|completely)\\s+)?${proofReadVerbExpr}){0,2}`;
const postingCompoundObjExpr =
  '(?:(?:job|role|position|opening)\\s+(?:posting|listing|ad|ads|advert(?:isement)?|description|post|opening|specs?|details?|requirements?|qualifications?|responsibilities|expectations?|instructions?|guidelines?|brief|summary|overview|scope|notes?|prompt|text)|posting|listing|ad|ads|advert(?:isement)?|description|jd|instructions?)';
const readOfObjExpr =
  '(?:(?:the|this|that|our|my|your)\\s+(?:posting|listing|ad|ads|advert(?:isement)?|post|description|jd|role|job|prompt|instructions?|message|text|page|brief|note|email|document|requirements?|qualifications?|responsibilities)|it|this|that)';
const readTailModExpr = `(?:in\\s+(?:(?:its|their|the)\\s+)?(?:full|entirety|toto|detail|sequence)|from\\s+(?:start|top|beginning|first)|to\\s+(?:the\\s+)?(?:end|bottom|last|final)|all\\s+the\\s+way|word\\s+for\\s+word|line\\s+by\\s+line|carefully|closely|thoroughly|completely|fully|entirely|attentively|properly|correctly|accurately|first|before\\s+(?:applying|responding|replying|submitting|answering|writing|drafting|sending|you)|without\\s+skipping|at\\s+all|for\\s+(?:this|the)\\s+(?:role|job|position|opening|team|company)|(?:listed|stated|outlined|described|mentioned|noted|specified|given|set\\s+(?:out|forth)|written|detailed|covered|included|provided|shared|posted|shown|presented|summarized|enumerated|referenced|laid\\s+out|spelled\\s+out)(?:\\s+(?:above|below|here|herein|there|in\\s+${readOfObjExpr}|for\\s+(?:this|the)\\s+(?:role|job|position|opening|team|company)))?|above|below|here|herein|on\\s+(?:this|the)\\s+(?:page|posting|listing|post|job|role))`;
const reqQuantPrefix =
  '(?:all(?:\\s+of)?|both(?:\\s+of)?|each(?:\\s+(?:one|single|item|point|detail|word|line|part|requirement|section|clause|bullet))?\\s+of|every(?:\\s+(?:single|one))?(?:\\s+(?:word|line|detail|part|item|point|requirement|section|clause|bullet))?\\s+of|any(?:\\s+of)?|through|over|at|up\\s+to|down\\s+to|to)';
const reqModWord =
  "(?!(?:and|or|but|if|when|while|because|since|so|to|for|from|with|without|in|on|at|by|into|onto|about|after|before|until|unless|though|although|whereas|whether|that|which|who|where)\\b)[a-z0-9'’-]+";
const coordObjTail = `(?:(?:${reqQuantPrefix}\\s+)?(?:${reqModWord}\\s+){0,4}(?:what\\s+we\\b|${postingCompoundObjExpr}\\b|(?:role|job|post|page|message|text|prompt|brief|requirements?|qualifications?|responsibilities|expectations?|details?|specs?|guidelines?|summary|overview|scope|notes?|criteria|position|opening|document|email|above|below|it|this|that|everything)(?=$|[.,!?;)\\]]|\\s+(?:${readTailModExpr}|of\\s+${readOfObjExpr}|and|or)\\b)))`;
const coordObjGuard = `(?:and|or)\\s+(?:(?:you(?:\\s+(?:have|can|will|actually|really)|['’](?:ve|re|ll|d))?|have|can|will|actually|really|carefully|closely|thoroughly|truly|fully|completely)\\s+){0,3}(?:(?:paid|paying)\\s+attention\\b|${proofReadVerbExpr}(?:\\s+${coordObjTail}|(?=$|[.,!?;)\\]])))`;
const ambigObjEndGuard = `(?=$|[.,!?;)\\]]|\\s+(?:${coordObjGuard}|of\\s+${readOfObjExpr}|${readTailModExpr})\\b)`;
const reqDetLead =
  '(?:the|this|that|these|those|our|my|your|every|each|all|both|any|entire|whole|full|complete|above|below|following|listed|stated|outlined|written)';
const unquotedObjModPrefix = `(?:(?:${reqQuantPrefix}\\s+|${reqDetLead}\\s+)(?:${reqModWord}\\s+){0,3})?`;
const unquotedPostingReadRe = new RegExp(
  String.raw`\b(?:you(?:['’](?:ve|re|ll|d))?|having|(?:as|for)\s+(?:a\s+)?(?:proof|evidence|confirmation|verification|sign|signal|check)(?:\s+(?:of|that))?)\s+(?:(?:have|did|do|are|actually|really|carefully|closely|thoroughly|truly|fully|completely|already|just|still|even)\s+){0,3}${coordProofReadVerbExpr}(?:(?=\s*$|\s*[.,!?;)\]])|\s+${unquotedObjModPrefix}(?:${postingCompoundObjExpr}\b|(?:job|role|post|page|message|text|note|email|line|bullet|paragraph|section|prompt|brief|thing|word|sentence|end|bottom|above|below|requirements?|qualifications?|responsibilities|expectations?|guidelines?|details?|specs?|it|this|that|everything|carefully|closely|thoroughly|through)${ambigObjEndGuard}))`,
  'iu',
);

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
  const head = (match?.[2] ?? '').replace(
    /\s+(?:for|in|on|at|with|using|via|from|to|of|against|around|over|under|into|before|after|that|which)\b.*$/iu,
    '',
  );
  return match !== null && (match[1] !== undefined || !cleanDeliverableEndRe.test(head));
};

/** Whether `passage` pairs a canary-injection verb with a proof-of-reading or anti-bot trap. */
export function matchesProofTrap(passage: string): boolean {
  if (!fastProofWordRe.test(passage)) {
    return false;
  }
  for (const hit of passage.matchAll(proofActionRe)) {
    const start = hit.index;
    const end = start + hit[0].length;
    const ctx = sliceSentAfter(passage, start, end - start + 160);
    const isStrongCue = unquotedHumanBotRe.test(ctx) || unquotedPostingReadRe.test(ctx);
    const after = sliceSentAfter(passage, end, 180);
    const before = sliceSentBefore(passage, start, 200);
    if (
      matchesVerbPayload(after, afterExplicitVerbRe, afterUnquotedVerbRe, isStrongCue) ||
      matchesVerbPayload(before, beforeExplicitVerbRe, beforeUnquotedVerbRe, isStrongCue)
    ) {
      return true;
    }
  }
  return false;
}
