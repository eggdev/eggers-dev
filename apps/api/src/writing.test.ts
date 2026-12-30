import { expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import * as Actor from '@repo/identity/testing/actor';
import * as Protocol from '@repo/sync/types/protocol';
import type { Transaction } from '@repo/sync/types/protocol';
import * as Ended from '@repo/sync/types/session-ended';
import * as Writing from '@repo/writing/contract/writing';
import { Deferred, Effect, Fiber, Layer, Stream } from 'effect';
import { RpcClient } from 'effect/rpc';

import * as Socket from '@/test/socket';

const draft = {
  id: 'post-1',
  expectedVersion: 0,
  title: 'A first post',
  summary: 'A short summary.',
  slug: '  First Post! ',
  body: 'A private body.',
  searchTitle: 'Search title',
  searchDescription: 'Search description',
  previewImage: 'https://example.test/photo.jpg',
  showInSearch: false,
};

const owners = Layer.succeed(Actors)({
  fromHeaders: (headers) =>
    headers['x-dev-user-id'] === Actor.testActor.userId
      ? Effect.succeed({
          ...Actor.testActor,
          organizationId: headers['x-dev-organization-id'] ?? Actor.testActor.organizationId,
        })
      : Effect.die(new Ended.SessionEnded({ code: Ended.sessionEndedCode })),
});

const api = Socket.testServerWith(owners);
const makeClient = () => RpcClient.make(Protocol.SyncRpcs);

function withWriting<A, E, R>(
  run: (tools: {
    readonly rpc: Effect.Success<ReturnType<typeof makeClient>>;
    readonly get: (
      path: string,
      headers?: globalThis.Record<string, string>,
    ) => Effect.Effect<Response>;
    readonly push: (
      id: string,
      command: { readonly name: string },
      input: Transaction['input'],
    ) => Effect.Effect<string | null | undefined, unknown>;
  }) => Effect.Effect<A, E, R>,
) {
  return Effect.gen(function* () {
    const url = yield* Socket.syncUrl;
    const get = (path: string, headers?: globalThis.Record<string, string>) =>
      Effect.promise(() =>
        fetch(new URL(path, url.replace('ws', 'http')), headers ? { headers } : undefined),
      );
    return yield* Effect.gen(function* () {
      const rpc = yield* RpcClient.make(Protocol.SyncRpcs);
      const push = (id: string, command: { readonly name: string }, input: Transaction['input']) =>
        rpc
          .Push({ transactions: [{ id, command: command.name, input }] })
          .pipe(Effect.map(([outcome]) => outcome?.code));
      return yield* run({ rpc, get, push });
    }).pipe(Effect.scoped, Effect.provide(Socket.socketClient(url, Actor.testActor.userId)));
  }).pipe(Effect.provide(api));
}

test('an explicit save creates a private draft which can be published, edited, unpublished and republished', async () => {
  await Effect.runPromise(
    withWriting(({ rpc, get, push }) =>
      Effect.gen(function* () {
        const publicPath = '/public/writing/first-post';
        const studioPath = '/studio/query/writing/post-1';
        const auth = { 'x-dev-user-id': Actor.testActor.userId };
        const studio = () =>
          get(studioPath, auth).pipe(
            Effect.flatMap((res) =>
              Effect.promise(() => res.json() as Promise<{ post: Writing.StudioPost }>),
            ),
            Effect.map(({ post }) => post),
          );
        const version = (expectedVersion: number) => ({ id: draft.id, expectedVersion });
        const create = { id: 'create', command: Writing.savePost.name, input: draft };
        const connected = yield* Deferred.make<boolean>();
        const reading = yield* rpc.Pull({ lastSyncId: 0, groups: [] }).pipe(
          Stream.tap(() => Deferred.succeed(connected, true)),
          Stream.flatMap((message) => Stream.fromIterable(Socket.deltasOnly(message))),
          Stream.filter((delta) => delta.transactionId === 'republish'),
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild,
        );
        yield* Deferred.await(connected);
        const created = yield* rpc.Push({ transactions: [create] });
        const retried = yield* rpc.Push({ transactions: [create] });
        expect(retried).toEqual(created);
        expect(created[0]?.status).toBe('accepted');
        const restricted = yield* get(studioPath);
        expect(restricted.status).toBe(401);
        expect(restricted.headers.get('cache-control')).toBe('private, no-store');
        const first = yield* studio();
        expect(first).toMatchObject({
          version: 1,
          slug: 'first-post',
          status: 'draft',
          slugLocked: false,
          publishedAt: null,
        });
        const draftResponse = yield* get(publicPath);
        expect(draftResponse.status).toBe(404);
        expect(draftResponse.headers.get('cache-control')).toBe('no-store');
        const hiddenList = yield* get('/public/writing');
        expect(yield* Effect.promise(() => hiddenList.json())).toEqual({ posts: [] });
        const privateList = yield* get('/studio/query/writing', auth);
        const { body, searchTitle, searchDescription, previewImage, ...privateSummary } = first;
        expect(yield* Effect.promise(() => privateList.json())).toEqual({
          posts: [privateSummary],
        });
        const otherOrg = yield* get(studioPath, { ...auth, 'x-dev-organization-id': 'other-org' });
        expect(otherOrg.status).toBe(404);

        expect(yield* push('publish', Writing.publishPost, version(1))).toBeNull();
        const published = yield* studio();
        const response = yield* get(publicPath);
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toBe('no-store');
        const summary = {
          title: draft.title,
          summary: draft.summary,
          slug: 'first-post',
          publishedAt: published.publishedAt,
          updatedAt: published.updatedAt,
          showInSearch: false,
        };
        expect(published.publishedAt).toBe(published.updatedAt);
        expect(yield* Effect.promise(() => response.json())).toEqual({
          post: { ...summary, body, searchTitle, searchDescription, previewImage },
        });
        const listing = yield* get('/public/writing?limit=5');
        expect(yield* Effect.promise(() => listing.json())).toEqual({ posts: [summary] });
        const archivePost = { ...draft, id: 'post-archive', slug: 'archive-post' };
        expect(yield* push('save-archive', Writing.savePost, archivePost)).toBeNull();
        expect(
          yield* push('publish-archive', Writing.publishPost, {
            id: archivePost.id,
            expectedVersion: 1,
          }),
        ).toBeNull();
        const archive = yield* get('/public/writing');
        const latest = yield* get('/public/writing?limit=1');
        const archiveBody = yield* Effect.promise(
          () => archive.json() as Promise<{ posts: Writing.PublishedPostSummary[] }>,
        );
        expect(archiveBody.posts.map(({ slug }) => slug)).toEqual(['archive-post', 'first-post']);
        expect(yield* Effect.promise(() => latest.json())).toEqual({
          posts: archiveBody.posts.slice(0, 1),
        });

        expect(
          yield* push('edit', Writing.savePost, {
            ...draft,
            ...version(2),
            title: 'A revised post',
          }),
        ).toBeNull();
        expect(yield* push('stale', Writing.savePost, { ...draft, ...version(2) })).toBe(
          'version-conflict',
        );
        const edited = yield* studio();
        expect(edited).toMatchObject({
          title: 'A revised post',
          version: 3,
          publishedAt: published.publishedAt,
        });
        expect(
          yield* push('clear-live', Writing.savePost, { ...draft, ...version(3), body: '' }),
        ).toBe('invalid-value');

        expect(yield* push('unpublish', Writing.unpublishPost, version(3))).toBeNull();
        expect((yield* get(publicPath)).status).toBe(404);
        const unpublished = yield* studio();
        expect(unpublished).toMatchObject({
          version: 4,
          status: 'draft',
          slugLocked: true,
          publishedAt: null,
        });
        expect(
          yield* push('rename', Writing.savePost, {
            ...draft,
            ...version(4),
            slug: 'another-slug',
          }),
        ).toBe('slug-locked');
        expect(yield* push('republish', Writing.publishPost, version(4))).toBeNull();
        const republished = yield* studio();
        expect(republished).toMatchObject({
          version: 5,
          status: 'published',
          createdAt: first.createdAt,
          publishedAt: republished.updatedAt,
        });
        expect((yield* get(publicPath)).status).toBe(200);

        const changes = yield* Fiber.join(reading).pipe(Effect.timeout('2 seconds'));
        expect(changes[0]?.changes.map((change) => change.data)).toEqual([
          { id: draft.id, version: 5 },
        ]);
      }),
    ),
  );
});

const send = (url: string, id: string, input: Transaction['input']) =>
  Effect.gen(function* () {
    const rpc = yield* RpcClient.make(Protocol.SyncRpcs);
    const [outcome] = yield* rpc.Push({
      transactions: [{ id, command: Writing.savePost.name, input }],
    });
    return outcome?.code;
  }).pipe(Effect.scoped, Effect.provide(Socket.socketClient(url, Actor.testActor.userId)));

test('two sockets cannot claim the same normalized slug or overwrite the same revision', async () => {
  await Effect.runPromise(
    Effect.gen(function* () {
      const url = yield* Socket.syncUrl;
      const create = yield* Effect.all(
        [
          send(url, 'create-1', draft),
          send(url, 'create-2', { ...draft, id: 'post-2', slug: 'Fírst—post' }),
        ],
        { concurrency: 2 },
      );
      expect(create).toContain(null);
      expect(create).toContain('slug-taken');
      const id = create[0] === null ? 'post-1' : 'post-2';
      const edit = yield* Effect.all(
        [
          send(url, 'edit-1', { ...draft, id, expectedVersion: 1, title: 'First edit' }),
          send(url, 'edit-2', { ...draft, id, expectedVersion: 1, title: 'Second edit' }),
        ],
        { concurrency: 2 },
      );
      expect(edit).toContain(null);
      expect(edit).toContain('version-conflict');
    }).pipe(Effect.provide(api)),
  );
});

test('incomplete drafts are private and a non-HTTPS preview image is refused', async () => {
  await Effect.runPromise(
    withWriting(({ get, push }) =>
      Effect.gen(function* () {
        const incomplete = { ...draft, slug: '', body: '' };
        expect(
          yield* push('bad-image', Writing.savePost, {
            ...incomplete,
            previewImage: 'http://example.test/photo.jpg',
          }),
        ).toBe('invalid-value');
        expect(yield* push('incomplete', Writing.savePost, incomplete)).toBeNull();
        expect(
          yield* push('publish', Writing.publishPost, { id: draft.id, expectedVersion: 1 }),
        ).toBe('invalid-input');
        expect((yield* get('/public/writing/first-post')).status).toBe(404);
      }),
    ),
  );
});
