# Journey: the owner adds their work

The owner opens the studio and tells Home about their work. The studio turns
the words into facts in the knowledge bank. This journey holds the activation
event of the product.

| Question         | Answer                                                                              |
| ---------------- | ----------------------------------------------------------------------------------- |
| User             | The owner                                                                           |
| Arrives from     | The studio address, behind Cloudflare Access                                        |
| Goal             | A true account of their work, kept as roles, projects and facts                     |
| Features         | Home, knowledge bank                                                                |
| Activation event | `first-fact-added`: the Home chat reply lists the first fact that the studio added  |
| Messages sent    | None. The product sends no email, push or text                                      |
| Needs            | Cloudflare Access, the sync engine, model work on the server through the AI Gateway |

## Screens

1. **Cloudflare Access.** The owner opens the studio address. Cloudflare Access
   asks for the owner's identity before the app loads. The app has no sign-in
   screen of its own.
2. **Home.** Home shows one chat input and three canned actions: "Add a
   project", "Add a job" and "Show new jobs".
3. **The owner talks.** The owner types plain words about their work, such as
   a role at an invented company and what they did there. The message shows in
   the chat at once.
4. **The reply.** The studio adds new facts, or corrects facts, in the bank.
   The reply lists what the studio added. This is the activation event.
5. **"Add a project".** The studio asks which role the project was in, by the
   employer or the side project. When a job and a side project share the
   name, the kind that the answer asks for wins, such as "my side project
   Orbit". Otherwise the studio names both, each with its kind, and asks
   again. Then it asks for Context, Action, Result and
   Learning in turn. The owner answers each one. The studio saves a project in
   four parts.
6. **The knowledge bank.** The owner opens the bank. It shows the tree of
   roles, projects and facts. The owner reads, searches and edits it there.
7. **"Private".** The owner marks a role, a project or a fact "Private". The
   public page then leaves it out. The studio still uses it.

## States

- **Empty.** A new studio has an empty bank. Home still shows the chat input
  and the three canned actions. Home is the way to add the first fact.
- **Error.** When the model work fails, the reply says that it failed, and
  why. The bank does not change. A refused write leaves the bank as it was,
  and the screen says why.
- **Offline.** The bank opens with what the device holds. A message waits in
  the queue and goes to the server when the socket opens again. The reply
  arrives after that. The "Private" mark touches a hard invariant, so it waits
  for the server and shows a pending state.

## Proves

The "Private" mark starts the
[private journey](./visitor-asks-a-question.md). See
[local first](../../principles/local-first.md) for the queue and the commands
that wait for the server.
