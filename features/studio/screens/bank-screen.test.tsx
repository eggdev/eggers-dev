import { expect, test } from 'bun:test';

import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { BankScreen } from '@features/studio/screens/bank-screen';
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

const at = '2026-11-30T12:00:00.000Z';
const role = {
  id: 'r1',
  employer: 'Ledgerline',
  title: 'Engineer',
  start: '',
  end: '',
  website: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};

test('the bank screen paints from a warm pool with no request', () => {
  const html = renderWarm(
    () => (
      <StudioRouterProvider router={router}>
        <BankScreen />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: { Role: [role] }, groups: ['org:org-test'] }),
    bankClient.localChanges,
    bankClient.contract,
  );
  expect(html).toContain('Ledgerline');
  // With no side project yet, its group shows only its heading.
  expect(html).toContain('Side projects');
  expect(html).toContain('None yet. Add your own work, such as an app you built.');
});

test('side projects show in their own group, apart from the roles and from the projects of no employer', () => {
  const html = renderWarm(
    () => (
      <StudioRouterProvider router={router}>
        <BankScreen />
      </StudioRouterProvider>
    ),
    poolState({
      lastSyncId: 1,
      tables: {
        Role: [role, { ...role, id: 's1', kind: 'side', employer: 'Basketball', title: 'Creator' }],
        Project: [
          {
            id: 'p1',
            roleId: 's1',
            name: 'Shot tracker',
            context: '',
            action: '',
            result: '',
            learning: '',
            private: false,
            createdAt: at,
            updatedAt: at,
          },
          {
            id: 'p2',
            roleId: '',
            name: 'Garden sensor',
            context: '',
            action: '',
            result: '',
            learning: '',
            private: false,
            createdAt: at,
            updatedAt: at,
          },
        ],
      },
      groups: ['org:org-test'],
    }),
    bankClient.localChanges,
    bankClient.contract,
  );
  const order = [
    'Ledgerline',
    'Side projects',
    'Basketball',
    'Shot tracker',
    'No employer',
    'Garden sensor',
  ];
  const positions = order.map((text) => html.indexOf(text));
  expect(positions.every((index) => index >= 0)).toBe(true);
  expect(positions).toEqual(positions.toSorted((a, b) => a - b));
  expect(html).toContain('1 role, 1 side project, 2 projects');
});
