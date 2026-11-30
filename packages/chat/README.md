# Chat

The chats of the product, on the server. The public chat answers a visitor from what the owner made public.

- `contract/public-chat.ts` holds the plain values that the server and the public page share, such as the sentence of an answer that the bank cannot give.
- `service/public-chat.ts` writes the prompt from the public bank, the public profile and the voice. It takes no private row: its types are the public forms.
- `service/visitor-limit.ts` counts the questions of each visitor and of all visitors, in memory.

See [a visitor asks a question](../../docs/contributing/architecture/visitor-asks-a-question.md) and
[the model](../../docs/contributing/architecture/model.md).

This package has these sections: `contract/`, `service/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
