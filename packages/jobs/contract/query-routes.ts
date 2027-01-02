import { route } from '@repo/sync/contract/route';

export const queryJobs = route('jobs/query-jobs', {
  method: 'GET',
  path: '/studio/query/jobs',
  body: 'none',
  says: 'The owner reads a filtered page of jobs and ratings.',
});

export const queryJobFacets = route('jobs/query-job-facets', {
  method: 'GET',
  path: '/studio/query/jobs/facets',
  body: 'none',
  says: 'The owner reads the distinct places, roles, and skills behind the jobs filter pickers.',
});

export const queryJob = route('jobs/query-job', {
  method: 'GET',
  path: '/studio/query/jobs/:id',
  body: 'none',
  says: 'The owner reads one job, its posting, and its application materials.',
});

export const queryApplications = route('jobs/query-applications', {
  method: 'GET',
  path: '/studio/query/applications',
  body: 'none',
  says: 'The owner reads a filtered page of applications and their contacts.',
});

export const queryCompanies = route('jobs/query-companies', {
  method: 'GET',
  path: '/studio/query/companies',
  body: 'none',
  says: 'The owner browses a page of directory and Studio companies.',
});

export const queryCompany = route('jobs/query-company', {
  method: 'GET',
  path: '/studio/query/companies/:id',
  body: 'none',
  says: 'The owner reads a company, its contacts, and a page of its jobs.',
});

export const queryGeneralResume = route('jobs/query-general-resume', {
  method: 'GET',
  path: '/studio/query/resume/general',
  body: 'none',
  says: 'The owner reads the general resume and the counts of bank records.',
});

export const rewriteResumeLine = route('jobs/rewrite-resume-line', {
  method: 'POST',
  path: '/studio/query/resume/rewrite-line',
  body: { id: 'string', index: 'integer', expectedUpdatedAt: 'string' },
  says: 'The owner requests a draft rewrite of one saved resume line.',
});

export const queryRoutes = [
  queryJobs,
  queryJobFacets,
  queryJob,
  queryApplications,
  queryCompanies,
  queryCompany,
  queryGeneralResume,
  rewriteResumeLine,
];
