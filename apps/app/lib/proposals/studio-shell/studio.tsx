import type { Href } from 'one';
import type { ReactNode } from 'react';
import { createContext, use } from 'react';

import { useStudio } from '@/lib/proposals/app-shell-chat';
import type { Studio } from '@/lib/proposals/app-shell-chat';

/**
 * The state of the studio shell: one Home chat, and what it added to the
 * sample information. Each tab reads the same state, so a message sent from
 * Jobs shows in the Home chat.
 */
const StudioContext = createContext<Studio | null>(null);

export function StudioProvider({ children }: { readonly children: ReactNode }) {
  const studio = useStudio({ seeded: true });
  return <StudioContext value={studio}>{children}</StudioContext>;
}

export function useStudioShell(): Studio {
  const studio = use(StudioContext);
  if (!studio) {
    throw new Error('Render the studio shell screens inside StudioProvider.');
  }
  return studio;
}

/**
 * The address of each screen. Adoption moves the route folder, and changes
 * the prefix here. The public page is not a studio screen: a link to it
 * leaves the shell.
 */
export const paths = {
  home: '/proposals/app-shell',
  jobs: '/proposals/app-shell/jobs',
  bank: '/proposals/app-shell/bank',
  profile: '/proposals/app-shell/profile',
  publicPage: '/proposals/public-page',
  job: (id: string): Href => `/proposals/app-shell/jobs/${id}`,
  resume: (id: string): Href => `/proposals/app-shell/jobs/${id}/resume`,
  project: (id: string): Href => `/proposals/app-shell/bank/${id}`,
} as const satisfies Record<string, Href | ((id: string) => Href)>;
