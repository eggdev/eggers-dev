/**
 * The addresses of the studio. The router of the app types its routes, so an
 * app with no `/studio` routes does not compile. The screens and the shell
 * read each address from here, so no other file builds a studio address.
 */
export const studioPaths = {
  home: '/studio',
  jobs: '/studio/jobs',
  bank: '/studio/bank',
  profile: '/studio/profile',
  /** Jobs at one stage. `all` is the plain list. */
  jobsAt: (stage: string) =>
    stage === 'all' ? '/studio/jobs' : (`/studio/jobs?stage=${stage}` as const),
  job: (id: string) => `/studio/jobs/${id}` as const,
  resume: (id: string) => `/studio/jobs/${id}/resume` as const,
  project: (id: string) => `/studio/bank/${id}` as const,
  role: (id: string) => `/studio/bank/role/${id}` as const,
} as const;

/** Each address in the studio. */
export type StudioHref =
  | (typeof studioPaths)['home' | 'jobs' | 'bank' | 'profile']
  | ReturnType<(typeof studioPaths)['jobsAt' | 'job' | 'resume' | 'project' | 'role']>;

/**
 * The one way into the studio, at Home. The studio needs nothing before its
 * first screen: its source loads with the shell.
 * See docs/principles/one-gate-per-feature.md.
 */
export function openStudio(navigate: (href: StudioHref) => void) {
  navigate(studioPaths.home);
}
