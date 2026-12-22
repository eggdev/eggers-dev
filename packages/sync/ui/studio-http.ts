import { StudioHttpError } from '@repo/sync/ui/studio-http-error';
import { Context, Effect, Layer, Schema } from 'effect';

export type StudioHttpService = {
  readonly getJson: <A, I>(
    path: string,
    schema: Schema.Codec<A, I, never, never>,
  ) => Effect.Effect<A, StudioHttpError>;
  readonly postJson: <A, I>(
    path: string,
    body: unknown,
    schema: Schema.Codec<A, I, never, never>,
  ) => Effect.Effect<A, StudioHttpError>;
  readonly postStream: (
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ) => Effect.Effect<Response, StudioHttpError>;
};

export class StudioHttp extends Context.Service<StudioHttp, StudioHttpService>()(
  'sync/StudioHttp',
) {}

function decodeResponse<A, I>(
  path: string,
  response: Response,
  schema: Schema.Codec<A, I, never, never>,
): Effect.Effect<A, StudioHttpError> {
  return Effect.gen(function* () {
    const text = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: () =>
        new StudioHttpError({ status: response.status, message: `Could not read ${path}.` }),
    });
    if (!response.ok) {
      return yield* new StudioHttpError({
        status: response.status,
        message: text.slice(0, 400) || `Request to ${path} failed (${response.status}).`,
      });
    }
    const parsed: unknown = yield* Effect.try({
      try: () => JSON.parse(text),
      catch: () => new StudioHttpError({ status: 502, message: `Invalid JSON from ${path}.` }),
    });
    return yield* Schema.decodeUnknownEffect(schema)(parsed).pipe(
      Effect.mapError(
        (cause) =>
          new StudioHttpError({
            status: 502,
            message: `Unexpected response shape from ${path}: ${String(cause)}`,
          }),
      ),
    );
  });
}

/** Browser/runtime `StudioHttp` layer talking to the same origin (or an explicit base URL). */
export function studioHttpLayer(baseUrl = '') {
  const resolveUrl = (path: string) => (baseUrl ? `${baseUrl.replace(/\/$/u, '')}${path}` : path);

  const service: StudioHttpService = {
    getJson: (path, schema) =>
      Effect.tryPromise({
        try: () =>
          globalThis.fetch(resolveUrl(path), {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
          }),
        catch: (cause) =>
          new StudioHttpError({
            status: 0,
            message: `Network error calling ${path}: ${String(cause)}`,
          }),
      }).pipe(Effect.flatMap((response) => decodeResponse(path, response, schema))),

    postJson: (path, body, schema) =>
      Effect.tryPromise({
        try: () =>
          globalThis.fetch(resolveUrl(path), {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
          }),
        catch: (cause) =>
          new StudioHttpError({
            status: 0,
            message: `Network error calling ${path}: ${String(cause)}`,
          }),
      }).pipe(Effect.flatMap((response) => decodeResponse(path, response, schema))),

    postStream: (path, body, signal) =>
      Effect.tryPromise({
        try: () =>
          globalThis.fetch(resolveUrl(path), {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            ...(signal ? { signal } : {}),
          }),
        catch: (cause) =>
          new StudioHttpError({
            status: 0,
            message: `Network error calling ${path}: ${String(cause)}`,
          }),
      }).pipe(
        Effect.flatMap((response) =>
          response.ok
            ? Effect.succeed(response)
            : Effect.tryPromise({
                try: () => response.text(),
                catch: () =>
                  new StudioHttpError({
                    status: response.status,
                    message: `Request to ${path} failed (${response.status}).`,
                  }),
              }).pipe(
                Effect.flatMap((text) =>
                  Effect.fail(
                    new StudioHttpError({
                      status: response.status,
                      message:
                        text.slice(0, 400) || `Request to ${path} failed (${response.status}).`,
                    }),
                  ),
                ),
              ),
        ),
      ),
  };

  return Layer.succeed(StudioHttp, service);
}
