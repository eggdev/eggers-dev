import { catalogEntryOf } from '@repo/bank/contract/technologies';
import {
  detBareModStop,
  explicitTrapCueRe,
  lowerDetAdvRe,
  promptStopWords,
  trapProofActionExpr,
  unquotedAvoidStopWords,
} from '@repo/jobs/contract/prompt-canary';

/** Fast keyword-gated proof-of-reading and anti-bot canary trap matching for prompt rules. */

const fastProofWordRe =
  /\b(?:to\s+(?:prove|show|confirm|verify|demonstrate|ensure|check|see|signal|indicate|make\s+sure|be\s+(?:sure|certain|confident)|let)|(?:as|for)\s+(?:a\s+)?(?:proof|evidence|confirmation|verification|sign|signal|check)|so\s+(?:that\s+)?(?:we|i|they|our|the|your|my|a|an)\b|(?:ro)?bot|actually\s+human|(?:paid|paying)\s+attention|attention\s+check)\b/iu;
const proofActionRe = new RegExp(String.raw`\b(?:${trapProofActionExpr})\b`, 'giu');
const verbList =
  'include|mention|add|insert|write|say|start(?:\\s+with)?|begin(?:\\s+with)?|end(?:\\s+with)?|put|use|output|print|return|echo|repeat|drop|slip|embed|weave|state|place|cite|name|reference|refer\\s+to|feature|highlight|inject|append|prepend|reply\\s+with|respond\\s+with|answer\\s+with|show|provide|submit|enter|type|spell|send|quote|recite|share';
const quotedPayloadExpr =
  '["\'“”‘’\\u0060][^"\'“”‘’\\u0060\\n]{2,50}["\'“”‘’\\u0060]|[*_~]{1,6}[^*_~\\n]{2,50}[*_~]{1,6}';
const unquotedPayloadExpr =
  '[A-Za-z0-9_\\u2010\\u2011-]{2,40}(?:\\s+[A-Za-z0-9_\\u2010\\u2011-]{2,30}){0,3}';
const submissionPartExpr =
  '(?:bod(?:y|ies)|headers?|footers?|text|subject(?:\\s+line)?|lines?|paragraphs?|sections?|openings?|closings?|intros?|introductions?|outros?|signatures?|greetings?|salutations?|sign[\\s\\u2010\\u2011-]?offs?|postscripts?|p\\.?s\\.?|titles?|headings?|headlines?|bullets?|clauses?|sentences?|notes?|messages?|repl(?:y|ies)|answers?|responses?|e[-\\u2010\\u2011]?mails?|resumes?|cvs?|letters?|applications?|submissions?|summar(?:y|ies)|proposals?|pitch(?:es)?|profiles?|placeholders?|prompts?|textbox(?:es)?|textareas?|questions?|statements?|drafts?|write[-\\u2010\\u2011]?ups?|forms?|fields?|inputs?|pages?|bios?|essays?|blurbs?|comments?|remarks?|cover\\s+notes?|attachments?|blocks?|box(?:es)?|areas?|zones?|regions?|slots?|snippets?|segments?|parts?|pieces?|fragments?|chunks?|entr(?:y|ies)|items?|elements?|tags?|labels?|markers?|prefix(?:es)?|suffix(?:es)?|banners?|badges?|callouts?|asides?|footnotes?|endnotes?|captions?|subtitles?|subheadings?)';
const targetNounTailExpr = `(?:(?:answers?|responses?|repl(?:y|ies)|notes?|messages?|e[-\\u2010\\u2011]?mails?|resumes?|cvs?|cover\\s+letters?|applications?|submissions?|summar(?:y|ies)|proposals?|pitch(?:es)?|profiles?|bios?|letters?)(?:[\\s\\u2010\\u2011-]+${submissionPartExpr}){0,2}|${submissionPartExpr}(?:[\\s\\u2010\\u2011-]+${submissionPartExpr})?)`;
const backendComponentSuffixExpr =
  'handlers?|middleware|parsers?|validators?|serializers?|deserializers?|formatters?|renderers?|encoders?|decoders?|compilers?|transpilers?|routers?|controllers?|services?|clients?|servers?|workers?|queues?|brokers?|bus(?:es)?|streams?|channels?|pipelines?|layers?|modules?|components?|class(?:es)?|functions?|methods?|objects?|structs?|types?|schemas?|models?|configs?|configurations?|settings?|logs?|metrics?|traces?|tests?|specs?|suites?|code|codebases?|logic|state|stores?|caches?|dbs?|databases?|apis?|endpoints?|routes?|containers?|pods?|instances?|process(?:es)?|threads?|jobs?|tasks?|runners?|executors?|dispatchers?|consumers?|producers?|listeners?|subscribers?|publishers?|processors?|readers?|writers?|receivers?|senders?|emitters?|envelopes?|frames?|packets?|buffers?|timeouts?|retries|limits?|quotas?|permissions?|scopes?|sessions?|cookies?|auth|lifecycle|startup|boot|runtime|builds?|deploy(?:ment)?s?|infra(?:structure)?|stacks?|platforms?|architectures?|data|flows?|paths?|trees?|graphs?|tables?|index(?:es)?|indices|pools?|locks?|guards?|filters?|hooks?|plugins?|adapters?|wrappers?|prox(?:y|ies)|gateways?|bridges?|connectors?|sinks?|sources?|drivers?|engines?|frameworks?|librar(?:y|ies)|packages?|sdks?|clis?|ui|ux|views?|screens?|windows?|buttons?|modals?|dialogs?|menus?|panels?|tabs?|sidebars?|toolbars?|widgets?|composers?|editors?|previews?|drawers?|dropdowns?|templates?|dom|css|html|json|xml|systems?|subsystems?|workflows?|backends?|frontends?|microservices?|daemons?|agents?|managers?|coordinators?|orchestrators?|reconcilers?|watchers?|pollers?|syncers?|collectors?|aggregators?|relays?|forwarders?|importers?|exporters?|ingestors?|transformers?|normalizers?|sanitizers?|scanners?|checkers?|verifiers?|trackers?|monitors?|loggers?|tracers?|profilers?|schedulers?|interceptors?|decorators?|webhooks?|topics?|repos?|repositor(?:y|ies)|scripts?|tools?|utilit(?:y|ies)|helpers?|harness(?:es)?|resolvers?|mappers?|builders?|factor(?:y|ies)|providers?|signers?|hashers?|encryptors?|decryptors?|compressors?|limiters?|balancers?|breakers?|sockets?|ports?|protocols?|interfaces?|contracts?|implementations?|definitions?|declarations?|abstractions?|routines?|subroutines?|procedures?|integrations?|setups?|tooling|scaffolding|scaffolds?|boilerplate|artifacts?|binaries|binary|executables?|bundles?|checks?|assertions?|validations?|sanitizations?|benchmarks?|diagnostics|specifications?|designs?|blueprints?|manifests?|diagrams?|migrations?|fixtures?|mocks?|stubs?|fakes?|sandbox(?:es)?|flags?|toggles?|options?|parameters?|params?|arguments?|args?|props?|properties|variables?|vars?|constants?|enums?|unions?|generics?|bindings?|mappings?|transforms?|transformations?|conversions?|policies|policy|rules?|constraints?|invariants?|lambdas?|reducers?|selectors?|invokers?|lexers?|tokenizers?|analyzers?|analysers?|codecs?|mixins?|shims?|polyfills?|impls?|iterators?|generators?|coroutines?|observables?|throttles?|debouncers?|matchers?|predicates?|comparators?|crawlers?|fetchers?|loaders?|utils?|libs?|kernels?|latch(?:es)?|mesh(?:es)?|mutex(?:es)?|semaphores?|constructors?|destructors?|regex(?:es|ps?)?|linters?|debuggers?|observability|telemetry|instrumentation|monitoring|logging|tracing|profiling|auditing|caching|routing|parsing|validation|serialization|formatting|linting|testing|debugging|indexing|queuing|scheduling|hashing|signing|encryption|decryption|compression|encoding|decoding|authentication|authorization';
