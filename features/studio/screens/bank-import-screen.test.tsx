import { expect, test } from 'bun:test';

import { forgetImports, keepDraft } from '@features/studio/components/import-memory';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { BankImportScreen } from '@features/studio/screens/bank-import-screen';
import { bankClient } from '@repo/bank/runtime/client';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderWarm } from '@repo/sync/testing/render-warm';

/** A router that renders each screen and link as its content, as a test needs no navigation. */
const router: StudioRouter = {
  Link: ({ children }) => children,
  navigate: () => {},
  OnLeave: () => null,
  ExternalLink: ({ children }) => children,
  publicPage: '/',
  PlaceScreen: ({ title, children }) => (
    <>
      <h1>{title}</h1>
      {children}
    </>
  ),
};

/** The import screen for `roleId` on a warm pool with no role. */
const renderFor = (roleId: string) =>
  renderWarm(
    () => (
      <StudioRouterProvider router={router}>
        <BankImportScreen roleId={roleId} />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: {}, groups: ['org:org-test'] }),
    bankClient.localChanges,
    bankClient.contract,
  );

test('text pasted for a role that is gone opens as an import into the bank, with a note', () => {
  forgetImports();
  keepDraft('gone-role', '{"version": 1, "source": "kept-text"}');
  const html = renderFor('gone-role');
  expect(html).toContain('Import work');
  expect(html).toContain('kept-text');
  expect(html).toContain('The role you pasted this for is no longer in your bank');
  expect(html).not.toContain('This role is not in your bank');
  forgetImports();
});

test('a role that is gone with no text pasted for it says the role is not found', () => {
  forgetImports();
  const html = renderFor('gone-role');
  expect(html).toContain('This role is not in your bank');
});

test('the import screen renders the GitHub mining form when onMine is wired', () => {
  forgetImports();
  const html = renderWarm(
    () => (
      <StudioRouterProvider router={router}>
        <BankImportScreen
          onMine={() => Promise.resolve({ ok: false, reason: 'unused in initial render' })}
        />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: {}, groups: ['org:org-test'] }),
    bankClient.localChanges,
    bankClient.contract,
  );
  expect(html).toContain('Mine from GitHub');
  expect(html).toContain('GitHub repository');
  expect(html).toContain('Mine repository');
});
