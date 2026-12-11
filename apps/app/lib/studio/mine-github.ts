import { mineGithubRepo as route, mineGithubResultFields } from '@repo/bank/contract/import-route';
import type { MineGithubResult } from '@repo/bank/contract/import-route';
import { matches } from '@repo/sync/contract/fields';

import { socketHeaders, studioApiPath } from '@/lib/server';
import { refreshModelSpend } from '@/lib/studio/ask-studio-chat';

export type MineGithubReply =
  | { readonly ok: true; readonly result: MineGithubResult }
  | { readonly ok: false; readonly reason: string };

const unreachable = 'The GitHub miner could not be reached. Check the connection and try again.';

/**
 * Mines a GitHub repository through `POST /studio/bank-mine` using the Studio's
 * own origin and Cloudflare Access owner session. Never rejects: failures
 * return a plain owner-facing reason.
 */
export async function mineGithubRepo(
  repo: string,
  author: string,
  signal?: AbortSignal,
): Promise<MineGithubReply> {
  try {
    const response = await fetch(studioApiPath(route.path), {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...socketHeaders(),
      },
      body: JSON.stringify(author.trim() === '' ? { repo } : { repo, author: author.trim() }),
    });
    void refreshModelSpend();
    const body: unknown = await response.json();
    if (response.ok && matches(mineGithubResultFields, body)) {
      return { ok: true, result: body };
    }
    const reason: unknown =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'reason') : undefined;
    return {
      ok: false,
      reason: typeof reason === 'string' && reason !== '' ? reason : unreachable,
    };
  } catch {
    return { ok: false, reason: unreachable };
  }
}
