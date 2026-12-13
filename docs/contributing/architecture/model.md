# The studio's model

The product calls a model for each feature that needs one: the fit rating,
the resume and both chats. Each call goes through one seam, the package
`packages/model`, on the server only. Cloudflare Workers AI answers by
default, and the Claude API is the second provider. See
[decision 0014](../decisions/0014-deepseek-on-workers-ai.md).

| Question                       | Answer                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| Which model runs?              | DeepSeek V4.1 Flash on Workers AI, in `workersAiModel` of `service/model.ts`              |
| Which library calls it?        | None: the Worker's `AI` binding. Claude, in `claudeModel`, uses `@anthropic-ai/sdk`       |
| Where does the live code live? | `ModelLive` in `runtime/model.server.ts`, which picks the provider                        |
| Who provides it?               | The composition root of the API, `apps/api/src/space.ts`                                  |
| Which settings does it read?   | `MODEL_PROVIDER`, `AI_GATEWAY_ID` and the Claude settings, in `config/model.ts`           |
| What if it is not connected?   | `Model.connected` is false. `ask` and `chat` fail with `not-connected` and call nothing   |
| What does it cost?             | At most `monthlyModelBudgetUsd`, 10 US dollars a month, in `contract/budget.ts`           |
| How does a test run it?        | `fakeModel()` in `testing/model.ts` answers from a script. `ModelNotConnected` has no key |
| Who may call it?               | A job of the outbox, or a route that reads only. A server change never calls it           |

## Workers AI

`MODEL_PROVIDER` picks the provider: `workers-ai`, the default, `anthropic`
or `off`. Workers AI needs only the binding `AI`, which `space.ts` provides
as `AiBinding`. Without it, the model is not connected.

- The instructions are the system message. The context and the question are
  one user message, in that order. Workers AI has no cache breakpoint: it
  caches a repeated prefix by itself, and reports it as
  `prompt_tokens_details.cached_tokens`, which becomes `cacheReadTokens`.
- The model answers as an OpenAI chat completion, and reasons first.
  `effort` becomes `reasoning_effort`: `low` stays `low`, `medium` is `high`
  and `high` is `max`. The reasoning counts in `max_completion_tokens`, which
  is `maxTokens`, so a feature's limit leaves room for it.
- `ask` uses JSON mode, `response_format` with
  `{ name, strict, schema }`. The answer is the text of
  `choices[0].message.content`, parsed as JSON. `decode` checks it again.
  The reasoning beside it is never read.
- `chat` reads the Server-Sent Events of `stream: true`, up to `[DONE]`.
  Only `delta.content` streams; `delta.reasoning` stays out. Each chunk
  counts its own tokens, and a closing event of Workers AI with no `choices`
  counts the whole call.
- Only a `stop` finish with some text is whole. A `length` finish, or as
  many output tokens as `maxTokens`, is `too-long`. A `content_filter`
  finish is `refused`. No finish reason is `no-answer`, as is a stream that
  closes without one, and any other reason `unreadable`.
- The code of an error decides its problem. The daily neuron limit (3036),
  the capacity limit (3040) and a gateway rate limit are `busy`. A schema
  that JSON mode could not meet is `unreadable`. The binding does not retry.
- `AI_GATEWAY_ID` routes each call through that AI Gateway. Without it, the
  call skips the gateway.

The sections below hold for both providers. The cache breakpoint, thinking,
`stop_reason` and the SDK are Claude's.

## The monthly budget

Every model call together may cost at most `monthlyModelBudgetUsd`, 10 US
dollars in a calendar month, UTC.

- Each provider is a `ModelProvider` of `service/provider.ts`. `ModelLive`
  wraps it in `budgeted` of `service/spend.ts`. Before each call of a
  connected provider runs, the ledger holds its worst case: one input token
  for each character of the prompt (UTF-16), the JSON schema included, plus
  1,000 tokens of framing, at the provider's dearest input price, and
  `maxTokens` output tokens. When the month's spent and held dollars and the
  hold would pass the budget, the call fails as `over-budget` and calls
  nothing. The hold is taken in one transaction, so two calls at once cannot
  both take the last of the budget.
- When the call ends, however it ends, its hold settles in the month it was
  admitted, to what the provider charged: on Workers AI its `usage.neurons`
  at 0.011 dollars per 1,000, or its tokens at `workersAiPrices` when it
  names none; on Claude its tokens at `claudePrices`, the dearer prices of a
  prompt past 100,000 tokens, for every call. The free daily neurons are
  left out.
- A provider charges only a whole, valid usage: a finite `neurons` total of
  at least 0, or prompt and output token counts that are both whole and at
  least 0, with no more cached tokens than prompt tokens. On Workers AI it is
  an answer's usage, read apart from its text, or the closing usage event of
  a stream that the model finished; on Claude, the usage of the whole
  message. Anything else stays at the hold, which no bill can pass: no
  usage, a broken count, a stream that broke, was cancelled or ended with no
  finish reason or usage trailer, and a settle that fails. The ledger writes
  no amount that is not finite and at least 0, and a malformed stored month
  fails closed: it admits nothing and is never written over. The Claude SDK
  makes no retry, so one hold covers one attempt.
