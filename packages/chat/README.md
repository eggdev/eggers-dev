# Chat

The chats of the product, on the server. The public chat answers a visitor from what the owner made public. The Home chat answers the owner from the whole bank, and names the facts that the studio adds.

- `contract/chat.ts` declares `POST /public/chat`, the limits of a question, and the lines of the answer stream.
- `service/public-chat.ts` writes the prompt from the public bank, the public profile and the voice. It takes no private row: its types are the public forms.
- `service/visitor-limit.ts` counts the questions of each visitor and of all visitors, in the `chat_questions` table.
- `contract/studio-chat.ts` holds the shape of a Home chat answer, as types only. The limits of a message are in `contract/chat.ts`.
- `service/studio-chat.ts` writes the prompt of the Home chat from the whole bank. It keeps only the facts that name a project or a fact of that bank, with no number that the owner did not write.
- `repo/` holds the one table, `chat_days`: the count of each day's questions that went to the model, for the daily cap of 300. It holds no question and no answer.
- `runtime/routes.server.ts` answers a question: it checks the limits, reads the public information and streams the answer of the model. It also answers a Home chat message of the owner with a reply and the facts to add.

The package has no table, no command and no client module. See
[a visitor asks a question](../../docs/contributing/architecture/visitor-asks-a-question.md) and
[the model](../../docs/contributing/architecture/model.md).

This package has these sections: `contract/`, `service/`, `repo/`, `runtime/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
