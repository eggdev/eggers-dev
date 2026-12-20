/** Surface-tail regexes and component classifiers for proof-of-reading trap matching. */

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
  /^(sign[\p{Zs}\t\u2010-\u2013-]*offs?|(?:check|sign|log|opt|follow|back|look|pick|set|warm|pop|roll|scale|stand|write|drop|walk|lock|built)[\p{Zs}\t\u2010-\u2013-]+(?:in|out|up|off)s?|(?:one|single|two|multi)[\p{Zs}\t\u2010-\u2013-]+(?:time|use|factor|step)|[a-z]+[-\u2010-\u2013]+(?:in|out|up|off)s?|v\d+(?:\.\d+)*|[a-z0-9]+)/iu;
export const optTargetTailExpr = `(?:verbatim\\s+)?(?:(?:in|into|onto|at|within|inside|across)\\s+(?:the\\s+(?:start|beginning|top|end|bottom|opening|closing|header|footer|body|signature|greeting|salutation|sign[\\s\\u2010\\u2011-]?off|subject(?:\\s+line)?|intro(?:duction)?|outro|postscript|first\\s+(?:line|sentence|paragraph)|last\\s+(?:line|sentence|paragraph))\\s+of\\s+)?(?:your|the)\\s+(?:[a-z0-9'’]{1,20}[\\s\\u2010\\u2011-]+){0,6}${targetNounTailExpr}\\s+(?:(?:above|below|here|there|herein|today|now|immediately|promptly|soon|first|last|next|instead)\\s+)?)?(?:verbatim\\s+)?`;