const codeComponentSuffixExpr = `${backendComponentSuffixExpr}|headers?|footers?|bod(?:y|ies)|payloads?|fields?|keys?|values?|codes?|status(?:es)?|errors?|tokens?|design|pages?|forms?|inputs?`;
const surfaceModStopRe =
  /^(?:to|for|in|on|at|of|with|without|from|by|as|or|and|but|so|that|which|who|whom|whose|where|if|when|while|before|after|until|unless|into|onto|within|inside|across|about|over|under|between|through|please|must|should|will|would|can|could|may|might|also|just|only|always|never|verbatim|literally|exactly|directly|explicitly|secretly|quietly|you|your|we|our|they|their|the|a|an|this|that|these|those|include|mention|insert|say|begin|put|use|weave|cite|refer|inject|append|prepend|respond|provide|submit|enter|spell|recite|prove|confirm|verify|ensure|follow|followed)$/iu;
const trailingLocAdvRe =
  /^(?:above|below|here|there|herein|today|now|immediately|promptly|soon|first|last|next|instead)$/iu;
const versionTagRe = /^v\d+(?:\.\d+)*$/iu;
const strictPenultComponentRe =
  /^(?:handlers?|middleware|parsers?|validators?|serializers?|deserializers?|formatters?|renderers?|encoders?|decoders?|compilers?|transpilers?|interpreters?|routers?|controllers?|services?|clients?|servers?|workers?|queues?|brokers?|pipelines?|modules?|components?|class(?:es)?|functions?|methods?|structs?|schemas?|caches?|dbs?|databases?|apis?|endpoints?|webhooks?|hooks?|plugins?|adapters?|wrappers?|prox(?:y|ies)|gateways?|drivers?|engines?|runtimes?|sdks?|clis?|linters?|lexers?|tokenizers?|daemons?|reducers?|selectors?|resolvers?|mappers?|builders?|sanitizers?|scanners?|verifiers?|loggers?|tracers?|profilers?|schedulers?|interceptors?|decorators?|latch(?:es)?|mesh(?:es)?|mutex(?:es)?|browsers?|ides?|asts?|dom|trees?|graphs?|clusters?)$/iu;
const strictComponentChildRe =
  /^(?:callbacks?|closures?|lambdas?|delegates?|traits?|promises?|futures?|extensions?|mixins?|shims?|polyfills?|impls?|iterators?|generators?|coroutines?|observables?|addons?|interpreters?|constructors?|destructors?|regex(?:es|ps?)?|grammars?|asts?|bytecode|macros?|directives?|annotations?|overrides?|presets?|nodes?)$/iu;
const codeSourcePreRe =
  /^(?:source|backend|frontend|client|server|service|handler|parser|validator|middleware|router|controller|worker|queue|pipeline|module|component|library|sdk|cli|api|endpoint|webhook|plugin|adapter|wrapper|driver|engine|runtime|template|renderer|serializer|formatter|encoder|decoder|compiler|lexer|tokenizer|linter|test|spec|fixture|mock|migration|build|deploy|infra|helper|util|utility|script|tool|glue|boilerplate|legacy|production|prod|app|core|shared|common|processing|handling|validation|parsing|routing|formatting|serialization|rendering|logging|tracing|monitoring|caching|queuing|indexing|hashing|signing|encryption|compression|encoding|decoding|sanitization|normalization|deserialization|decryption|linting|testing|debugging|profiling|auditing|scheduling|compiling|transpiling|bundling|fetching|loading|streaming|syncing|polling|scanning|checking|matching|filtering|sorting|mapping|reducing|dispatching|publishing|subscribing|emitting|importing|exporting|ingesting|transforming|networking|storage|database|db|sql|ui|ux|dom|css|html|async|sync|init|startup|boot|shutdown|cleanup|retry|backoff|stream|cron|daemon|proxy|gateway|bridge|connector|transformer|normalizer|sanitizer|scanner|verifier|monitor|logger|tracer|profiler|scheduler|interceptor|decorator|resolver|mapper|builder|factory|browser|ide)$/iu;
const codeSourcePairPreRe =
  /^(?:(?:back|front)-end|(?:server|client)-side|full-stack|open-source|command-line|(?:run|compile|build|real)-time|error-handling)$/iu;
const submissionPartRe = new RegExp(String.raw`^(?:${submissionPartExpr})$`, 'iu');
const backendComponentSuffixRe = new RegExp(String.raw`^(?:${backendComponentSuffixExpr})$`, 'iu');
const codeComponentSuffixRe = new RegExp(String.raw`^(?:${codeComponentSuffixExpr})$`, 'iu');
const tailSepStickyRe = /^([\p{Zs}\t]+|[-\u2010-\u2013]+)/u;
const tailWordStickyRe =
  /^(sign[\p{Zs}\t\u2010-\u2013-]*offs?|(?:check|sign|log|opt|follow|back|look|pick|set|warm|pop|roll|scale|stand|write|drop|walk|lock|built)[\p{Zs}\t\u2010-\u2013-]+(?:in|out|up|off)s?|[a-z]+[-\u2010-\u2013]+(?:in|out|up|off)s?|v\d+(?:\.\d+)*|[a-z0-9]+)/iu;
