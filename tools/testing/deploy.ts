import { expect } from 'bun:test';

import type * as FakeRun from '@tools/github/fake-run';
import type { Result } from '@tools/github/stack';
import { useStateHome } from '@tools/testing/state-home';

/** The `deploy` statuses that the run posted, as `<sha> <state>`. */
const statuses = (gh: ReturnType<typeof FakeRun.fake>) =>
  gh.calls
    .filter((c) => c.startsWith('gh api --method POST repos/acme/shop/statuses/'))
    .map((c) => {
      const [, sha] = /statuses\/(\w+)/u.exec(c) ?? [];
      const [, state] = /state=(\w+)/u.exec(c) ?? [];
      expect(c).toContain('context=deploy');
      return `${sha} ${state}`;
    });

export function useDeploy() {
  const root = useStateHome();
  const configured = 'deploy:\n  command: [bun, ship]\n  url: https://x.test\n';

  /**
   * The repository and default branch that `gh` sees from the checkout, and git:
   * abc1234 is the tip of origin/main, and its clutch.yaml is `yaml`.
   */
  const answers = (yaml: string | null = configured): [string, Partial<Result>][] => [
    ['gh repo view --json nameWithOwner', { out: 'acme/shop\n' }],
    ['gh repo view --json defaultBranchRef', { out: 'main\n' }],
    [`git -C ${root()} show`, yaml === null ? { ok: false, err: 'no clutch.yaml' } : { out: yaml }],
    ['git -C', { out: 'abc1234\n' }],
    ['gh issue list', { out: '[]' }],
    ['gh issue create', { out: 'https://github.com/acme/shop/issues/9\n' }],
  ];

  return { root, configured, answers, statuses };
}
