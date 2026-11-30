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
3. **The visitor asks.** The visitor types a question about the owner's work.
4. **The answer.** The answer streams in, from the bank, in the owner's voice.
   It uses nothing marked "Private".
5. **No answer.** When the bank does not answer the question, the chat says a
   plain "I don't know" and shows the contact details.

## States

- **Empty.** With an empty bank, every question gets the plain "I don't know"
  and the contact details.
- **Error.** When the model work fails, the chat says that the answer failed,
  and why.
- **Offline.** The public page reads the server, and the public chat needs the
  server for each answer.

<!-- kickoff: What does the public page show to a visitor who is offline, or whose answer cannot reach the server? -->

## Rules the journey holds

- The public chat reads the bank through one function. The answer leaves out
  each role, project and fact marked "Private".
- No job, fit rating, resume or Home chat message reaches a public response.
- A request from the public page never writes. The question and the answer
  change nothing in the information.

## Proves

The journey for `private-stays-private` marks a fact "Private" in the studio,
then its project. `GET /public/bank` and the server HTML of `/` then hold
neither. The tests of `apps/app/lib/public-page/public-page.test.ts` ask the
public chat about each private part, and no answer holds it. See
[the owner keeps the knowledge bank](./owner-keeps-the-bank.md) and
[project intent](../project-intent.md#end-to-end-journeys).
