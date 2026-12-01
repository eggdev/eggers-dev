# The studio's model

The product calls the Claude API for each feature that needs a model: the fit
rating and the public chat so far. Each call goes through one seam, the
package `packages/model`, on the server only.

| Question                       | Answer                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| Which model runs?              | Claude Haiku 5.5, with the ID `claude-haiku-5-5`, in `modelId` of `service/model.ts`      |
| Which library calls it?        | The official SDK `@anthropic-ai/sdk`, at a pinned version                                 |
| Where does the live code live? | `ModelLive` in `packages/model/runtime/claude.server.ts`                                  |
| Who provides it?               | The composition root of the API, `apps/api/src/main.ts`                                   |
| Which settings does it read?   | `ANTHROPIC_API_KEY` and `ANTHROPIC_BASE_URL`, in `config/model.ts`                        |
| What happens with no key?      | `Model.connected` is false. `ask` and `chat` fail with `not-connected` and call nothing   |
| How does a test run it?        | `fakeModel()` in `testing/model.ts` answers from a script. `ModelNotConnected` has no key |
| Who may call it?               | A job of the outbox, or a route that reads only. A server change never calls it           |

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
  least. The SDK retries a rate limit, an overload and a dropped connection
  twice by itself. The seam adds no retry.
- No log line holds a prompt or an answer. Both hold the owner's career
  information. A log line holds the model, the stop reason, the token counts
  and the problem.
- The SDK's own log is off, so it never writes a request body.
- A failure never quotes the answer. A bad JSON answer fails as `unreadable`
  with a fixed sentence.
- A feature that cannot call the model says so on its screen. It never
  shows a made-up result.

## Settings

`ANTHROPIC_API_KEY` is the key. Development reads it from
`apps/api/.env.local`, which git ignores. Production keeps it in the deploy
secret store. `ANTHROPIC_BASE_URL` is optional. Production points it at
Cloudflare AI Gateway. See
[environment variables](../setup/environment-variables.md).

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

- `packages/model/service/model.ts` and `packages/model/runtime/claude.server.ts`
- `packages/jobs/jobs/rate-job.ts`, the first feature that calls `ask`
- `packages/chat/runtime/routes.server.ts`, the public chat, which calls `chat`
- [The owner reviews jobs](./owner-reviews-jobs.md#fit)
- [Decision 0007](../decisions/0007-one-platform-runs-the-code.md)
