import type { GithubRepoRef } from '@repo/bank/contract/import-route';
import * as GithubSourceModule from '@repo/bank/service/github-source';
import type { GithubEvidence } from '@repo/bank/service/github-source';
import * as GithubProblems from '@repo/bank/types/github-unread';
import { Effect, Layer } from 'effect';

/** Scripted GitHub source for tests: answers from an in-memory map, never calls the network. */
export type FakeGithubEntry = GithubEvidence | GithubProblems.GithubUnread;

export type FakeGithubSource = {
  readonly seen: { readonly repo: GithubRepoRef; readonly author: string }[];
  readonly set: (fullName: string, entry: FakeGithubEntry) => void;
  readonly layer: Layer.Layer<GithubSourceModule.GithubSource>;
};

/** Builds a scripted `GithubSource` test double keyed by lowercase `owner/repo`. */
export function fakeGithubSource(
  entries: Readonly<globalThis.Record<string, FakeGithubEntry>> = {},
  configured = true,
): FakeGithubSource {
  const map = new Map<string, FakeGithubEntry>(
    Object.entries(entries).map(([key, value]) => [key.toLowerCase(), value]),
  );
  const seen: { readonly repo: GithubRepoRef; readonly author: string }[] = [];
  return {
    seen,
    set: (fullName, entry) => {
      map.set(fullName.toLowerCase(), entry);
    },
    layer: Layer.succeed(GithubSourceModule.GithubSource)({
      configured,
      collect: (repo, author = '') => {
        seen.push({ repo, author });
        const found = map.get(`${repo.owner}/${repo.repo}`.toLowerCase());
        if (!found) {
          return Effect.fail(
            new GithubProblems.GithubUnread({
              problem: 'not-found',
              detail: `No fake repository registered for ${repo.owner}/${repo.repo}.`,
            }),
          );
        }
        return found instanceof GithubProblems.GithubUnread
          ? Effect.fail(found)
          : Effect.succeed(found);
      },
    }),
  };
}

/** Default empty `GithubSource` layer for tests that do not exercise GitHub mining. */
export const GithubSourceTest = (source = fakeGithubSource()) => source.layer;
