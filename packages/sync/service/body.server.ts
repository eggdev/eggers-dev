import { Effect, Stream } from 'effect';
import type { HttpServerRequest } from 'effect/http';

/** The most bytes of one request body to a route, such as a chat question with its turns or one MCP call. */
export const maxBodyBytes = 64 * 1024;

/** A body past the limit: the route answers 413 before it parses anything. */
class TooLarge {
  readonly _tag = 'TooLarge';
}

/**
 * The text of a request body, or `too-large` when it is past the limit. A
 * declared length past it is refused before a byte is read. A body with no
 * declared length, such as a chunked one, is read only up to the limit.
 * A body that cannot be read is empty text, which no route takes.
 */
export function boundedText(
  request: HttpServerRequest.HttpServerRequest,
): Effect.Effect<string | 'too-large'> {
  if (Number(request.headers['content-length'] ?? 0) > maxBodyBytes) {
    return Effect.succeed('too-large');
  }
  return Effect.suspend(() => {
    const decoder = new TextDecoder();
    let text = '';
    let total = 0;
    return request.stream.pipe(
      Stream.runForEach((chunk) => {
        total += chunk.byteLength;
        if (total > maxBodyBytes) {
          return Effect.fail(new TooLarge());
        }
        text += decoder.decode(chunk, { stream: true });
        return Effect.void;
      }),
      Effect.result,
      Effect.map((read) => {
        if (read._tag === 'Success') {
          return text + decoder.decode();
        }
        return read.failure instanceof TooLarge ? 'too-large' : '';
      }),
    );
  });
}