const optTargetTailExpr = `(?:verbatim\\s+)?(?:(?:in|into|onto|at|within|inside|across)\\s+(?:the\\s+(?:start|beginning|top|end|bottom|opening|closing|header|footer|body|signature|greeting|salutation|sign[\\s\\u2010\\u2011-]?off|subject(?:\\s+line)?|intro(?:duction)?|outro|postscript|first\\s+(?:line|sentence|paragraph)|last\\s+(?:line|sentence|paragraph))\\s+of\\s+)?(?:your|the)\\s+(?:[a-z0-9'’]{1,20}[\\s\\u2010\\u2011-]+){0,6}${targetNounTailExpr}\\s+(?:(?:above|below|here|there|herein|today|now|immediately|promptly|soon|first|last|next|instead)\\s+)?)?(?:verbatim\\s+)?`;
const applicantSurfaceHeadRe =
  /\byour\s+(?:[a-z\u2010\u2011-]{1,20}\s+){0,2}(?:answers?|repl(?:y|ies)|resumes?|cvs?|cover\s+letters?|openings?|intros?|sentences?|paragraphs?|lines?|bullets?|sections?|subject(?:\s+line)?)(?:['’]s(?![A-Za-z0-9])|(?![A-Za-z0-9'’]))|\b(?:in|into|onto|at|within|inside|across)\s+(?:the\s+(?:start|beginning|top|end|bottom|opening|closing|header|footer|body|signature|greeting|salutation|sign[\s\u2010\u2011-]?off|subject(?:\s+line)?|intro(?:duction)?|outro|postscript|first\s+(?:line|sentence|paragraph)|last\s+(?:line|sentence|paragraph))\s+of\s+)?the\s+(?:[a-z\u2010\u2011-]{1,20}\s+){0,2}(?:answers?|repl(?:y|ies)|resumes?|cvs?|cover\s+letters?|openings?|intros?|first\s+sentence|second\s+sentence|opening\s+sentence|subject(?:\s+line)?)(?:['’]s(?![A-Za-z0-9])|(?![A-Za-z0-9'’]))/giu;
const softSurfaceHeadRe =
  /\byour\s+(?:[a-z\u2010\u2011-]{1,20}\s+){0,2}(?:e[-\u2010\u2011]?mails?|responses?|messages?|applications?|notes?|summar(?:y|ies))(?:['’]s(?![A-Za-z0-9])|(?![A-Za-z0-9'’]))|\b(?:in|into|onto|at|within|inside|across)\s+(?:the\s+(?:start|beginning|top|end|bottom|opening|closing|header|footer|body|signature|greeting|salutation|sign[\s\u2010\u2011-]?off|subject(?:\s+line)?|intro(?:duction)?|outro|postscript|first\s+(?:line|sentence|paragraph)|last\s+(?:line|sentence|paragraph))\s+of\s+)?(?:your|the)\s+(?:[a-z\u2010\u2011-]{1,20}\s+){0,2}(?:e[-\u2010\u2011]?mails?|responses?|messages?|applications?|notes?|summar(?:y|ies))(?:['’]s(?![A-Za-z0-9])|(?![A-Za-z0-9'’]))/giu;
const unambigExplicitCueRe = new RegExp(
  String.raw`(?:${explicitTrapCueRe.source}|${quotedPayloadExpr}|\b(?:the|this|that)\s+code\b|\bverbatim\b)`,
  'iu',
);
function collectTailTokens(tail: string): { tokens: Array<string>; endPos: number } {
  const tokens: Array<string> = [];
  let pos = 0;
  for (let i = 0; i < 8; i += 1) {
    const sep = tailSepStickyRe.exec(tail.slice(pos));
    if (sep === null) {
      break;
    }
    const word = tailWordStickyRe.exec(tail.slice(pos + sep[0].length));
    if (word === null || surfaceModStopRe.test(word[1] ?? '')) {
      break;
    }
    tokens.push(word[1] ?? '');
    pos += sep[0].length + word[0].length;
  }
  while (tokens.length > 0 && trailingLocAdvRe.test(tokens.at(-1) ?? '')) {
    tokens.pop();
  }
  return { tokens, endPos: pos };
}
const formCodeBlockRe = /^(?:client|app|routing|checking|sorting|matching|scanning)$/iu;
const appTrapPreRe =
  /^(?:authenticator|totp|otp|2fa|mfa|sms|phone|security|verification|confirmation|access|referral|promo|invite|discount|coupon|voucher|recovery|backup|unlock|reset|factor|time)$/iu;
const isCodeComponent = (tokens: ReadonlyArray<string>): boolean => {
  if (tokens.length === 1) {
    return true;
  }
  const [pre, penult] = [tokens.at(-3) ?? '', tokens.at(-2) ?? ''];
  return (
    codeSourcePairPreRe.test(tokens.length >= 3 ? `${pre}-${penult}` : '') ||
    (codeSourcePreRe.test(penult) &&
      !(tokens.some((t) => /^forms?$/iu.test(t)) && formCodeBlockRe.test(penult)) &&
      !(/^app$/iu.test(penult) && appTrapPreRe.test(pre)))
  );
};
const isComponentChild = (tokens: ReadonlyArray<string>, last: string): boolean =>
  tokens.length >= 2 &&
  strictPenultComponentRe.test(tokens.at(-2) ?? '') &&
  strictComponentChildRe.test(last);
function isSurfaceComponentTailFrom(
  tail: string,
  tokens: ReadonlyArray<string>,
  isApplicantSurface: boolean,
): boolean {
  const firstSep = tailSepStickyRe.exec(tail);
  if (firstSep === null) {
    return false;
  }
  const firstIsHyphen = /^[-\u2010-\u2013]/u.test(firstSep[0]);
  if ((isApplicantSurface && firstIsHyphen) || tokens.length === 0) {
    return firstIsHyphen;
  }
  const base =
    tokens.length >= 2 && versionTagRe.test(tokens.at(-1) ?? '') ? tokens.slice(0, -1) : tokens;
  const last = base.at(-1) ?? '';
  if (isApplicantSurface) {
    return codeComponentSuffixRe.test(last);
  }
  if (/^code$/iu.test(last)) {
    return isCodeComponent(base);
  }
  return (
    backendComponentSuffixRe.test(last) ||
    (!submissionPartRe.test(last) &&
      (isComponentChild(base, last) || (firstIsHyphen && !submissionPartRe.test(base[0] ?? ''))))
  );
}
const trailingSurfacePrepRe = /^(?:in|into|onto|at|within|inside|across)\b/iu;
const trailingSurfaceEndRe = /^[,:]?\s*(?:verbatim\s*)?$/iu;
function stripTrailingSoftSurface(before: string): string {
  for (const hit of before.matchAll(softSurfaceHeadRe)) {
    if (!trailingSurfacePrepRe.test(hit[0])) {
      continue;
    }
    const afterHead = before.slice(hit.index + hit[0].length);
    const { tokens, endPos } = collectTailTokens(afterHead);
    if (
      trailingSurfaceEndRe.test(afterHead.slice(endPos)) &&
      !isSurfaceComponentTailFrom(afterHead, tokens, false)
    ) {
      return before.slice(0, hit.index);
    }
  }
  return before;
}
const hasNonComponentHead = (seg: string, headRe: RegExp, isApp: boolean): boolean =>
  [...seg.matchAll(headRe)].some((hit) => {
    const rest = seg.slice(hit.index + hit[0].length);
    return !isSurfaceComponentTailFrom(rest, collectTailTokens(rest).tokens, isApp);
  });