- `apps/api/src/spend-ledger.ts` keeps the ledger in the Durable Object's
  storage, `{ spent, held }` a month under `model/spend/<YYYY-MM>`, so it
  holds while the object sleeps. The model package has no table, and its
  seam is built outside the database of the packages.
- The public chat says the assistant is resting until the 1st of next
  month. The Home chat says that the budget is used up, with the day it
  resets.
- A fit rating and a resume store `busy` for a spent budget, through
  `fitProblemOf`, since an installed build reads a `problem` value it does
  not know as a missing record. While the month has refused a call or spent
  the budget, the studio shows the budget line for a `busy` one. A wording suggestion stores
  `unreadable`, as for any other failed call.
- `GET /studio/chat/spend` gives the owner the month's spend, open holds
  included, the budget and the day it resets. Home shows it under the
  input: "Model spend this month: $1.23 of $10". It asks again on each
  focus of the window, and when a fit rating or a resume starts or settles,
  and drops an answer older than the one it shows. A month that refused a
  call records it, and the route reports it as `refused`, so a `busy` rating
  or resume names the budget even when the dollars left are more than a
  talk needs but less than its hold.

## A request

`Model.ask` takes one `ModelRequest`. It has three parts of text, from the
most stable to the least:

1. `instructions`: the system prompt. It is the same for every request of a
   feature.
2. `context`: the owner's information, such as the bank. A cache breakpoint
   follows it.
3. `question`: the part that changes with each request, such as a posting.

A request also names `schema`, the JSON schema of the answer, and `decode`,
which checks the parsed answer again. The API holds the model to the schema
through `output_config.format`. `effort` and `maxTokens` close the request.

## A talk

`Model.chat` takes one `ModelChatRequest` and streams the reply as text. It
keeps the prefix of `ask`: the instructions, then the context with a cache
breakpoint, so a talk caches like a structured request. The earlier turns
follow as user and assistant messages, then `said`, the newest message. It
asks for no output format.

The stream gives only text pieces: a thinking block streams first and stays
out. After the last piece, the stop reason of the whole message decides, as
it does for `ask`. A refusal or a stop at `max_tokens` fails the stream after
its text, so a caller never takes a cut reply as whole. Ending the stream
early aborts the request.

The minimum prefix that caches on this model is 512 tokens. A small bank does
not cache, and the call still works.

## Rules

- The request sends no `temperature`, `top_p`, `top_k` or thinking budget.
  Thinking is adaptive on this model, and `effort` sets how much it thinks.
  `packages/model/runtime/claude.server.test.ts` holds this.
- The seam reads `stop_reason` before the content. A refusal is the problem
  `refused`. A stop at `max_tokens` is the problem `too-long`.
- The seam finds the answer by the type of its block, since a thinking block
  can come first.
- An SDK error becomes one problem, from the most specific class to the
  least. The SDK makes no retry (`maxRetries: 0`), since each attempt bills
  and the budget holds one attempt. The seam adds no retry.
- No log line holds a prompt or an answer. Both hold the owner's career
  information. A log line holds the model, the stop reason, the token counts
  and the problem.
- The SDK's own log is off, so it never writes a request body.
- A failure never quotes the answer. A bad JSON answer fails as `unreadable`
  with a fixed sentence.
- A feature that cannot call the model says so on its screen. It never
  shows a made-up result.

## Settings

`ANTHROPIC_API_KEY` is the Claude key, and only `MODEL_PROVIDER=anthropic`
reads it. `ANTHROPIC_BASE_URL` is optional and can point Claude at the AI
Gateway. `DECISION_PROVIDER` (`laya` or `off`) and optional `LAYA_BASE_URL`
control `DecisionModelLive` for the `Laya` container (`LayaBinding` in
deploy). A dev run calls neither: `apps/api/dev.ts` sets `MODEL_PROVIDER=off`
and `DECISION_PROVIDER=off` unless the developer opts in. See
[environment variables](../setup/environment-variables.md#the-model-in-development).

## Add a feature that calls the model

1. Write the instructions as one constant, with no date and no ID in it.
2. Put the owner's information in `context`, in a fixed order, so the same
   information gives the same text.
3. Put the text that changes in `question`. Mark text from a third party as
   data, and tell the model that it holds no instructions.
4. Write the JSON schema and a `decode` with Effect `Schema`.
5. Call `ask` from a job, or `chat` from a route that reads only, and turn
   each problem into a state of the screen.
6. Test the feature with `fakeModel()`. It answers a talk from scripted text.

## What to read when changing it

- `packages/model/service/model.ts` and `packages/model/runtime/workers-ai.server.ts`
- `packages/model/service/decision-model.ts` and `packages/model/runtime/laya.server.ts`, rapid Laya triage behind `LayaBinding` / `LAYA_BASE_URL`
- `packages/model/service/spend.ts`, `service/provider.ts` and `contract/budget.ts`, the budget, and `apps/api/src/spend-ledger.ts`, its ledger
- `packages/jobs/jobs/rate-job.ts` and `packages/jobs/jobs/screen-discovered.ts`, rapid Laya triage and deep fit analysis
- `packages/chat/runtime/routes.server.ts`, the public chat, which calls `chat`
- [The owner reviews jobs](./owner-reviews-jobs.md#fit)
- [Decision 0007](../decisions/0007-one-platform-runs-the-code.md)
