# The agent stats

The knowledge bank holds facts about how much the owner uses AI coding agents:
Claude Code, Codex, and Gemini models in Google Antigravity. A collector measures them on the owner's own
machines once a day and sends them to the studio. The studio keeps a set of
facts in step with them, so a fit rating and a resume can cite the owner's
agentic work with numbers that stay true.

| Question           | Answer                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------- |
| User               | The owner, who applies to jobs that ask for agentic or AI tooling experience                |
| Where it runs      | `tools/agent-stats.ts` on the owner's machine, with bun; the upload route on the API Worker |
| Sources            | GitHub attribution, T3 Code's runs, T3 Code's token usage. Kept apart, never added together |
| Where the facts go | One project of no employer, "Agent-driven development", made once with the ID `agent-stats` |
| Who may upload     | One Cloudflare Access service token, on one route, and no other credential                  |
| How often          | Daily, by a systemd user timer. No model call                                               |
| Freshness rule     | A resume line that quotes a stats fact whole follows the fact's current text                |
| Proves             | The tests listed under [what to read](#what-to-read-when-changing-it)                       |

## Sources

The three sources measure different things, so each fact names its own
measure, its source and its start. No count of one source is added to a count
of another. The document holds aggregate numbers only: no message, prompt,
path, thread title or repository name.

1. **GitHub attribution** (`tools/agent-stats/github.ts`): the owner's
   commits that carry an agent's `Co-Authored-By` trailer
   (`Co-Authored-By: Claude …`, `Codex`, `OpenAI Codex`, `Antigravity`),
   and the owner's pull requests whose body carries the footer
   "Generated with [Claude Code]". This is the long history: it does not
   depend on the machine or the account the owner used. Commit search covers
   private repositories that the owner's `gh` sign-in can see, and only their
   default branch. A month whose search GitHub cut short
   (`incomplete_results`) is read again the next day. Only a rate limit waits
   and tries again; another 403, such as an organization's SAML sign-in, is
   an error of the source.
2. **T3 Code's runs** (`tools/agent-stats/t3-runs.ts`): the completed runs in
   `~/.t3/userdata/statev2.sqlite`, opened read-only by its URI with
   `mode=ro`. Per agent: runs, threads, agent hours (the sum of each run's time
   from start to completion; parallel runs overlap), the pull requests linked
   to its threads and how many merged, distinct projects, first and last use,
   and the models the runs selected (`payload_json.$.modelSelection.model`;
   T3 Code records no executed model). The total counts each thread, pull
   request and project once, and the most runs that ran at one moment. A
   run's day is its day in the collector's time zone, but never after its UTC
   day, so the document's own day, which the server reads in UTC, is never
   passed. Completed runs of a provider instance the collector does not know,
   or runs with no status "completed" at all, are warned about. T3 Code's
   provider `antigravity` runs Gemini models in Google Antigravity, which is
   not Gemini CLI: its key in the document is `antigravity`, and the facts
   name Google Antigravity.
3. **T3 Code's token usage** (`tools/agent-stats/usage.ts`): the numbers of
   T3 Code's Usage tab, read from each machine's
   `~/.t3/userdata/usage-summary-cache-v1.json`. The total of a bucket is
   `uncachedInputTokens + cachedInputTokens + cacheCreationTokens +
   outputTokens`, the tab's own formula: reasoning tokens are part of output
   for the providers that report them, so the tab and the stats leave them
   out. Like the tab, the stats add the machines' summaries: the DGX Spark
   (this machine) and the Mac mini, read over ssh as `dev-hub`. Each
   machine's breakdown stays in the document. pi and other local experiments
   stay out. `costUsd` is T3 Code's estimate at API list prices: the studio
   shows it, and no fact states it.

T3 Code's database and its usage summary are internal to T3 Code. The
collector checks each table, column and field it needs, and stops with a
plain sentence that names the missing one. It never guesses.

### Machines and double counting

- A summary's sources name a host ID. Two machines that report one host
  stop the read, so no session counts twice. The document names each host
  only by a 12-digit hash, with the label the owner gives it: `--label` for
  this machine, `--ssh host=label` for another. A machine with no label is
  "Machine 2", "Machine 3" and on, so the document never holds a host name.
- The cache keeps a machine by the hash of each of its host IDs. A read takes
  over each kept machine that shares a host ID or its label, so a machine
  whose host IDs change stays one machine, and no day counts twice.
- A summary may hold more than one window, one for each range the tab showed.
  The collector takes the window that reaches the latest day, and of those
  the longest.
- A machine with no summary on this machine falls back to counting its
  session logs (`tools/agent-stats/raw-logs.ts`): Claude Code's
  `message.usage`, once per `message.id` and `requestId`, and Codex's
  `token_count` events, once per running total. It reads only the usage
  fields. Over ssh the collector reads only the summary; for a machine with
  no summary, run the collector on that machine instead.
- A machine that cannot be read keeps its days as the cache holds them. A
  missing window is not zero.

### Pacing and caches

The search API has a tight secondary rate limit. Each search waits 7 seconds
after the last one; a refusal waits 60 seconds, then twice as long, up to four
tries (`paced`). The collector first finds each query's oldest match, kept
once found, and then counts each month from it with one search.

The caches live in `~/.cache/eggers-dev/agent-stats/`:

- `github.json`: each month of each query. A month read more than 3 days
  after its end is complete and never read again, so a daily run reads only
  the open months.
- `usage-days.json`: each day of each machine's tokens. A read replaces the days
  its window covers. All time is every day kept: T3 Code's summary keeps about
  90 days, and the cache keeps the days before.

## The document

`AgentStatsDocument` in `packages/bank/contract/agent-stats.ts`, version 1,
has an `asOf` and the three sources, each with its own `asOf`. A source that
failed is `null`, and the studio keeps that source from the last upload. The
collector exits 1 when a source failed, after it sends the rest.

`readAgentStats` in `contract/agent-stats-check.ts` reads the untrusted JSON
into a new typed document and refuses anything else: a missing or extra
field, a count that is not whole or is past `agentStatsLimits`, a day after
the document, months that do not add up to their total, a total of tokens
that is not the sum of its parts, two machines of one host, or a document
more than 30 days old or from the future. Times compare as times, not as
text. The collector runs the same check before it sends, and leaves out each
source the check would refuse, so one bad source never stops the others, as
`tools/agent-stats.test.ts` proves.

## The upload

`POST /studio/agent-stats`, the route `bank/upload-agent-stats`, answers:

| Request                                                     | Answer |
| ----------------------------------------------------------- | ------ |
| The API names no token: `ACCESS_AGENT_STATS_*` are not set  | 503    |
| No Access token, or one that does not verify for this route | 401    |
| A verified token of a person, or of another service token   | 403    |
| The keys of the Access team cannot be read                  | 503    |
| A body past 64 KB                                           | 413    |
| A body that is not JSON, or that `readAgentStats` refuses   | 400    |
| A whole document                                            | 200    |

### Credential narrowing

The studio's Access application lets only the owner's email through, and
`ActorsAccess` checks that email on every socket and route. A service token
carries no person: its Access token names the token's client ID in
`common_name`, and no email. So `ActorsAccess` refuses it everywhere.

The collector's token reaches one route through a narrower door,
`ServiceTokens` in `packages/identity/service/service-tokens.ts`. A route
names a scope, here `agent-stats`, and `ServiceTokensAccess` in
`apps/api/src/access.ts` lets a request through only when its Access token is
signed by the team, for the Access application of that route
(`ACCESS_AGENT_STATS_AUD`), in its time, with `common_name` equal to
`ACCESS_AGENT_STATS_CLIENT_ID` and no email. The request then acts as the
owner's organization. The owner's own token is refused on this route, and the
service token on every other one. Development and tests use
`ServiceTokensDev` and `ServiceTokensTest`.

### Idempotent

The event log commits each upload under the SHA-256 of its body, so a repeat
commits once. `syncAgentStats` merges the document into the kept one
(`mergedAgentStats`): a source left out, or older than the kept one, keeps the
kept one, so a late repeat never turns the numbers back. A document that
changes nothing writes nothing.

## The bank

### The home of the facts

The facts live in one project of no employer, "Agent-driven development",
made once with the ID `agent-stats`. They describe a way of working across
the owner's own repositories, so they are neither a time at an employer nor a
product the owner built. A side role would need a start, a title and a link
that no measure gives; a project of no employer needs none, and the resume
lists it under Projects. The owner may rename it, move it under a role, mark
it "Private" or delete it. A refresh never writes the project again, and a
deleted project stays gone with its facts.

### The facts

`statsFactsOf` in `contract/agent-stats-facts.ts` writes them. Each is short,
public by default, and states every number it holds, so a resume line that
quotes it passes the resume check. A count under 10 makes no fact. Tokens
round down, as 52.7B or 830M, so a fact never states more than was used.

| Key                            | Example                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `github-since-<agent>`         | Using Claude Code since August 2025                                                                                 |
| `github-commits-<agent>`       | Co-authored 3,162 commits with Claude Code on GitHub since August 2025                                              |
| `github-pull-requests-<agent>` | Opened 689 pull requests written with Claude Code on GitHub since January 2026                                      |
| `t3-runs-<agent>`              | Ran 416 Gemini agent runs in Google Antigravity across 46 threads in T3 Code since December 2026                    |
| `t3-runs-total`                | Ran 4,621 agent runs with Claude Code, Codex and Google Antigravity in T3 Code since October 2026, up to 12 at once |
| `t3-agent-hours`               | Logged 587 hours of agent run time in T3 Code since October 2026, summed over runs that overlap                     |
| `t3-pull-requests`             | Linked 617 pull requests to T3 Code agent threads since October 2026, 554 of them merged                            |
| `t3-runs-30-days`              | Ran 3,199 agent runs in T3 Code in the 30 days to December 8, 2026                                                  |
| `usage-tokens-90-days`         | Used 52.6B tokens with Claude Code, Codex and Google Antigravity in the last 90 days, as T3 Code measures it        |
| `usage-tokens-90-days-<agent>` | Used 2.8B tokens with Gemini in Google Antigravity in the last 90 days, as T3 Code measures it                      |
| `usage-tokens-all-time`        | Used 60.1B tokens with Claude Code, Codex and Google Antigravity since September 2026, as T3 Code measures it       |

The examples are the facts of the dry run of 2026-12-08, except all time, which shows only once the kept days reach past the window. The 90-day facts are a lower bound
when the logs cover less of the window, so they stay true. Nothing imports a figure from
outside these sources; the owner adds such a figure as a fact of their own.

### What the owner decides

- Each stats fact has the ID `agent-stats-<key>` and the source `agent-stats`
  (`Fact.source`, see `contract/agent-stats.ts`). A refresh changes only its
  text, so a fact the owner marked "Private" stays private.
- A fact whose measure is gone, such as a 30-day count under 10, is removed.
  Its "Private" mark is kept in `private_keys`, so it comes back private.
- A fact the owner deleted is kept in `hidden` on the server and never added
  back.
- A fact the owner wrote, in this project or any other, is never touched,
  such as "Used Claude Code daily since August 2025". A row with a stats ID
  that is not a stats fact of the project is the owner's: its key is hidden
  from then on. The add of a fact refuses an ID that starts with
  `agent-stats-`, and the add of a project the ID `agent-stats`.
- The edit of a fact, the suggestion of stronger wording and its accept
  refuse a stats fact: its words are not changed by hand.
  `packages/bank/service/agent-stats.test.ts` and
  `packages/bank/service/agent-stats-owner.test.ts` prove it.
  The studio shows it as text, with "Kept up to date from your agent use",
  its "Private" toggle and its delete.
- The project's technologies are confirmed once: AI coding agents, T3 Code,
  and Claude Code, Codex and Google Antigravity for each agent that has a
  measure. A technology the owner removed stays dismissed.
- The catalog lists each, so a posting that asks for them matches: "agentic
  coding" for AI coding agents, "OpenAI Codex" and "Codex CLI" for Codex,
  "Google Antigravity" for Antigravity, "Cursor IDE" for Cursor, "GitHub
  Copilot". A short name that is also a common word, such as Codex, Cursor or
  Antigravity, counts only in its case, beside another AI coding tool, as in
  "Claude Code or Cursor", or before a word such as "agents". So "Codex
  Alimentarius", "cursor-based pagination" and "Security Copilot" match no
  tool. `packages/bank/contract/agent-catalog.test.ts` proves it.

### The record

`AgentStats` holds the merged document and its `asOf`, synced to the studio.
The project shows "Stats as of <day>", flags stats older than 3 days, and
lists the tokens of each agent and machine with the split of cached context,
output and new input, and the cost estimate. The table `bank_agent_stats`
keeps it, with the server-only lists `written`, `hidden` and `private_keys`. The migration
`20261208211952_agent_stats` adds the table and `bank_facts.source`, with a
default of `owner` for each fact from before.

## Freshness without churn

A daily refresh rewrites the numbers of the stats facts. Two rules keep it
from hiding resume lines and flagging ratings every day, and no line ever
states a number that no current fact holds:

1. **A line that quotes a stats fact follows it.** `followedFact` in
   `packages/jobs/contract/resume-grounding.ts` matches a line to a stats fact
   it cites by shape: the text with each number, token amount and month name
   masked (`statsShapeOf`). Such a line shows the fact's current text on the
   screen and in every export (`currentLine`), so "Ran 3,728 … runs" reads
   "Ran 3,790 … runs" the next day. A reworded line about a stats fact hides
   once its numbers change, by its basis, as any reworded line does. The
   writer is told which facts are daily measures, and to quote each one whole.
2. **A numeric refresh keeps the mark of the bank.** `bankVersionOf` counts
   the stats facts but leaves out their time, so a fit rating and a resume do
   not read as stale for a refresh alone. A stats fact that a refresh adds or
   removes changes the count, and so the mark. Since the mark does not move,
   the resume says how many lines it hides because their facts changed, such
   as "1 line is hidden because their facts changed. Write the resume again
   to use the current bank." (`hiddenLinesOf`).

## The daily run

`tools/agent-stats/agent-stats.service` and `agent-stats.timer` run the
collector at 06:30 each day, and at the next boot after a missed day. The
service runs in the main checkout, `~/dev/eggers-dev`, through
`op-env-run agent-stats`, which puts the service token in the environment.
It reads the Mac mini over ssh with the key of the `dev-hub` host, and GitHub
with the owner's `gh` sign-in.

| Command                                                                                                        | What it does                       |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `mise exec -- bun tools/agent-stats.ts --dry-run --label "DGX Spark" --ssh "dev-hub=Mac mini"`                 | Prints the document, sends nothing |
| `op-env-run agent-stats -- mise exec -- bun tools/agent-stats.ts --label "DGX Spark" --ssh "dev-hub=Mac mini"` | Sends the document to the studio   |
| `--skip github`, `--skip t3`, `--skip usage`                                                                   | Leaves a source out of this run    |

The owner sets it up once, in this order:

1. **The Access service token and application.** In Zero Trust, Access >
   Service Auth, create the service token `eggers.dev agent stats`, and keep
   its client ID and secret in 1Password. Then add a self-hosted application
   `Eggers.dev agent stats` with the one destination
   `eggers.dev/studio/agent-stats`, and one policy: action Service Auth,
   include the service token `eggers.dev agent stats`. Copy its Application
   Audience (AUD) tag. See [deploy](../setup/deploy.md#the-agent-stats-token).
2. **The Worker secrets.**
   `bunx wrangler secret put ACCESS_AGENT_STATS_AUD --config apps/api/wrangler.jsonc`
   and `bunx wrangler secret put ACCESS_AGENT_STATS_CLIENT_ID --config apps/api/wrangler.jsonc`.
3. **The 1Password environment.** Create the environment `agent-stats` with
   `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`, the service token's
   two values.
4. **The timer.**
   `mkdir -p ~/.config/systemd/user && cp tools/agent-stats/agent-stats.service tools/agent-stats/agent-stats.timer ~/.config/systemd/user/ && systemctl --user daemon-reload && systemctl --user enable --now agent-stats.timer`.
   `systemctl --user start agent-stats.service` runs it once at once, and
   `journalctl --user -u agent-stats.service` shows its last run.

## What to read when changing it

- `tools/agent-stats.ts`, `tools/agent-stats/*.ts` and `tools/agent-stats.test.ts`:
  the collector against a fixture SQLite, a GitHub fixture with pacing and
  caching, two machines' summaries and the no-double-count rule, the raw logs,
  and the upload.
- `packages/bank/contract/agent-stats.test.ts`: the check and the facts.
- `packages/bank/service/agent-stats.test.ts`: the fact sync and the owner's
  choices.
- `apps/api/src/access.test.ts`: the credential narrowing, on the whole API.
- `packages/jobs/contract/resume-stats.test.ts` and
  `packages/jobs/jobs/agent-stats-fit.test.ts`: the freshness rule, and a fit
  rating and a resume from the stats facts with the scripted model.
- `features/studio/components/agent-stats-parts.test.tsx`: the studio.
