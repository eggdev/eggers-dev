import { list, shape } from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';
import { route } from '@repo/sync/contract/route';

const bullets = list('string');

/** The text and section labels a visitor's PDF needs, without any record metadata. */
export const publicResumeFields = {
  name: 'string',
  contact: list('string'),
  summary: list('string'),
  experience: list(shape({ title: 'string', detail: 'string', bullets })),
  projects: list(shape({ name: 'string', detail: 'string', bullets })),
  education: list(shape({ school: 'string', detail: 'string' })),
  certifications: list('string'),
  skills: list(shape({ label: 'string', names: list('string') })),
} as const;
export type PublicResume = TypeOf<typeof publicResumeFields>;

export const readPublicResume = route('jobs/read-public-resume', {
  method: 'GET',
  path: '/public/resume',
  body: 'none',
  says: 'A visitor reads the general resume grounded in the current public bank.',
});