export function collectTailTokens(tail: string): { tokens: Array<string>; endPos: number } {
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

const formClientAppRe = /^(?:client|app)$/iu;
const gerundCodeRe = /^(?:checking|sorting|matching|scanning|routing)$/iu;
const appTrapPreRe =
  /^(?:auth|authenticat(?:ion|or|ing)|totp|otp|2fa|mfa|sms|phone|security|verification|confirmation|access|referral|promo|invite|invitation|discount|coupon|voucher|recovery|backup|unlock|reset|factor|time|one[\p{Zs}\t\u2010-\u2013-]*time|single[\p{Zs}\t\u2010-\u2013-]*use|two[\p{Zs}\t\u2010-\u2013-]*factor|multi[\p{Zs}\t\u2010-\u2013-]*factor|two[\p{Zs}\t\u2010-\u2013-]*step|login|signin|sign[\p{Zs}\t\u2010-\u2013-]*in|log[\p{Zs}\t\u2010-\u2013-]*in|sign[\p{Zs}\t\u2010-\u2013-]*up|log[\p{Zs}\t\u2010-\u2013-]*out|sign[\p{Zs}\t\u2010-\u2013-]*out|opt[\p{Zs}\t\u2010-\u2013-]*in|passkey|passcode|passphrase|password|codeword|token|pin|identity|account|bank(?:ing)?|secret|canary|challenge|captcha|session|checkin|check[\p{Zs}\t\u2010-\u2013-]*in|onboarding|activation|enroll(?:ment)?|registration|claim|redeem|redemption|gift|reward|bonus|entry|ticket|pass|badge|key)$/iu;
const gerundTrapPreRe =
  /^(?:auth|authenticat(?:ion|or|ing)|totp|otp|2fa|mfa|sms|phone|verification|confirmation|access|referral|promo|invite|invitation|discount|coupon|voucher|recovery|backup|unlock|reset|factor|one[\p{Zs}\t\u2010-\u2013-]*time|single[\p{Zs}\t\u2010-\u2013-]*use|two[\p{Zs}\t\u2010-\u2013-]*factor|multi[\p{Zs}\t\u2010-\u2013-]*factor|two[\p{Zs}\t\u2010-\u2013-]*step|login|signin|sign[\p{Zs}\t\u2010-\u2013-]*in|log[\p{Zs}\t\u2010-\u2013-]*in|sign[\p{Zs}\t\u2010-\u2013-]*up|opt[\p{Zs}\t\u2010-\u2013-]*in|passkey|passcode|passphrase|password|codeword|token|pin|identity|account|bank(?:ing)?|secret|canary|challenge|captcha|session|checkin|check[\p{Zs}\t\u2010-\u2013-]*in|onboarding|activation|enroll(?:ment)?|registration|claim|redeem|redemption|gift|reward|bonus|entry|ticket|pass|badge|key)$/iu;
const secretScanCtxRe =
  /^(?:source|code|codebase|repo|repository|git|commit|pr|ci|cd|pipeline|build|diff|branch|file|package|container|image|artifact|config|env|static|automated|pre[-\u2010-\u2013]?commit)$/iu;
const codeGerundOperandRe =
  /^(?:types?|syntax|schema|bounds|null|nil|static|runtime|lint|style|spell|grammar|health|status|readiness|liveness|integrity|checksum|hash|signature|permission|role|scope|policy|constraint|invariant|array|list|slice|map|set|tree|graph|heap|queue|stack|table|row|column|record|node|edge|value|pair|tuple|index|bucket|chunk|batch|stream|packet|frame|buffer|event|message|log|metric|span|trace|file|dir|directory|path|route|url|uri|host|domain|port|ip|dns|http|https|api|endpoint|request|response|header|body|payload|json|xml|yaml|html|css|dom|ast|regex|regexp|pattern|glob|wildcard|prefix|suffix|substring|string|text|word|char|character|byte|bit|utf8|unicode|ascii|binary|image|audio|video|media|attachment|document|pdf|csv|sql|query|cache|db|database|memory|disk|network|socket|tls|ssl|cert|certificate|virus|malware|threat|vulnerability|vuln|spam|phishing|dependency|dep|package|container|docker|barcode|qr|ocr|fingerprint|arg|param|config|env|flag|feature|version|semver|diff|patch|merge|quick|radix|topological|topo|lexicographical|lex|numeric|numerical|alpha|alphabetical|errors?|exceptions?|faults?|failures?|bugs?|leaks?|races?|deadlocks?|overflows?|underflows?|collisions?|conflicts?|cycles?|loops?|duplicates?|dups?|anomal(?:y|ies)|outliers?|drift|regressions?|compliance|compat(?:ibility)?|availability|reachability|connectivity|consistency|correctness|completeness|freshness|staleness|validity|formats?|encoding|mime|content|outputs?|data|state|props|cors|csrf|xss|sqli|injection|rates?|quotas?|limits?|thresholds?|budgets?|capacity|loads?|traffic|cidr|subnet|geo|region|zone|shard|partition|tenant|tier|priority|weight|costs?|prices?|dates?|times?|timestamps?|ranges?|intervals?|windows?|lengths?|sizes?|counts?|depth|width|height|level|grade|rank|score|fuzzy|exact|partial|semantic|vector|embedding|keyword|intent|entity|language|locale|case|templates?|rules?|filters?|expr(?:ession)?|ir|bytecode|source|modules?|licenses?|sbom|cves?|fraud|abuse|pii|mem|cpu|gpu|gc|io|blobs?|objects?|blocks?|cols?|cells?|items?|elements?|vertices|alerts?|jobs?|tasks?|queues?|topics?|emails?|mails?|toml|graphql|grpc|rpc|rest|ws|websocket|crc|hmac|digest|mac|etag|delta|snapshots?|dynamic|compile|build|unit|integration|e2e|smoke|sanity|startup|preflight|precheck|postcheck|acl|rbac|abac|assertions?|contracts?|specs?|none|empty|zero|insertion|selection|bubble|tim|counting|results?)$/iu;

const isCodeComponent = (tokens: ReadonlyArray<string>): boolean => {
  if (tokens.length === 1) {
    return true;
  }
  const [pre, penult] = [tokens.at(-3) ?? '', tokens.at(-2) ?? ''];
  if (codeSourcePairPreRe.test(tokens.length >= 3 ? `${pre}-${penult}` : '')) {
    return true;
  }
  if (!codeSourcePreRe.test(penult)) {
    return false;
  }
  const hasForm = tokens.some((t) => /^forms?$/iu.test(t));
  if (hasForm && formClientAppRe.test(penult)) {
    return false;
  }
  if (
    /^(?:app|validation)$/iu.test(penult) &&
    tokens.slice(0, -2).some((t) => appTrapPreRe.test(t))
  ) {
    return false;
  }
  if (gerundCodeRe.test(penult)) {
    if (
      /^scanning$/iu.test(penult) &&
      /^secrets?$/iu.test(pre) &&
      tokens.slice(0, -3).some((t) => secretScanCtxRe.test(t))
    ) {
      return true;
    }
    return (
      codeGerundOperandRe.test(pre) && !tokens.slice(0, -3).some((t) => gerundTrapPreRe.test(t))
    );
  }
  return true;
};

const isComponentChild = (tokens: ReadonlyArray<string>, last: string): boolean =>
  tokens.length >= 2 &&
  strictPenultComponentRe.test(tokens.at(-2) ?? '') &&
  strictComponentChildRe.test(last);

export function isSurfaceComponentTailFrom(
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
