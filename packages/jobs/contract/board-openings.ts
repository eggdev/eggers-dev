import { list, shape } from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';

const openingFields = {
  id: 'string',
  title: 'string',
  place: 'string',
  department: 'string',
  workplace: 'string',
  postedAt: 'string',
  url: 'string',
} as const;

export const boardOpeningsFields = {
  openings: list(shape(openingFields)),
  checkedAt: 'string',
} as const;

export type BoardOpenings = TypeOf<typeof boardOpeningsFields>;
export type BoardOpening = TypeOf<typeof openingFields>;
