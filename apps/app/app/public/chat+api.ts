import { forwardQuestion } from '@/lib/public-page/read-public';

/**
 * `POST /public/chat`: the public chat. The server of the page passes the
 * visitor's question on to the API, which answers from the public bank, and
 * streams the answer back. See
 * docs/contributing/architecture/visitor-asks-a-question.md.
 */
export function POST(request: Request) {
  return forwardQuestion(request);
}
