import * as Command from '@repo/sync/contract/command';
import * as Define from '@repo/sync/contract/define';
import * as Groups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import * as Records from '@repo/sync/contract/record';
import { route } from '@repo/sync/contract/route';

/** Public archive and homepage rows. Dates use ISO 8601. */
export type PublishedPostSummary = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly publishedAt: string;
  readonly updatedAt: string;
  readonly showInSearch: boolean;
};

type PostContent = {
  readonly body: string;
  readonly searchTitle: string;
  readonly searchDescription: string;
  readonly previewImage: string;
};

export type PublishedPost = PublishedPostSummary & PostContent;

export type StudioPostSummary = Omit<PublishedPostSummary, 'publishedAt'> & {
  readonly id: string;
  readonly createdAt: string;
  readonly publishedAt: string | null;
  readonly status: 'draft' | 'published';
  readonly version: number;
  readonly slugLocked: boolean;
};

export type StudioPost = StudioPostSummary & PostContent;

const postVersion = { id: Fields.text({ min: 1, max: 128 }), expectedVersion: 'integer' } as const;

export const savePost = Command.command('writing/save-post', {
  input: {
    ...postVersion,
    slug: Fields.text({ max: 120 }),
    title: Fields.text({ max: 200 }),
    summary: Fields.text({ max: 1000 }),
    body: Fields.text({ max: 100_000 }),
    searchTitle: Fields.text({ max: 200 }),
    searchDescription: Fields.text({ max: 1000 }),
    previewImage: Fields.text({ max: 2048 }),
    showInSearch: 'boolean',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value', 'slug-taken', 'slug-locked', 'version-conflict'],
});

export const publishPost = Command.command('writing/publish-post', {
  input: postVersion,
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-state', 'version-conflict'],
});

export const unpublishPost = Command.command('writing/unpublish-post', {
  input: postVersion,
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-state', 'version-conflict'],
});

export const readPublishedPosts = route('writing/read-published-posts', {
  method: 'GET',
  path: '/public/writing',
  body: 'none',
  says: 'A visitor reads titles and summaries of published posts.',
});

export const readPublishedPost = route('writing/read-published-post', {
  method: 'GET',
  path: '/public/writing/:slug',
  body: 'none',
  says: 'A visitor reads one published post by its slug.',
});

export const queryPosts = route('writing/query-posts', {
  method: 'GET',
  path: '/studio/query/writing',
  body: 'none',
  says: 'The owner lists draft and published posts for editing.',
});

export const queryPost = route('writing/query-post', {
  method: 'GET',
  path: '/studio/query/writing/:id',
  body: 'none',
  says: 'The owner reads one post for editing.',
});

/** Confirms writes across retries without sending post content to the object pool. */
export const postRecord = Records.record('Post', {
  fields: { id: 'string', version: 'integer' },
  groups: [Groups.organizationGroup.ofScope],
});

export const writingContract = Define.defineContract('writing', {
  records: [postRecord],
  commands: [savePost, publishPost, unpublishPost],
  loads: [],
  routes: [readPublishedPosts, readPublishedPost, queryPosts, queryPost],
});