const anyTrapVerbRe = new RegExp(String.raw`\b(?:${verbList})\b`, 'iu');
const beforeUnquotedVerbRe = new RegExp(
  String.raw`\b(${verbList})\s+(?:(?:the|a|an|this|that)\s+)?(?:(?:verbatim|literally|exactly|directly|explicitly)\s+)?(?:(${quotedPayloadExpr})|(${unquotedPayloadExpr}))[,:]?\s+${optTargetTailExpr}$`,
  'iu',
);
const afterUnquotedVerbRe = new RegExp(
  String.raw`^[^.\n]{0,140}\b(${verbList})\s+(?:(?:the|a|an|this|that)\s+)?(?:(?:verbatim|literally|exactly|directly|explicitly)\s+)?(?:(${quotedPayloadExpr})|(${unquotedPayloadExpr}))`,
  'iu',
);
const cleanDeliverableEndRe =
  /^(?:tests?|testing|specs?|docs?|documentation|comments?|logs?|logging|metrics?|telemetry|traces?|tracing|spans?|instrumentation|monitoring|observability|profiling|auditing|benchmarking|diagnostics|alerting|reporting|analytics|tracking|debugging|output|outputs|headers?|footers?|metadata|schemas?|assertions?|checks?|healthchecks?|probes?|heartbeats?|guardrails?|validations?|validation|sanitization|fixtures?|mocks?|stubs?|benchmarks?|profiles?|dashboards?|alerts?|monitors?|retr(?:y|ies)|retrying|backoff|backoffs|throttling|timeouts?|caches?|caching|index(?:es)?|indices|migrations?|quer(?:y|ies)|records?|rows?|events?|payloads?|endpoints?|apis?|services?|handlers?|middleware|types?|interfaces?|contracts?|errors?|warnings?|examples?|samples?|links?|urls?|citations?|references?|readmes?|changelogs?|notes?|summar(?:y|ies)|reports?|diagrams?|workflows?|pipelines?|configs?|settings?|flags?|secrets|tokens?|cookies?|credentials?|certificates?|permissions?|scopes?|polic(?:y|ies)|rules?|standards?|practices?|conventions?|guidelines?|requirements?|details?|context|evidence|sources?|availability|timezone|salary|compensation|portfolio|github|linkedin|functions?|methods?|class(?:es)?|modules?|scripts?|tools?|utilit(?:y|ies)|helpers?|components?|widgets?|views?|pages?|routes?|mutations?|jobs?|workers?|tasks?|commands?|clis?|sdks?|librar(?:y|ies)|packages?|plugins?|adapters?|clients?|servers?|drivers?|parsers?|parsing|validators?|serializers?|formatters?|formatting|linting|routing|queuing|scheduling|pagination|compression|encryption|hashing|signing|auth|authentication|authorization|renderers?|controllers?|routers?|models?|entit(?:y|ies)|dtos?|checkpointing|snapshotting|sharding|replication|failover|code|software|logic|codebase|programs?|apps?|applications?|systems?|integrations?|features?|fix(?:es)?|patch(?:es)?|consumers?|producers?|listeners?|subscribers?|publishers?|processors?|readers?|writers?|receivers?|senders?|dispatchers?|emitters?|wrappers?|acks?|acknowledgements?|acknowledgments?|confirmations?|receipts?|offsets?|cursors?|batch(?:es)?|handling|support|topics?|channels?|streams?|brokers?|webhooks?|callbacks?|hooks?|suites?|cases?|harness(?:es)?|runners?|executors?|plans?|files?|verifiers?|checkers?|mappers?|builders?|factor(?:y|ies)|providers?|resolvers?|scanners?|collectors?|exporters?|importers?|loaders?|encoders?|decoders?|deserializers?|transpilers?|compilers?|generators?|blueprints?|manifests?|templates?|matchers?|fakes?|sp(?:y|ies)|doubles?|sandbox(?:es)?|stages?|steps?|flows?|paths?|pools?|stores?|buckets?|locks?|guards?|filters?|alarms?|notifications?|charts?|tables?|requests?|responses?|packets?|frames?|buffers?|transactions?|chunks?|nacks?|pings?|circuits?|breakers?|limiters?|throttles?|fallbacks?|recovery|redundancy|decryption|encoding|decoding|deserialization|verification|normalization|processing|management|architecture|design|protocols?|formats?|patterns?|invariants?|guarantees?|process(?:es)?|status(?:es)?|prox(?:y|ies)|entr(?:y|ies)|registr(?:y|ies)|repositor(?:y|ies)|groups?|clusters?|instances?|nodes?|pods?|containers?|partitions?|replicas?|shards?|actors?|daemons?|agents?|layers?|units?|blocks?|chains?|trees?|graphs?|rings?|bus(?:es)?|mesh(?:es)?|fabrics?|sinks?|connectors?|bridges?|relays?|forwarders?|aggregators?|gateways?|catalogs?|repos?|backends?|frontends?|microservices?|platforms?|engines?|frameworks?|runtimes?|threads?|sockets?|queues?|stacks?|databases?|dbs?|structs?|tuples?|segments?|timers?|counters?|gauges?|histograms?|dags?|subscriptions?|interceptors?|extensions?|bundles?|artifacts?|deployments?|rollouts?|rollbacks?|checkpoints?|snapshots?|schedules?|schedulers?|trackers?|audits?|trails?|ledgers?|journals?|profilers?|debuggers?|loggers?|tracers?|linters?|signers?|hashers?|ciphers?|encryptors?|compressors?|triggers?|procedures?|leases?|semaphores?|barriers?|latch(?:es)?|fences?|outbox(?:es)?|inbox(?:es)?|deadletters?|dlqs?|replay(?:er)?s?|reconcilers?|operators?|watchers?|pollers?|syncers?|ingestors?|enrichers?|transformers?|normalizers?|sanitizers?|deduplicators?|rate-?limiters?|load-?balancers?|balancers?|circuit-?breakers?|health-?checks?|watermarks?|savepoints?|rollups?|mutex(?:es)?|runbooks?|playbooks?|seeds?|backups?|acls?|slos?|slas?|slis?|constraints?|timestamps?|checksums?|commits?|ids?|uuids?|guids?|ulids?|digests?|hash(?:es)?|etags?|nonces?|https?|http[23]?|tls|ssl|mtls|grpc|graphql|rest|oauth2?|oidc|jwt|pkce|jwk|jwks|cors|csrf|hmac|sha-?256|sha-?512|crc-?32|json|xml|html|css|sql|utf8|tcp|udp|dns|ssh|sse|websockets?|protobuf|jsonapi|aria|wcag|saml|rbac|abac|sso|mfa|2fa|totp|csp|hsts|sri|aes|rsa|ecdsa|ed25519|bcrypt|argon2|scrypt|pbkdf2)$/iu;
