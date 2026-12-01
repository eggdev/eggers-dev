import { expect, test } from 'bun:test';

import { readAnswer } from '@/lib/public-page/ask-public-chat';

/** A stream that sends each chunk as it is, so a line can split across two chunks. */
function streamOf(...chunks: ReadonlyArray<string>) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

test('the answer hands on each piece of text, even a line split across chunks, then ends known', async () => {
  const pieces: Array<string> = [];
  const end = await readAnswer(
    streamOf(
      '{"type":"text","text":"I led "}\n{"type":"te',
      'xt","text":"the move."}\n',
      '{"type":"done","known":true}\n',
    ),
    (piece) => pieces.push(piece),
  );
  expect(pieces).toEqual(['I led ', 'the move.']);
  expect(end).toEqual({ known: true });
});

test('a failure line ends with its reason, and a stream that stops early says so', async () => {
  expect(
    await readAnswer(streamOf('{"type":"failed","reason":"The AI declined."}\n'), () => {}),
  ).toEqual({ failed: 'The AI declined.' });
  expect(await readAnswer(streamOf('{"type":"text","text":"I le'), () => {})).toEqual({
    failed: 'The answer stopped before its end. Try again.',
  });
});

test('a line that is not an event is skipped, and an unknown answer ends with known false', async () => {
  const pieces: Array<string> = [];
  const end = await readAnswer(
    streamOf(
      'not json\n{"type":"text","text":7}\n{"type":"text","text":"I have not shared that."}\n{"type":"done","known":false}\n',
    ),
    (piece) => pieces.push(piece),
  );
  expect(pieces).toEqual(['I have not shared that.']);
  expect(end).toEqual({ known: false });
});
