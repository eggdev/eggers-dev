import { describe, expect, test } from 'bun:test';

import * as AskPublicChat from '@/lib/public-page/ask-public-chat';

function streamOf(chunks: ReadonlyArray<string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe('public chat NDJSON stream reader', () => {
  test('reassembles split lines and reports known end', async () => {
    const seen: string[] = [];
    const end = await AskPublicChat.readAnswer(
      streamOf([
        '{"type":"text","text":"Hel',
        'lo "}\n{"type":"text","text":"world"}\n{"type":"done","known":true}\n',
      ]),
      (text) => seen.push(text),
    );
    expect(seen.join('')).toBe('Hello world');
    expect(end).toEqual({ known: true });
  });

  test('reports unknown and failed events', async () => {
    const unknown = await AskPublicChat.readAnswer(
      streamOf(['{"type":"done","known":false}\n']),
      () => null,
    );
    expect(unknown).toEqual({ known: false });

    const failed = await AskPublicChat.readAnswer(
      streamOf(['{"type":"failed","reason":"Limit reached."}\n']),
      () => null,
    );
    expect(failed).toEqual({ failed: 'Limit reached.' });
  });

  test('delivers final events without a newline, including failure text', async () => {
    expect(
      await AskPublicChat.readAnswer(streamOf(['{"type":"do', 'ne","known":true}']), () => null),
    ).toEqual({
      known: true,
    });
    expect(
      await AskPublicChat.readAnswer(
        streamOf(['{"type":"failed","reason":"Réponse indisponible."}']),
        () => null,
      ),
    ).toEqual({ failed: 'Réponse indisponible.' });
    const text: string[] = [];
    const end = await AskPublicChat.readAnswer(
      streamOf(['{"type":"text","text":"Fin"}']),
      (piece) => text.push(piece),
    );
    expect(text).toEqual(['Fin']);
    expect(end).toHaveProperty('failed');
  });

  test('reports cut-off streams gracefully', async () => {
    const end = await AskPublicChat.readAnswer(
      streamOf(['{"type":"text","text":"partial"}\n']),
      () => null,
    );
    expect('failed' in end).toBe(true);
  });
});