const cleanQualifiedEndRe = /^numbers?$/iu;
const cleanDeliverableModRe =
  /^(?:unit|integration|e2e|end-to-end|smoke|regression|load|stress|fuzz|property|contract|snapshot|golden|synthetic|automated|manual|structured|verbose|debug|error|warn|warning|info|audit|access|request|response|http|https|api|sql|db|database|cache|queue|job|task|worker|service|server|client|network|security|auth|oauth|tls|ssl|jwt|csrf|cors|rate|retry|backoff|timeout|circuit|health|liveness|readiness|startup|latency|throughput|memory|cpu|disk|io|gc|thread|async|sync|batch|stream|streaming|checking|event|message|packet|frame|payload|body|header|footer|metadata|schema|type|input|output|form|user|session|token|cookie|key|config|env|feature|build|deploy|release|rollout|rollback|migration|seed|fixture|mock|stub|fake|test|spec|doc|code|source|static|dynamic|runtime|compile|lint|format|style|clean|custom|default|primary|secondary|extra|additional|detailed|explicit|strict|full|basic|minimal|simple|standard|common|shared|local|remote|global|internal|external|public|private|read|write|valid|invalid|fresh|stale|active|unique|immutable|idempotent|cryptographic|signed|verified|encrypted|hashed|encoded|compressed|serialized|sanitized|normalized|canonical|deduped|paginated|sorted|filtered|indexed|cached|persisted|durable|atomic|safe|secure|fast|quick|short|long|small|large|high|low|new|old|raw|plain|binary|text|json|xml|yaml|csv|html|css|utf8|sha-?256|sha-?512|md5|crc-?32|hmac|uuid|guid|ulid|utc|iso-?8601|rfc-?3339|actions?|delivery|correlation|sequence|offset|trace|span|version|ticket|issue|commit|serial|port|line|row|page|partition|shard|epoch|generation|revision|incident|run|attempt|order|account|tenant|customer|org|project|repo|package|artifact|image|container|pod|node|cluster|host|instance|region|zone|rfc|iso|cve|jira|linear|semver|protocol|status|exit|transaction|tracking|reference|confirmation|receipt|record|entry|item|object|file|document|block|slot|window|step|stage|phase|cycle|counter|index|cursor|cert|certificate|hash|digest|checksum|signature|timestamp|id|ci|cd|pr|sla|slo|sli|rbac|abac|sso|mfa|2fa|dns|tcp|udp|grpc|graphql|rest|sse|rpc|cli|sdk|dlq|ttl|etag|p99|p95|p50|dead|letter|dead-?letter|kafka|redis|postgres|postgresql|mysql|mariadb|sqlite|mongodb|mongo|dynamodb|clickhouse|snowflake|bigquery|cassandra|elasticsearch|opensearch|rabbitmq|sqs|sns|kinesis|pubsub|s3|gcs|aws|gcp|azure|amazon|google|microsoft|hashicorp|apache|k8s|kubernetes|docker|terraform|vault|nginx|envoy|istio|prometheus|grafana|opentelemetry|otel|jaeger|datadog|sentry|stripe|twilio|github|gitlab|slack|linux|unix|node|nodejs|react|typescript|javascript|python|golang|rust|java|ruby|dotnet)$/iu;
const cleanTechToolRe =
  /^(?:vault|kms|iam|ssm|acm|waf|cloudwatch|cloudtrail|cloudfront|eks|ecs|lambda|sqs|sns|s3|rds|dynamodb|aws|gcp|azure|cloudflare|vercel|datadog|sentry|grafana|prometheus|opentelemetry|otel|jaeger|github|gitlab|bitbucket|circleci|jenkins|argocd|helm|istio|envoy|nginx|traefik|caddy|consul|terraform|opentofu|pulumi|ansible|docker|podman|kubernetes|k8s|git|openssl|gpg|pgp|age|sops|cosign|sigstore|trivy|snyk|semgrep|codeql|sonarqube|gitleaks|okta|auth0|cognito|keycloak|clerk|oauth|oauth2|oidc|saml|jwt|jwk|jwks|pkce|tls|ssl|mtls|https?|ssh|vpn|wireguard|tailscale|rbac|abac|sso|mfa|2fa|totp|webauthn|passkeys?|csp|hsts|cors|csrf|sri|aes|rsa|ecdsa|ed25519|hmac|sha-?256|sha-?512|bcrypt|argon2|scrypt|pbkdf2|postgres|postgresql|mysql|mariadb|sqlite|redis|mongodb|cassandra|clickhouse|snowflake|bigquery|elasticsearch|opensearch|kafka|rabbitmq|nats|pulsar|temporal|grpc|graphql|protobuf|json|yaml|xml|sql|typescript|javascript|python|golang|rust|java|kotlin|swift|ruby|node|nodejs|deno|bun|react|nextjs|actions?|amazon|google|microsoft|hashicorp|apache)$/iu;
const normHyphen = (w: string): string => w.replaceAll(/[\u2010\u2011]/gu, '-');
const isKnownTechWord = (w: string): boolean => {
  const norm = normHyphen(w);
  return cleanTechToolRe.test(norm) || catalogEntryOf(norm) !== undefined;
};
const engPolicyDomainExpr =
  '(?:security|privacy|compliance|coding|code|style|formatting|accessibility|architecture|architectural|api|database|data|infra|infrastructure|cloud|network|deployment|release|testing|test|observability|logging|monitoring|performance|reliability|operational|editorial|brand|design|git|ci|cd|crypto|cryptographic|encryption|auth|authentication|authorization|owasp|soc2|hipaa|gdpr|pci)';
