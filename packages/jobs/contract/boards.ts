import type { ReadProblem } from '@repo/jobs/contract/jobs';

/**
 * The job boards that the studio reads: the three with a documented public
 * JSON API for postings. A link names a board by its host and the first part
 * of its path, and may name one posting after it. The screen and the server
 * read a link with the same function, so a link the screen takes is one the
 * server reads. The server reads only the API host of each provider, built
 * from the board name, so no link can point it at another address.
 */

export type Provider = 'greenhouse' | 'lever' | 'ashby';

/** A job board as a link names it. `eu` is a Lever board on its EU host. */
export type Board = {
  readonly provider: Provider;
  readonly name: string;
  readonly eu: boolean;
  /** The ID of one posting, when the link names one, or ''. */
  readonly postingId: string;
};

/** The name of each provider, as the screen shows it. */
export const providerNames: Record<Provider, string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
};

/** The sentence that names the supported boards, for an error and a hint. */
export const supportedBoards = 'Greenhouse, Lever or Ashby';

/** A board name starts with a letter or digit. */
const part = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;

/** A provider posting ID that stays one URL path segment. */
export function isPostingId(id: string): boolean {
  return id !== '.' && id !== '..' && /^[A-Za-z0-9._-]{1,100}$/u.test(id);
}

const hosts: Record<string, { readonly provider: Provider; readonly eu: boolean }> = {
  'boards.greenhouse.io': { provider: 'greenhouse', eu: false },
  'job-boards.greenhouse.io': { provider: 'greenhouse', eu: false },
  'jobs.lever.co': { provider: 'lever', eu: false },
  'jobs.eu.lever.co': { provider: 'lever', eu: true },
  'jobs.ashbyhq.com': { provider: 'ashby', eu: false },
};

/** The host, the path parts and the query of a link, with or without `https://`. */
function partsOf(link: string) {
  const match = /^(?:https?:\/\/)?([^/?#\s]+)(\/[^?#\s]*)?(\?[^#\s]*)?(#\S*)?$/iu.exec(link.trim());
  if (!match) {
    return null;
  }
  const host = (match[1] ?? '').toLowerCase().replace(/^www\./u, '');
  const path = (match[2] ?? '')
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return '';
      }
    });
  const query = new Map(
    (match[3] ?? '')
      .slice(1)
      .split('&')
      .filter(Boolean)
      .map((pair) => {
        const [key = '', value = ''] = pair.split('=');
        return [key, value] as const;
      }),
  );
  return { host, path, query };
}

/**
 * The board that a link names, or undefined when it is not a link to a
 * supported job board. It takes links such as `boards.greenhouse.io/<name>`,
 * `job-boards.greenhouse.io/<name>/jobs/<ID>`, `jobs.lever.co/<name>/<ID>`
 * and `jobs.ashbyhq.com/<name>/<ID>`.
 */
export function boardOf(link: string): Board | undefined {
  const parts = partsOf(link);
  const known = parts ? hosts[parts.host] : undefined;
  if (!parts || !known) {
    return undefined;
  }
  const { path, query } = parts;
  let name = path[0] ?? '';
  let postingId = '';
  if (known.provider === 'greenhouse') {
    // The embedded board names its board in the query: `/embed/job_board?for=<name>`.
    if (name === 'embed') {
      name = query.get('for') ?? '';
      postingId = query.get('token') ?? '';
    } else if (path[1] === 'jobs') {
      postingId = path[2] ?? '';
    }
  } else {
    postingId = path[1] ?? '';
  }
  if (!part.test(name) || (postingId !== '' && !isPostingId(postingId))) {
    return undefined;
  }
  return { ...known, name, postingId };
}

/** The link of a board as the studio stores it: the board page itself, over https. */
export function boardUrlOf(board: Board): string {
  switch (board.provider) {
    case 'greenhouse': {
      return `https://job-boards.greenhouse.io/${board.name}`;
    }
    case 'lever': {
      return `https://${board.eu ? 'jobs.eu.lever.co' : 'jobs.lever.co'}/${board.name}`;
    }
    case 'ashby': {
      return `https://jobs.ashbyhq.com/${board.name}`;
    }
  }
}

/** The provider link that lets Jobs read one posting, including on employer-hosted careers sites. */
export function postingUrlOf(board: Board, postingId: string): string {
  return `${boardUrlOf(board)}/${board.provider === 'greenhouse' ? 'jobs/' : ''}${encodeURIComponent(postingId)}`;
}

/** The key of one posting: its provider, its board and its ID on that board. */
export function postingKeyOf(board: Board, postingId: string): string {
  return `${board.provider}:${board.name.toLowerCase()}:${postingId}`;
}

/** Whether a posting key names a job board opening rather than a feed item. */
export const isBoardKey = (key: string) => /^(?:greenhouse|lever|ashby):/u.test(key);

/** Why a link cannot be watched, as a sentence, or undefined when it can. */
export function boardLinkProblem(link: string): string | undefined {
  if (link.trim() === '') {
    return 'Paste the link to the job board.';
  }
  return boardOf(link)
    ? undefined
    : `This is not a job board the studio can read. Paste a link to a ${supportedBoards} job board.`;
}

/** The sentence of each problem of a read, for the screen. */
export const problemSentences: Record<Exclude<ReadProblem, ''>, string> = {
  'no-answer': 'The job board did not answer.',
  gone: 'The job board link no longer exists.',
  unreadable: 'The job board sent something this studio cannot read.',
};

/** Whether a text is a web address that a job may link to: `https://` or `http://`, with a host. */
export function isWebAddress(link: string): boolean {
  return /^https?:\/\/[^\s/?#]+\.[^\s/?#]+(?:[/?#]\S*)?$/iu.test(link.trim());
}
