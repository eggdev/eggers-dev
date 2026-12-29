import type { StudioPost } from '@repo/writing/contract/writing';

export function normalizeSlug(value: string) {
  return value
    .normalize('NFKD')
    .replaceAll(/\p{Mark}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-|-$/gu, '');
}

export function validPreviewImage(value: string) {
  if (value === '') {
    return true;
  }
  const url = URL.parse(value);
  return url?.protocol === 'https:' && url.username === '' && url.password === '';
}

/** The required content for a public post, checked on publication and on live edits. */
export function isComplete(post: Pick<StudioPost, 'slug' | 'title' | 'summary' | 'body'>) {
  return [post.slug, post.title, post.summary, post.body].every((value) => value.trim() !== '');
}

export function validPostVersion(id: string, version: number) {
  return /^[a-z0-9_-]+$/iu.test(id) && Number.isSafeInteger(version) && version >= 0;
}
