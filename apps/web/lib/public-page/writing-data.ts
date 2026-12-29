import { Option, Schema } from 'effect';

const writingPath = '/writing';

export const isWritingPath = (pathname: string): boolean =>
  pathname === writingPath || pathname.startsWith(`${writingPath}/`);

export const isWritingSlug = (slug: string): boolean => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug);

export const articlePath = (slug: string): string => `${writingPath}/${encodeURIComponent(slug)}`;

const slug = Schema.declare(
  (value): value is string => typeof value === 'string' && isWritingSlug(value),
);
const isoDate = Schema.declare(
  (value): value is string =>
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u.test(value) &&
    Number.isFinite(Date.parse(value)),
);
const summaryFields = {
  title: Schema.String,
  summary: Schema.String,
  slug,
  publishedAt: isoDate,
  updatedAt: isoDate,
  showInSearch: Schema.Boolean,
};
const summary = Schema.Struct(summaryFields);
const article = Schema.Struct({
  ...summaryFields,
  body: Schema.String,
  searchTitle: Schema.String,
  searchDescription: Schema.String,
  previewImage: Schema.String,
});

export type WritingSummary = typeof summary.Type;
export type WritingArticle = typeof article.Type;

const decodeList = Schema.decodeUnknownOption(Schema.Array(summary));
const decodeArticle = Schema.decodeUnknownOption(article);

export function readWritingList(value: unknown): ReadonlyArray<WritingSummary> | 'unavailable' {
  return Option.match(decodeList(value), {
    onNone: () => 'unavailable' as const,
    onSome: (posts) =>
      posts.toSorted((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)),
  });
}

export function readWritingArticle(
  value: unknown,
  requested: string,
): WritingArticle | 'unavailable' {
  const post = Option.getOrUndefined(decodeArticle(value));
  return post?.slug === requested ? post : 'unavailable';
}
