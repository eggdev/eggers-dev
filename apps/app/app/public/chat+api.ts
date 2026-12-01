import { forwardQuestion, readChatStatus } from '@/lib/public-page/read-public';

/**
 * `/public/chat`: the public chat. `POST` passes a visitor's question on. `GET`
 * says whether the model has a key, for the studio, which has no loader.
 *
 * `POST`: the public chat. The server of the page passes the
 * visitor's question on to the API, which answers from the public bank, and
 * streams the answer back. See
 * docs/contributing/architecture/visitor-asks-a-question.md.
 */
export function POST(request: Request) {
  return forwardQuestion(request);
}

export async function GET(request: Request) {
  return Response.json(
    { connected: await readChatStatus(request) },
    { headers: { 'cache-control': 'no-store' } },
  );
}
