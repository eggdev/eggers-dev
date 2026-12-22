import * as Fields from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';
import { route } from '@repo/sync/contract/route';

const bullets = Fields.list('string');

/** The text and section labels a visitor's PDF needs, without any record metadata. */
export const publicResumeFields = {
  name: 'string',
  contact: Fields.list('string'),
  summary: Fields.list('string'),
  experience: Fields.list(Fields.shape({ title: 'string', detail: 'string', bullets })),
  projects: Fields.list(Fields.shape({ name: 'string', detail: 'string', bullets })),
  education: Fields.list(Fields.shape({ school: 'string', detail: 'string' })),
  certifications: Fields.list('string'),
  skills: Fields.list(Fields.shape({ label: 'string', names: Fields.list('string') })),
} as const;
export type PublicResume = TypeOf<typeof publicResumeFields>;

export const readPublicResume = route('jobs/read-public-resume', {
  method: 'GET',
  path: '/public/resume',
  body: 'none',
  says: 'A visitor reads the general resume grounded in the current public bank.',
});
