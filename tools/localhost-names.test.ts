import { expect, test } from 'bun:test';
import { pathToFileURL } from 'node:url';

import { withLocalhostNames } from '@tools/dev';
import { inRepo } from '@tools/testing/in-repo';

/**
 * A resolver that knows `localhost` and no other name, as in a container. It
 * loads before `localhost-names.mjs`, so the test gives the same result on a
 * machine whose own resolver answers for a name under `localhost`.
 */
const bareResolver = `
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
const unknown = (name) => Object.assign(new Error('getaddrinfo ENOTFOUND ' + name), { code: 'ENOTFOUND' });
const { lookup } = dns;
const { lookup: lookupPromise } = dns.promises;
dns.lookup = Object.defineProperties(
  (name, ...rest) => (name === 'localhost' ? lookup(name, ...rest) : rest.at(-1)(unknown(name))),
  Object.getOwnPropertyDescriptors(lookup),
);
dns.promises.lookup = (name, ...rest) =>
  name === 'localhost' ? lookupPromise(name, ...rest) : Promise.reject(unknown(name));
syncBuiltinESMExports();
`;

/** What a Node process finds for the dev server names: one answer for each way to ask. */
const ask = `
import dns, { lookup } from 'node:dns';
import { promisify } from 'node:util';
const attempt = async (run) => {
  try {
    return await run();
  } catch (error) {
    return error.cause?.code ?? error.code ?? String(error);
  }
};
const loopback = new Set(['127.0.0.1', '::1']);
console.log(JSON.stringify({
  fetch: await attempt(async () => (await fetch(process.env.SERVER_URL)).text()),
  callback: await attempt(async () => loopback.has((await promisify(dns.lookup)('App.Acme.LOCALHOST.')).address)),
  named: await attempt(async () => loopback.has((await promisify(lookup)('app.acme.localhost')).address)),
  promise: await attempt(async () => loopback.has((await dns.promises.lookup('app.acme.localhost')).address)),
  other: await attempt(() => dns.promises.lookup('localhost.example')),
}));
`;

/** Runs `ask` in Node with the bare resolver, against a server on this machine. */
async function answers(env: (bare: string) => NodeJS.ProcessEnv) {
  const server = Bun.serve({
    port: 0,
    fetch: (request) => new Response(request.headers.get('host')),
  });
  try {
    return await inRepo({ 'bare.mjs': bareResolver, 'ask.mjs': ask }, async (root) => {
      const run = Bun.spawn(['node', 'ask.mjs'], {
        cwd: root,
        env: {
          ...env(`--import=${pathToFileURL(`${root}/bare.mjs`).href}`),
          SERVER_URL: `http://api.acme.localhost:${server.port}/`,
        },
        stdout: 'pipe',
        stderr: 'inherit',
      });
      const out = await new Response(run.stdout).text();
      expect(await run.exited).toBe(0);
      return { port: server.port, ...JSON.parse(out) };
    });
  } finally {
    server.stop(true);
  }
}

test('Node reaches a dev server by its name on a machine whose resolver knows only localhost', async () => {
  const found = await answers((bare) => withLocalhostNames({ ...process.env, NODE_OPTIONS: bare }));
  expect(found).toEqual({
    port: found.port,
    // The server gets the name, so portless routes the request by it.
    fetch: `api.acme.localhost:${found.port}`,
    callback: true,
    named: true,
    promise: true,
    // A name that only starts with `localhost` goes to the resolver as it is.
    other: 'ENOTFOUND',
  });
});

test('the same machine has no answer for the name without the file', async () => {
  const found = await answers((bare) => ({ ...process.env, NODE_OPTIONS: bare }));
  expect(found).toMatchObject({
    fetch: 'ENOTFOUND',
    callback: 'ENOTFOUND',
    named: 'ENOTFOUND',
    promise: 'ENOTFOUND',
  });
});

test('the file loads once, after the Node options that the environment already has', () => {
  const once = withLocalhostNames({ NODE_OPTIONS: '--max-old-space-size=4096' });
  expect(once.NODE_OPTIONS).toMatch(
    /^--max-old-space-size=4096 --import=file:\/\/\/.*\/tools\/localhost-names\.mjs$/u,
  );
  expect(withLocalhostNames(once)).toBe(once);
  expect(withLocalhostNames({}).NODE_OPTIONS).toMatch(/^--import=file:\/\/\//u);
});
