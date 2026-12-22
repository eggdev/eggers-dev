import * as ContractFields from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';
import { route } from '@repo/sync/contract/route';

/**
 * The import of `tools/bank-import.ts`. Only the Cloudflare Access service
 * token that the API names in `ACCESS_BANK_IMPORT_CLIENT_ID` may call it.
 * `text` is a block, bare or in its fence. `roleId` imports onto that role,
 * as the screen's `?role=` does. `dryRun` writes nothing.
 */
export const importBankBlock = route('bank/import-block', {
  method: 'POST',
  path: '/studio/bank-import',
  body: { text: 'string', roleId: 'string?', dryRun: 'boolean?' },
  says: "An agent on the owner's machine imports a bank-import block, as the import screen does.",
});

/** One validated GitHub repository slug, safe to interpolate into fixed `api.github.com` paths. */
export type GithubRepoRef = {
  readonly owner: string;
  readonly repo: string;
};

const ownerPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/u;
const repoPattern = /^[A-Za-z0-9._-]{1,100}$/u;
const githubHosts = new Set(['github.com', 'www.github.com']);

/** Validates an owner/repo pair and strips a trailing `.git` suffix when present. */
function validatedSlug(ownerRaw: string, repoRaw: string): GithubRepoRef | undefined {
  const owner = ownerRaw.trim();
  const repo = repoRaw.trim().replace(/\.git$/iu, '');
  if (repo === '' || repo === '.' || repo === '..') {
    return undefined;
  }
  if (!ownerPattern.test(owner) || !repoPattern.test(repo)) {
    return undefined;
  }
  return { owner, repo };
}

/**
 * Parses a GitHub repository reference (`owner/repo`, `github.com/owner/repo`,
 * or `https://github.com/owner/repo[/tree/...]`). Rejects any non-GitHub host,
 * traversal segments or invalid slugs.
 */
export function parseGithubRepo(input: string): GithubRepoRef | undefined {
  const trimmed = input.trim();
  if (trimmed === '' || trimmed.length > 500 || /\s/u.test(trimmed)) {
    return undefined;
  }
  if (/^https?:\/\//iu.test(trimmed) || /^(?:www\.)?github\.com\//iu.test(trimmed)) {
    const candidate = /^https?:\/\//iu.test(trimmed) ? trimmed : `https://${trimmed}`;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      return undefined;
    }
    if (!githubHosts.has(parsed.hostname.toLowerCase())) {
      return undefined;
    }
    if (parsed.username !== '' || parsed.password !== '') {
      return undefined;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) {
      return undefined;
    }
    return validatedSlug(segments[0] ?? '', segments[1] ?? '');
  }
  const parts = trimmed.replaceAll(/^\/+|\/+$/gu, '').split('/');
  if (parts.length !== 2) {
    return undefined;
  }
  return validatedSlug(parts[0] ?? '', parts[1] ?? '');
}

/** Summary stats of one GitHub mining run, shown above the preview. */
export const mineGithubSummaryFields = {
  private: 'boolean',
  defaultBranch: 'string',
  filesScanned: 'number',
  treeTruncated: 'boolean',
  commitsScanned: 'number',
  authorCommits: 'number',
  projectsFound: 'number',
  factsFound: 'number',
} as const;

/** The response body of `POST /studio/bank-mine`. */
export const mineGithubResultFields = {
  text: 'string',
  repo: 'string',
  summary: ContractFields.shape(mineGithubSummaryFields),
} as const;

export type MineGithubResult = TypeOf<typeof mineGithubResultFields>;

/**
 * Mines one GitHub repository into a valid `bank-import` v1 block on demand.
 * Only the signed-in owner may call it; nothing is written to the bank until
 * the owner reviews the preview and clicks Add.
 */
export const mineGithubRepo = route('bank/mine-github', {
  method: 'POST',
  path: '/studio/bank-mine',
  body: { repo: 'string', author: 'string?' },
  says: 'The owner mines a GitHub repository into a bank-import block on the import screen.',
});
