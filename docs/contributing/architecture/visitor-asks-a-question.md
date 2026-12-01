# Journey: a visitor asks a question

A visitor opens the public page and asks about the owner's work. The public
chat answers from the bank, in the owner's voice. This journey proves the hard
invariant "nothing private reaches the public page".

| Question      | Answer                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------- |
| User          | A visitor, such as a hiring manager or a peer                                                      |
| Arrives from  | A link to the public page. No sign-in, no account and no Cloudflare Access                         |
| Goal          | Learn what the owner has done, with a direct answer                                                |
| Features      | Public page, profile, knowledge bank                                                               |
| Proves        | Hard invariant 2, as `private-stays-private`. It also holds the read side of invariant 3           |
| Messages sent | None                                                                                               |
| Needs         | A public read of the profile, a streaming API for the answer, the one function that reads the bank |

## Screens

1. **The public page.** The top shows the name, the headline, the pitch and
   the contact details, as the owner last saved them.
2. **The public chat.** The page holds the public chat, with one input. A
   notice says that the chat is an AI that answers for the owner and can be
   wrong.
3. **The visitor asks.** The visitor types a question about the owner's work,
   or picks a suggested question.
4. **The answer.** The answer streams in, from the bank, in the owner's voice.
   It uses nothing marked "Private".
5. **No answer.** When the bank does not answer the question, the chat says a
   plain "I have not shared that." and shows the contact details.
6. **The end of a talk.** After 10 questions, the input closes, and the chat
   says to reach the owner directly.

## States

- **Empty.** With an empty bank, every question gets the plain "I have not
  shared that." and the contact details, with no model call.
- **Not connected.** With no model key, the page shows the profile and no
  chat.
- **Error.** When the model work fails, the chat says that the answer failed,
  and why. A text that streamed before the failure is not kept.
- **Too many questions.** A visitor may ask 10 questions in 10 minutes. All
  visitors together may ask 120 questions in an hour, and 300 in a UTC day.
  The database keeps the windows and the daily count, so they hold when the
  API sleeps or restarts. A question past a limit gets a sentence that says
  to try again later.
- **Offline.** The public page reads the server, and the public chat needs the
  server for each answer. A question that cannot reach the server gets the
  sentence "The chat could not be reached. Check the connection and try
  again." The visitor can ask again.

## How an answer travels

1. The browser posts the question and the earlier turns to `POST /public/chat`
   on the server of the page, `apps/app/app/public/chat+api.ts`.
2. That server passes it on to `POST /public/chat` of the API, through the
   service binding of the web Worker. It names the visitor by the address
   that Cloudflare gives.
3. The API, in `packages/chat`, counts the question against the visitor's
   window and the window of all visitors, in the `chat_questions` table.
   Before it calls the model, it counts the call against the daily cap in
   the `chat_days` table. It reads the bank through
   `publicBankOf`, its technologies through `publicTechnologySummaryOf` and
   the profile through `publicProfileOf`, plus the voice for the tone, and
   calls `Model.chat`.
4. The answer streams back as lines of JSON: each piece of text, then `done`
   with whether the bank answered, or `failed` with a reason.

The loader of the page reads `GET /public/chat/status` for each request. With
no model key it says the chat does not answer, and the page hides it.

## Technologies

The chat answers "How many projects has he used Next.js on?" and "What are
his latest projects, tech-stack-wise?" from numbers the server counted, never
from its own count.

- `publicTechnologySummaryOf` in `packages/bank/contract/public-technologies.ts`
  counts with `publicTechnologiesOf`. A private project, a project of a
  private role, a suggestion and a dismissed technology never count. Each
  technology carries its exact count and its latest projects by name, the
  active ones first. The latest 5 public projects with technologies carry
  their technology names.
- Each project in the bank text lists its confirmed technologies, and says
  when the owner is actively working on it.
- The context holds the 20 most used technologies, so it stays the same for
  every question and the prefix caches. A technology beyond them goes last in
  the context only when a question of the talk names it, as `checkedNames`
  finds it. A catalog technology that a question names and no public project
  lists gets "no public project lists it", so the chat says it has not
  shared that. Only names of the summary and of the catalog reach the
  context, never the visitor's text.
- Each project name in the summary is quoted, and the instructions say to
  give no number that the summary does not give.

The public page suggests one technology question while the chat is
connected: the technology that the most public projects use.

## Rules the journey holds

- The public chat reads the bank through one function, `publicBankOf`, and
  its technologies through `publicTechnologySummaryOf`. The prompt leaves out
  each role, project and fact marked "Private", with its technologies.
- The page says that an AI answers for the owner and can be wrong.
- A question has at most 500 characters, and a talk at most 10 questions. The
  answer has at most 1,500 tokens of the model. A body past 64 KB is refused.
- The browser sends the earlier turns, so the API quotes them inside the
  visitor's message as data. A forged answer never poses as the model's.
- The voice reaches the prompt for the tone, so it counts as public.
- No job, fit rating, resume or Home chat message reaches a public response.
- A request from the public page never writes. The question and the answer
  change nothing in the information.

## Proves

The journey for `private-stays-private` marks a fact "Private" in the studio,
then its project. `GET /public/bank` and the server HTML of `/` then hold
neither. The tests of `packages/chat/runtime/routes.server.test.ts` ask the
public chat about a private role, project and fact, and about the
technologies of private projects, and no prompt holds any of them. See
[the owner keeps the knowledge bank](./owner-keeps-the-bank.md) and
[project intent](../project-intent.md#end-to-end-journeys).
