import type { Board } from '@repo/jobs/contract/boards';

/*
 * The addresses of the public posting APIs that the server reads, each built
 * from a board name on the fixed host of its provider, so no link can point
 * the server at another address. `postings.ts` reads what they answer.
 */

const boardApiBuilders: Readonly<
  globalThis.Record<Board['provider'], (board: Board, name: string) => string>
> = {
  greenhouse: (_board, name) =>
    `https://boards-api.greenhouse.io/v1/boards/${name}/jobs?content=true&pay_transparency=true`,
  lever: (board, name) =>
    `https://${board.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${name}?mode=json`,
  ashby: (_board, name) =>
    `https://api.ashbyhq.com/posting-api/job-board/${name}?includeCompensation=true`,
};

/** The address of the public API that lists the postings of a board. Only these hosts are read. */
export function boardApiUrl(board: Board): string {
  return boardApiBuilders[board.provider](board, encodeURIComponent(board.name));
}

const postingApiBuilders: Readonly<
  globalThis.Record<Board['provider'], (board: Board, name: string, id: string) => string>
> = {
  greenhouse: (_board, name, id) =>
    `https://boards-api.greenhouse.io/v1/boards/${name}/jobs/${id}?pay_transparency=true`,
  lever: (board, name, id) =>
    `https://${board.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${name}/${id}?mode=json`,
  ashby: (board) => boardApiUrl(board),
};

/** The address of the public API that gives the one posting a link names. */
export function postingApiUrl(board: Board): string {
  return postingApiBuilders[board.provider](
    board,
    encodeURIComponent(board.name),
    encodeURIComponent(board.postingId),
  );
}
