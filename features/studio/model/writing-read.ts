import * as Http from '@repo/sync/ui/studio-http';
import * as Writing from '@repo/writing/contract/writing';
import { Effect, Schema } from 'effect';

const postFields = {
  slug: Schema.String,
  title: Schema.String,
  summary: Schema.String,
  body: Schema.String,
  searchTitle: Schema.String,
  searchDescription: Schema.String,
  previewImage: Schema.String,
  showInSearch: Schema.Boolean,
};
export const postDraft = Schema.Struct(postFields);
export type PostDraft = typeof postDraft.Type;

const summaryFields = {
  id: Schema.String,
  slug: Schema.String,
  title: Schema.String,
  summary: Schema.String,
  status: Schema.Literals(['draft', 'published']),
  version: Schema.Int,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  publishedAt: Schema.NullOr(Schema.String),
  showInSearch: Schema.Boolean,
};
export const postSummary = Schema.Struct(summaryFields);
export const postDetail = Schema.Struct({
  ...summaryFields,
  ...postFields,
  slugLocked: Schema.Boolean,
});
export type PostDetail = typeof postDetail.Type;

const query = Writing.queryPosts.path;

export const readPosts = Effect.flatMap(Http.StudioHttp, (http) =>
  http.getJson(query, Schema.Struct({ posts: Schema.Array(postSummary) })),
);

export const readPost = (id: string) =>
  Effect.flatMap(Http.StudioHttp, (http) =>
    http.getJson(`${query}/${encodeURIComponent(id)}`, Schema.Struct({ post: postDetail })),
  ).pipe(Effect.map(({ post }) => post));

export function draftOf(post: PostDetail): PostDraft {
  return {
    title: post.title,
    slug: post.slug,
    summary: post.summary,
    body: post.body,
    searchTitle: post.searchTitle,
    searchDescription: post.searchDescription,
    previewImage: post.previewImage,
    showInSearch: post.showInSearch,
  };
}

export const newDraft: PostDraft = {
  title: '',
  slug: '',
  summary: '',
  body: '',
  searchTitle: '',
  searchDescription: '',
  previewImage: '',
  showInSearch: true,
};