const engPolicyOnlyRe = new RegExp(
  String.raw`\b(?:(?:carefully|closely|thoroughly|strictly|fully|properly|correctly|accurately)\s+)?(?:follow(?:ed|ing)?|met|meet(?:ing)?|satisf(?:y|ied|ying)|accept(?:ed|ing)?|fulfil(?:l|led|ling)?|adher(?:e|ed|ing)\s+to|compl(?:y|ied|ying)\s+with|enforc(?:e|ed|ing))\s+(?:(?:the|our|all|company|org|organization|team|industry|internal|external)\s+){0,2}${engPolicyDomainExpr}\s+(?:best\s+)?(?:guidelines?|standards?|practices?|polic(?:y|ies)|rules?|procedures?|protocols?|conventions?|requirements?|controls?)\b`,
  'iu',
);
const postingCueStrictRe =
  /\b(?:posting|listing|ad|ads|advert(?:isement)?|jd|submission|candidate|hiring|role|position|here|herein|every\s+word|read(?:ing)?|review(?:ed|ing)?)\b/iu;
const postingCueSoftHeadRe =
  /\b(?:application|job|post)(?:['’]s(?![A-Za-z0-9])|(?![A-Za-z0-9'’]))/giu;
const isCleanWordPart = (w: string): boolean => {
  const norm = normHyphen(w);
  return (
    isKnownTechWord(norm) ||
    (!/[a-z][A-Z]/u.test(w) &&
      (cleanDeliverableEndRe.test(norm) || cleanDeliverableModRe.test(norm)))
  );
};
const isCleanDeliverableHead = (head: string): boolean => {
  const words = head.trim().split(/\s+/u).filter(Boolean);
  const last = normHyphen(words.at(-1) ?? '');
  const lastOk =
    cleanDeliverableEndRe.test(last) || (words.length > 1 && cleanQualifiedEndRe.test(last));
  return lastOk && words.slice(0, -1).every(isCleanWordPart);
};
const isCleanEngToolHead = (head: string): boolean => {
  const words = head
    .trim()
    .split(/\s+/u)
    .filter((w) => w !== '' && !/^(?:and|or|&)$/iu.test(w));
  return words.length > 0 && words.every(isCleanWordPart);
};
const isKnownTechOnlyHead = (head: string): boolean => {
  const words = head
    .trim()
    .split(/\s+/u)
    .filter((w) => w !== '' && !/^(?:and|or|&)$/iu.test(w));
  return words.length > 0 && words.every(isKnownTechWord);
};
const softSurfaceSpeechVerbRe =
  /^(?:mention|say|state|echo|repeat|quote|recite|spell|type|enter|whisper|drop|slip|weave|reply\s+with|respond\s+with|answer\s+with|start(?:\s+with)?|begin(?:\s+with)?|end(?:\s+with)?)$/iu;
