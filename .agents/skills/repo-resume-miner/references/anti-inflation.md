# Anti-Inflation Review

Adapted from [ZhangJYe/repo-resume-miner](https://github.com/ZhangJYe/repo-resume-miner) (MIT) and aligned with Eggers.dev Hard Invariant 4. Run this check before finalizing any project summary or `bank-import` fact.

## Required 5-Question Check

For every candidate fact, answer:

1. **Exact proof:** Which files, symbols, configs, tests, or shipped commits prove this?
2. **Evidence level:** Is it `implemented`, `inferred`, or `extensible`? (Drop `extensible` from the bank.)
3. **First interview question:** What will an interviewer ask first to verify this claim?
4. **Third-level follow-up:** What deeper follow-up would expose overstatement if the code does not back it?
5. **Grounded rewrite:** What tighter phrasing stays 100% defensible under technical grilling?

## Forbidden Overstatement → Grounded Replacement

| Overstated wording | Why it fails review | Grounded replacement |
| --- | --- | --- |
| "High-concurrency / millions of QPS" | No load test, prod metric, or concurrency proof in repo | Describe the actual mechanism (connection pooling, advisory locks, queue workers, idempotency keys) or ask the owner via `bank+question`. |
| "Improved performance by X%" | Metric invented or from an unverified local microbenchmark | State what changed ("removed N+1 query", "added TTL cache") or ask the owner for verified prod numbers via `bank+question`. |
| "Full RAG system" | Only has an LLM prompt wrapper, no retrieval/indexing | List only the implemented stages ("wired structured LLM extraction with JSON Schema validation"). |
| "Autonomous Agent platform" | Static tool list or single prompt call with no planner loop | "Implemented schema-validated tool dispatch with fallback error handling." |
| "Production-grade / zero-downtime" | No CI, rollback, health checks, or prod evidence | Cite the concrete engineering controls present ("added migration safety checks and transactional rollback in CI"). |
| "Architected / led end-to-end" | Git history shows small patches or partial ownership | Match ownership to git evidence ("implemented", "extended", "contributed to") or confirm role scope via `bank+question`. |

## Interviewer Follow-Up Probes to Prepare Against

- **Backend / Data:** Trace one request end-to-end from route to transaction commit. Where is the transaction boundary and how are partial failures rolled back? What indexes exist and why? How are retries or duplicate webhook/queue deliveries made idempotent?
- **Caching / Concurrency:** How are cache keys scoped and invalidated? What happens on cache miss storms or concurrent writes?
- **AI / LLM / RAG:** How are prompts and schemas validated? How are hallucinations or ungrounded claims rejected? If retrieval exists, how are chunking, ranking, and citations implemented? How are model timeouts, rate limits, and malformed outputs handled?
- **Frontend / Mobile:** How do optimistic updates reconcile with server rejections? What keyboard, screen-reader, and error states are tested?
- **Testing & Delivery:** What do the automated tests actually verify vs. mock? What runs in CI before deploy?
