# Model

The one door to the Claude API: a model call with structured output, on the server only.

- `service/model.ts` declares `Model`, the model ID and the shape of a request: instructions, context, question and a JSON schema.
- `runtime/claude.server.ts` is the live Layer. It calls the API through the official SDK, and the API server app provides it.
- `config/model.ts` reads `ANTHROPIC_API_KEY` and `ANTHROPIC_BASE_URL`. With no key, the model is not connected.
- `types/model-failed.ts` names each reason a call can fail.
- `testing/model.ts` gives a scripted fake and a model that is not connected. No test calls the API.

The package has no contract and no client module, so it adds nothing to the first screen.

See [the model seam](../../docs/contributing/architecture/model.md).

This package has these sections: `types/`, `config/`, `service/`, `runtime/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