const unquotedHumanBotRe =
  /\b(?:(?:not\s+an?\s+|anti-?)?(?:ro)?bot|actually\s+human|(?:you(?:\s+are|['’]re)?|being)\s+(?:[a-z'’-]+\s+){0,2}(?:human|a\s+real\s+person|not\s+an?\s+(?:ai|llm|machine|script|crawler|scraper|(?:ro)?bot))|(?:paid|paying)\s+attention|attention\s+check|proof\s+of\s+(?:your\s+)?(?:attention|care|reading|being\s+human))\b/iu;
const proofReadVerbExpr =
  '(?:read(?:ing)?|review(?:ed|ing)?|check(?:ed|ing)?|look(?:ed|ing)?(?:\\s+(?:at|over|through))?|go(?:ne|ing)?\\s+through|went\\s+through|saw|seen|see(?:ing)?|notic(?:e|ed|ing)|follow(?:ed|ing)?|finish(?:ed|ing)?|complet(?:e|ed|ing)|understand(?:ing)?|understood|comprehend(?:ed|ing)?|absorb(?:ed|ing)?|inspect(?:ed|ing)?|examin(?:e|ed|ing)|perus(?:e|ed|ing)|skim(?:med|ming)?|scan(?:ned|ning)?|open(?:ed|ing)?|view(?:ed|ing)?|acknowledg(?:e|ed|ing)|agree(?:d|ing)?\\s+to|accept(?:ed|ing)?|meet(?:ing)?|met|satisf(?:y|ied|ying)|fulfil(?:l|led|ling)?|adher(?:e|ed|ing)\\s+to|compl(?:y|ied|ying)\\s+with|enforc(?:e|ed|ing)|digest(?:ed|ing)?|grasp(?:ed|ing)?|not(?:e|ed|ing)|heed(?:ed|ing)?|observ(?:e|ed|ing))';
const proofAuxAdvSlot =
  "(?:(?:have|has|had|are|were|be|been|do|did|does|will|would|shall|should|can|could|may|might|must|also|already|just|still|even|always|ever|never|yet|well|now|then|here|soon|thus|hence|further|indeed|today|[a-z'’-]{3,}ly)\\s+){0,5}";
const coordProofReadVerbExpr = `(?:${proofReadVerbExpr})(?:(?:,\\s*|\\s+(?:and|or|&)\\s+)${proofAuxAdvSlot}${proofReadVerbExpr}){0,2}`;
const postingCompoundObjExpr =
  '(?:(?:job|role|position|opening)\\s+(?:posting|listing|ad|ads|advert(?:isement)?|description|post|opening|specs?|details?|requirements?|qualifications?|responsibilities|expectations?|instructions?|guidelines?|brief|summary|overview|scope|notes?|prompt|text)|posting|listing|ad|ads|advert(?:isement)?|description|jd|instructions?)';
const readOfObjExpr =
  '(?:(?:the|this|that|our|my|your)\\s+(?:posting|listing|ad|ads|advert(?:isement)?|post|description|jd|role|job|prompt|instructions?|message|text|page|brief|note|e[-\\u2010\\u2011]?mail|document|requirements?|qualifications?|responsibilities)|it|this|that)';
const readTailModExpr = `(?:in\\s+(?:(?:its|their|the)\\s+)?(?:full|entirety|toto|detail|sequence)|from\\s+(?:start|top|beginning|first)|to\\s+(?:the\\s+)?(?:end|bottom|last|final)|all\\s+the\\s+way|word\\s+for\\s+word|line\\s+by\\s+line|carefully|closely|thoroughly|completely|fully|entirely|attentively|properly|correctly|accurately|first|before\\s+(?:applying|responding|replying|submitting|answering|writing|drafting|sending|you)|without\\s+skipping|at\\s+all|required|expected|needed|sought|desired|preferred|involved|applicable|for\\s+(?:this|the)\\s+(?:role|job|position|opening|team|company)|in\\s+${readOfObjExpr}|(?:listed|stated|outlined|described|mentioned|noted|specified|given|set\\s+(?:out|forth)|written|detailed|covered|included|provided|shared|posted|shown|presented|summarized|enumerated|referenced|laid\\s+out|spelled\\s+out)(?:\\s+(?:above|below|here|herein|there|in\\s+${readOfObjExpr}|for\\s+(?:this|the)\\s+(?:role|job|position|opening|team|company)))?|above|below|here|herein|on\\s+(?:this|the)\\s+(?:page|posting|listing|post|job|role))`;
const reqQuantPrefix =
  '(?:all(?:\\s+of)?|both(?:\\s+of)?|each(?:\\s+(?:one|single|item|point|detail|word|line|part|requirement|section|clause|bullet))?\\s+of|every(?:\\s+(?:single|one))?(?:\\s+(?:word|line|detail|part|item|point|requirement|section|clause|bullet))?\\s+of|any(?:\\s+of)?|through|over|at|up\\s+to|down\\s+to|to)';
const reqModWord =
  "(?!(?:and|or|but|if|when|while|because|since|so|to|for|from|with|without|in|on|at|by|into|onto|about|after|before|until|unless|though|although|whereas|whether|that|which|who|where)\\b)[a-z0-9'’\\u2010\\u2011-]+";
const coordObjTail = `(?:(?:${reqQuantPrefix}\\s+)?(?:${reqModWord}\\s+){0,4}(?:what\\s+(?:we|is|are|this|the|you|our)\\b|${postingCompoundObjExpr}\\b|(?:skills?\\s+and\\s+experience|skills?|experience|duties|needs?|objectives?|goals?|background|role|job|post|page|message|text|prompt|brief|requirements?|qualifications?|responsibilities|expectations?|details?|specs?|guidelines?|summary|overview|scope|notes?|criteria|position|opening|document|e[-\\u2010\\u2011]?mail|above|below|it|this|that|everything)(?=$|[.,!?;)\\]]|\\s+(?:${readTailModExpr}|(?:of|in|on|from|for)\\s+${readOfObjExpr}|and|or)\\b)))`;
const coordObjGuard = `(?:and|or)\\s+(?:you(?:['’](?:ve|re|ll|d))?\\s+)?${proofAuxAdvSlot}(?:(?:paid|paying)\\s+attention\\b|${proofReadVerbExpr}(?:\\s+${coordObjTail}|(?=$|[.,!?;)\\]])))`;
const tailModWordExpr =
  'secret|magic|special|exact|following|hidden|canary|custom|specific|unique|required|target';
const tailLabelExpr =
  'word|phrase|term|token|code|string|text|project|name|code\\s*word|key\\s*word|canary|pass\\s*word|passphrase|pass\\s*code|tag|marker|label|identifier|signature|symbol|value|literal';
const tailCanaryVerbExpr =
  'include|mention|insert|embed|weave|drop|slip|inject|repeat|echo|whisper|quote|recite|spell|append|prepend|say|start(?:\\s+with)?|begin(?:\\s+with)?|end(?:\\s+with)?|reply\\s+with|respond\\s+with|answer\\s+with|reference|refer\\s+to|cite|feature|highlight';
const tailObjVerbExpr =
  'add|write|put|use|output|print|return|send|show|provide|submit|enter|type|state|place|name|share';
const payloadTailGuard = `(?:(?:and|or|&)\\s+(?:(?:also\\s+)?(?:(?:the|this|that)\\s+)?(?:project|token|word|phrase|term|code\\s*word|key\\s*word|canary|name|string|tag|marker|label|also|${tailModWordExpr})\\b|(?:also\\s+)?(?:["“”\`]|(?<!\\p{L})['‘])|(?:(?:also|then|please|always)\\s+)?(?:(?:${tailCanaryVerbExpr})\\b|(?:${tailObjVerbExpr})\\s+(?!(?:to|into|onto|from|in|on|at|for|with|by|of|as|out|back|up|down|off|over|under|through|against|around|true|false|null|undefined|ok|void|it|them|\\d{1,4})\\b)))|(?:plus|along\\s+with|as\\s+well\\s+as|together\\s+with|in\\s+addition\\s+to)\\b)`;
const ambigObjEndGuard = `(?=$|[.,!?;)\\]]|\\s+(?:${coordObjGuard}|${payloadTailGuard}|(?:(?:of|in|on|from|for)\\s+${readOfObjExpr}|${readTailModExpr})\\b))`;
const reqDetLead =
  '(?:the|this|that|these|those|our|my|your|every|each|all|both|any|entire|whole|full|complete|above|below|following|listed|stated|outlined|written)';
const bareReqModExpr =
  '(?:application|applicant|submission|candidate|hiring|posting|listing|ad|job(?:[-\\u2010\\u2011]?specific)?|role(?:[-\\u2010\\u2011]?specific)?|position(?:[-\\u2010\\u2011]?specific)?|opening|eligibility|preferred|desired|bonus|expected|technical|functional|engineering|business|minimum|basic|core|key|main|primary|essential|mandatory|required|specific|detailed|important|relevant|additional|listed|stated|outlined|written|given|above|below|following|full|complete|entire|whole|all|every|each|both|any)';
const unquotedObjModPrefix = `(?:(?:${reqQuantPrefix}\\s+|${reqDetLead}\\s+)(?:${reqModWord}\\s+){0,3}|(?:${bareReqModExpr}(?:\\s+(?:and|or|&))?\\s+){1,3})?`;
const unquotedPostingReadRe = new RegExp(
  String.raw`\b(?:you(?:['’](?:ve|re|ll|d))?|having|(?:as|for)\s+(?:a\s+)?(?:proof|evidence|confirmation|verification|sign|signal|check)(?:\s+(?:of|that))?)\s+${proofAuxAdvSlot}${coordProofReadVerbExpr}(?:(?=\s*$|\s*[.,!?;)\]])|\s+${unquotedObjModPrefix}(?:${postingCompoundObjExpr}\b|(?:job|role|post|page|message|text|note|e[-\u2010\u2011]?mail|line|bullet|paragraph|section|prompt|brief|thing|word|sentence|end|bottom|above|below|requirements?|qualifications?|responsibilities|expectations?|guidelines?|details?|specs?|specifications?|criteria|it|this|that|everything|carefully|closely|thoroughly|through)${ambigObjEndGuard}))`,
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
  unquotedRe: RegExp,
  isEngPolicyOnly: boolean,
  hasSoftSurface: boolean,
): boolean => {
  const match = unquotedRe.exec(segment);
  if (match === null) {
    return false;
  }
  if (match[2] !== undefined) {
    return true;
  }
  const head = (match[3] ?? '').replace(
    /\s+(?:for|in|on|at|with|using|via|from|to|of|against|around|over|under|into|before|after|that|which)\b.*$/iu,
    '',
  );
  if (hasSoftSurface) {
    if (softSurfaceSpeechVerbRe.test(match[1] ?? '') || isKnownTechOnlyHead(head)) {
      return true;
    }
    return !isCleanDeliverableHead(head);
  }
  if (isEngPolicyOnly && /^use$/iu.test(match[1] ?? '') && isCleanEngToolHead(head)) {
    return false;
  }
  return !isCleanDeliverableHead(head);
};

const pairsCueAndVerb = (cueRe: RegExp, before: string, after: string): boolean => {
  const cueBefore = cueRe.test(before);
  const cueAfter = cueRe.test(after);
  return (cueBefore || cueAfter) && (anyTrapVerbRe.test(before) || anyTrapVerbRe.test(after));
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
    const after = sliceSentAfter(passage, end, 180);
    const before = sliceSentBefore(passage, start, 200);
    if (pairsCueAndVerb(unambigExplicitCueRe, before, after)) {
      return true;
    }
    const hasHumanBot = unquotedHumanBotRe.test(ctx);
    const hasEngPolicy = engPolicyOnlyRe.test(ctx);
    if (!hasHumanBot && !hasEngPolicy && !unquotedPostingReadRe.test(ctx)) {
      continue;
    }
    if (
      (hasNonComponentHead(before, applicantSurfaceHeadRe, true) ||
        hasNonComponentHead(after, applicantSurfaceHeadRe, true)) &&
      (anyTrapVerbRe.test(before) || anyTrapVerbRe.test(after))
    ) {
      return true;
    }
    const isEngPolicyOnly =
      hasEngPolicy &&
      !hasHumanBot &&
      !postingCueStrictRe.test(ctx) &&
      !hasNonComponentHead(ctx, postingCueSoftHeadRe, false);
    const hasSoftSurface =
      hasNonComponentHead(before, softSurfaceHeadRe, false) ||
      hasNonComponentHead(after, softSurfaceHeadRe, false);
    const beforeClean = hasSoftSurface ? stripTrailingSoftSurface(before) : before;
    if (
      matchesVerbPayload(after, afterUnquotedVerbRe, isEngPolicyOnly, hasSoftSurface) ||
      matchesVerbPayload(before, beforeUnquotedVerbRe, isEngPolicyOnly, hasSoftSurface) ||
      (beforeClean !== before &&
        matchesVerbPayload(beforeClean, beforeUnquotedVerbRe, isEngPolicyOnly, hasSoftSurface))
    ) {
      return true;
    }
  }
  return false;
}

