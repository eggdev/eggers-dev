import type { Board } from '@repo/jobs/contract/boards';

/*
 * The addresses of the public posting APIs that the server reads, each built
 * from a board name on the fixed host of its provider, so no link can point
 * the server at another address. `postings.ts` reads what they answer.
 */

/** The address of the public API that lists the postings of a board. Only these hosts are read. */
export function boardApiUrl(board: Board): string {
  const name = encodeURIComponent(board.name);
  switch (board.provider) {
    case 'greenhouse': {
      return `https://boards-api.greenhouse.io/v1/boards/${name}/jobs?content=true&pay_transparency=true`;
    }
    case 'lever': {
      return `https://${board.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${name}?mode=json`;
    }
    case 'ashby': {
      return `https://api.ashbyhq.com/posting-api/job-board/${name}?includeCompensation=true`;
    }
  }
}

/** The address of the public API that gives the one posting a link names. */
export function postingApiUrl(board: Board): string {
  const name = encodeURIComponent(board.name);
  const id = encodeURIComponent(board.postingId);
  switch (board.provider) {
    case 'greenhouse': {
      return `https://boards-api.greenhouse.io/v1/boards/${name}/jobs/${id}?pay_transparency=true`;
    }
    case 'lever': {
      return `https://${board.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${name}/${id}?mode=json`;
    }
    case 'ashby': {
      return boardApiUrl(board);
    }
  }
}
