import type { ReadProblem } from '@repo/jobs/contract/jobs';

/**
 * The job boards that the studio reads through public JSON endpoints.
 * A link names a board by its host and path, and may name one posting.
 * The screen and the server
 * read a link with the same function, so a link the screen takes is one the
 * server reads. The server reads only the API host of each provider, built
 * from the board name, so no link can point it at another address.
 */

export type Provider = 'greenhouse' | 'lever' | 'ashby' | 'workday';

/** A job board as a link names it. `eu` is a Lever board on its EU host. */
export type Board = {
  readonly provider: Provider;
  /** Workday names include the tenant, region and site as `tenant.wdN.site`. */
  readonly name: string;
  readonly eu: boolean;
  /** The ID of one posting, its path on Workday, or '' for a board link. */
  readonly postingId: string;
};

/** The name of each provider, as the screen shows it. */
export const providerNames: globalThis.Record<Provider, string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  workday: 'Workday',
};

/** The sentence that names the supported boards, for an error and a hint. */
export const supportedBoards = 'Greenhouse, Lever, Ashby or Workday';

/** A board name starts with a letter or digit. */
const part = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
const workdayHost = /^([a-z0-9][a-z0-9-]{0,62})\.(wd\d{1,3})\.myworkdayjobs\.com$/iu;
const locale = /^[a-z]{2}(?:-[a-z]{2})?$/iu;

function decodedSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    // A malformed escape cannot name a board or posting segment.
    return '';
  }
}

/** The Workday host and site encoded in a board name, checked before building URLs. */
export function workdaySiteOf(name: string) {
  const [tenant = '', region = '', ...siteParts] = name.split('.');
  const host = `${tenant}.${region}.myworkdayjobs.com`.toLowerCase();
  const site = siteParts.join('.');
  return workdayHost.test(host) && part.test(site)
    ? { tenant: tenant.toLowerCase(), host, site }
    : undefined;
}

/** The canonical path for a Workday posting, safe to append to its public or API URL. */
export function workdayPostingPathOf(path: string): string | undefined {
  if (path.length > 300 || /[?#]/u.test(path)) {
    return undefined;
  }
  const [root, kind, ...rest] = path.replace(/\/$/u, '').split('/');
  if (
    root !== '' ||
    !(
      (kind === 'job' && rest.length === 2) ||
      (kind === 'details' && (rest.length === 1 || rest.length === 2))
    )
  ) {
    return undefined;
  }
  const segments = rest.map(decodedSegment);
  if (
    segments.some(
      (segment) =>
        segment === '' ||
        segment === '.' ||
        segment.includes('..') ||
        /[/\\%\p{Cc}\p{Cs}]/u.test(segment),
    )
  ) {
    return undefined;
  }
  const canonical = `/${kind}/${segments.map(encodeURIComponent).join('/')}`;
  return canonical.length <= 300 ? canonical : undefined;
}

/** A provider posting ID that stays one URL path segment. */
export function isPostingId(id: string): boolean {
  return id !== '.' && id !== '..' && /^[A-Za-z0-9._-]{1,100}$/u.test(id);
}

const hosts: globalThis.Record<string, { readonly provider: Provider; readonly eu: boolean }> = {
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
  const host = (match[1] ?? '').toLowerCase();
  const path = match[2] ?? '';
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

function workdayBoardOf(tenant: string, region: string, path: string): Board | undefined {
  const segments = path.slice(1).replace(/\/$/u, '').split('/');
  const [first = '', second = ''] = segments;
  // A two-letter site can also have a direct posting link, such as /IT/job/….
  const directPosting =
    (second === 'job' || second === 'details') &&
    workdayPostingPathOf(`/${segments.slice(1).join('/')}`) !== undefined;
  const siteIndex = locale.test(first) && segments.length > 1 && !directPosting ? 1 : 0;
  const site = decodedSegment(segments[siteIndex] ?? '');
  if (!part.test(site)) {
    return undefined;
  }
  const suffix = segments.slice(siteIndex + 1);
  const postingId = suffix.length === 0 ? '' : workdayPostingPathOf(`/${suffix.join('/')}`);
  return postingId === undefined
    ? undefined
    : { provider: 'workday', name: `${tenant}.${region}.${site}`, eu: false, postingId };
}

/**
 * The board that a link names, or undefined when it is not a link to a
 * supported job board. It takes links such as `boards.greenhouse.io/<name>`,
 * `job-boards.greenhouse.io/<name>/jobs/<ID>`, `jobs.lever.co/<name>/<ID>`
 * `jobs.ashbyhq.com/<name>/<ID>` and `<tenant>.wd<N>.myworkdayjobs.com/<site>`.
 */
export function boardOf(link: string): Board | undefined {
  const parts = partsOf(link);
  if (!parts) {
    return undefined;
  }
  const workday = workdayHost.exec(parts.host);
  if (workday?.[1] && workday[2]) {
    return workdayBoardOf(workday[1], workday[2], parts.path);
  }
  const known = hosts[parts.host.replace(/^www\./u, '')];
  if (!known) {
    return undefined;
  }
  const path = parts.path.split('/').filter(Boolean).map(decodedSegment);
  const { query } = parts;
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

const boardUrls: Readonly<globalThis.Record<Board['provider'], (board: Board) => string>> = {
  greenhouse: (board) => `https://job-boards.greenhouse.io/${board.name}`,
  lever: (board) => `https://${board.eu ? 'jobs.eu.lever.co' : 'jobs.lever.co'}/${board.name}`,
  ashby: (board) => `https://jobs.ashbyhq.com/${board.name}`,
  workday: (board) => {
    const site = workdaySiteOf(board.name);
    return site ? `https://${site.host}/${site.site}` : '';
  },
};

/** The link of a board as the studio stores it: the board page itself, over https. */
export function boardUrlOf(board: Board): string {
  return boardUrls[board.provider](board);
}

/** The provider link that lets Jobs read one posting, including on employer-hosted careers sites. */
export function postingUrlOf(board: Board, postingId: string): string {
  if (board.provider === 'workday') {
    const base = boardUrlOf(board);
    const path = workdayPostingPathOf(postingId);
    return base && path ? `${base}${path}` : '';
  }
  return `${boardUrlOf(board)}/${board.provider === 'greenhouse' ? 'jobs/' : ''}${encodeURIComponent(postingId)}`;
}

/** The key of one posting: its provider, its board and its ID on that board. */
export function postingKeyOf(board: Board, postingId: string): string {
  const name = board.provider === 'workday' ? board.name : board.name.toLowerCase();
  return `${board.provider}:${name}:${postingId}`;
}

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
export const problemSentences: globalThis.Record<Exclude<ReadProblem, ''>, string> = {
  'no-answer': 'The job board did not answer.',
  gone: 'The job board link no longer exists.',
  unreadable: 'The job board sent something this studio cannot read.',
};

/** Whether a text is a web address that a job may link to: `https://` or `http://`, with a host. */
export function isWebAddress(link: string): boolean {
  return /^https?:\/\/[^\s/?#]+\.[^\s/?#]+(?:[/?#]\S*)?$/iu.test(link.trim());
}
