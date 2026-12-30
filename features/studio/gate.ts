/**
 * The addresses of the studio. The router of the app types its routes, so an
 * app with no `/studio` routes does not compile. The screens and the shell
 * read each address from here, so no other file builds a studio address.
 */
export const studioPaths = {
  home: '/studio',
  visitors: '/studio/visitors',
  jobs: '/studio/jobs',
  companies: '/studio/companies',
  company: (id: string) => `/studio/companies/${encodeURIComponent(id)}` as const,
  /** The watched companies and the preferences. */
  watching: '/studio/jobs/watching',
  /** The form that adds a job by hand. */
  addJob: '/studio/jobs/add',
  /** The summary of the owner's applications. */
  applications: '/studio/jobs/applications',
  bank: '/studio/bank',
  /** The owner's schools and certifications. */
  credentials: '/studio/bank/credentials',
  /** The import of a bank-import block into the bank. */
  importWork: '/studio/bank/import',
  profile: '/studio/profile',
  generalResume: '/studio/profile/resume',
  linkedin: '/studio/profile/linkedin',
  writing: '/studio/writing',
  newPost: '/studio/writing/new',
  post: (id: string) => `/studio/writing/${encodeURIComponent(id)}` as const,
  /** Jobs at one stage filter and in one order. `all` and best fit are the plain list. */
  jobsAt: (stage: string, order = 'fit') => {
    const query = [
      stage === 'all' ? '' : `stage=${stage}`,
      order === 'fit' ? '' : `order=${order}`,
    ].filter(Boolean);
    return query.length === 0 ? '/studio/jobs' : (`/studio/jobs?${query.join('&')}` as const);
  },
  job: (id: string) => `/studio/jobs/${encodeURIComponent(id)}` as const,
  project: (id: string) => `/studio/bank/${id}` as const,
  role: (id: string) => `/studio/bank/role/${id}` as const,
  /** The import of a block's projects into one role. */
  importToRole: (id: string) => `/studio/bank/import?role=${encodeURIComponent(id)}` as const,
} as const;

/** Keeps bookmarks to the original Writing screens working. */
export function legacyWritingLocation(pathname: string, search: string): string | undefined {
  const match = /^\/studio\/profile\/writing(\/[^/]+)?\/?$/u.exec(pathname);
  return match ? studioPaths.writing + (match[1] ?? '') + search : undefined;
}

/** Each address in the studio. */
export type StudioHref =
  | (typeof studioPaths)[
      | 'home'
      | 'visitors'
      | 'jobs'
      | 'companies'
      | 'watching'
      | 'addJob'
      | 'applications'
      | 'bank'
      | 'credentials'
      | 'importWork'
      | 'profile'
      | 'generalResume'
      | 'linkedin'
      | 'writing'
      | 'newPost']
  | ReturnType<
      (typeof studioPaths)[
        | 'jobsAt'
        | 'job'
        | 'company'
        | 'project'
        | 'role'
        | 'importToRole'
        | 'post']
    >;