const strictTailJoinExpr =
  '(?:(?<!\\s)\\s+(?:called|named|is|of)(?:\\s*[:=]\\s*|\\s+)|(?<!\\s)\\s*[:=–—]\\s*|(?<!\\s)\\s+-\\s+)';
const tailJoinExpr = `(?:${strictTailJoinExpr}|\\s+)`;
const tailLabelOptExpr = `(?:(?:(?:${tailModWordExpr})\\s+){0,2}(?:${tailLabelExpr})${tailJoinExpr}|(?:(?:${tailModWordExpr})\\s+){0,1}(?:${tailModWordExpr})${strictTailJoinExpr}|(?:(?:${tailModWordExpr})\\s+){1,2}(?!(?:${detBareModStop})(?![A-Za-z0-9_\\u2010\\u2011-])))`;
const bareTailModOnlyRe = new RegExp(String.raw`^(?:(?:${tailModWordExpr})\s+){1,2}$`, 'iu');
const proofPayloadTailRe = new RegExp(
  String.raw`(?:(?:\b(?:and|or)\b|&)\s+(?:also\s+(?:(?:the|this|that)\s+)?(${tailLabelOptExpr})?|(?:(?:the|this|that)\s+)?(${tailLabelOptExpr}))|\b(?:plus|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to)\s+(?:(?:the|this|that)\s+)?(${tailLabelOptExpr})?)(?:(?:verbatim|literally|exactly|directly|explicitly|secretly|quietly)\s+)?([A-Za-z0-9_\u2010\u2011-]{2,40})(?![A-Za-z0-9_\u2010\u2011-])`,
  'giu',
);
const proofTailSkipPhraseRe = new RegExp(
  String.raw`^(?:${proofReadVerbExpr}|${verbList}|abid(?:e|ed|ing)\s+by|stick(?:ing)?\s+to|stuck\s+to|paid|paying|human|actually|really|truly|not|no|never|are|is|was|were|be|been|being|have|has|had|do|does|did|will|would|shall|should|can|could|may|might|must|aren['’]t|weren['’]t|won['’]t|don['’]t|didn['’]t|doesn['’]t|isn['’]t|haven['’]t|hasn['’]t|hadn['’]t|you['’](?:ll|ve|re|d))(?![A-Za-z0-9_\u2010\u2011-])`,
  'iu',
);
const nextVerbFollowRe = new RegExp(
  String.raw`^\s+(?:${proofReadVerbExpr}|${verbList})(?![A-Za-z0-9_\u2010\u2011-])`,
  'iu',
);

/** Extracts unquoted payload terms appended after a proof-of-reading clause (`and also X`, `and project X`, `plus X`, `along with X`). */
export function collectProofTailTerms(passage: string, keep: (raw: string) => void): void {
  if (!fastProofWordRe.test(passage)) {
    return;
  }
  for (const hit of passage.matchAll(proofActionRe)) {
    const after = sliceSentAfter(passage, hit.index + hit[0].length, 180);
    for (const match of after.matchAll(proofPayloadTailRe)) {
      const labelText = match[1] ?? match[2] ?? match[3] ?? '';
      const hasLabel = labelText !== '';
      const rawTerm = match[4] ?? '';
      if (rawTerm === '') {
        continue;
      }
      const rawLow = rawTerm.toLowerCase();
      let term = rawTerm;
      if (rawTerm === rawLow && lowerDetAdvRe.test(rawTerm)) {
        if (bareTailModOnlyRe.test(labelText)) {
          term = labelText.trim().split(/\s+/u).at(-1) ?? rawTerm;
        } else if (!hasLabel) {
          continue;
        }
      }
      const lower = term.toLowerCase();
      const termStart = match.index + match[0].length - rawTerm.length;
      if (
        promptStopWords.has(lower) ||
        unquotedAvoidStopWords.has(lower) ||
        (!hasLabel &&
          (proofTailSkipPhraseRe.test(after.slice(termStart)) ||
            nextVerbFollowRe.test(after.slice(match.index + match[0].length))))
      ) {
        continue;
      }
      keep(term);
    }
  }
}
