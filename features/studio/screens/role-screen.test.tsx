import { expect, test } from 'bun:test';

import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { RoleScreen } from '@features/studio/screens/role-screen';
import type { Role } from '@repo/bank/contract/bank';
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
const role: Role = {
  id: 'r1',
  employer: 'Ledgerline',
  title: 'Engineer',
  start: '2021-01',
  end: '',
  website: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};

const render = (stored: Role) =>
  renderWarm(
    () => (
      <StudioRouterProvider router={router}>
        <RoleScreen id={stored.id} />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: { Role: [stored] }, groups: ['org:org-test'] }),
    bankClient.localChanges,
    bankClient.contract,
  );

test('a job shows the switch off, and every field of an employer', () => {
  const html = render(role);
  expect(html).toContain('Side project');
  for (const label of [
    'Employer',
    'Legal name',
    'Title',
    'Standard title',
    'Location',
    'On resumes',
  ]) {
    expect(html).toContain(`>${label}<`);
  }
  for (const option of [
    'Automatic',
    'Primary (4–5 bullets)',
    'Concurrent (3–4 bullets)',
    'Earlier (1 bullet)',
    'Leave off resumes',
  ]) {
    expect(html).toContain(option);
  }
  expect(html).toContain('I work here now');
  expect(html).toContain('No industry-standard title');
});

test('a side project names its fields as one, and hides the fields only an employer has', () => {
  const html = render({ ...role, kind: 'side', employer: 'Basketball', title: 'Creator' });
  for (const label of ['Name', 'Your part', 'Website']) {
    expect(html).toContain(`>${label}<`);
  }
  for (const label of ['Employer', 'Legal name', 'Standard title', 'Location', 'On resumes']) {
    expect(html).not.toContain(`>${label}<`);
  }
  expect(html).toContain('I still work on it');
  expect(html).toContain('Delete side project');
  // The coach asks a side project for no standard title.
  expect(html).not.toContain('No industry-standard title');
});

test('a side project shows and links its whole link, path and query', () => {
  const link = 'https://apps.apple.com/us/app/orbit/id123456?l=en';
  const html = render({ ...role, kind: 'side', employer: 'Orbit', website: link });
  expect(html).toContain(`value="${link.replaceAll('&', '&amp;')}"`);
  expect(html).toContain('apps.apple.com/us/app/orbit/id123456?l=en');
  expect(html).toContain('Its public link');
});
