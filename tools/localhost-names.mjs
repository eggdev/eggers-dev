import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';

/**
 * Makes Node resolve each name under `localhost` to this machine, as a
 * browser and Bun do. Node asks the resolver of the system, and only some
 * systems answer for `api.<project>.localhost`: one with systemd-resolved
 * does, and a container or macOS does not. The server render of the web app
 * and the requests of a journey both run in Node and name a dev server.
 * `withLocalhostNames` in tools/dev.ts loads this file into each Node process
 * that the dev command and the journey runner start. See
 * docs/contributing/setup/local-development.md#names-under-localhost.
 */

/** `localhost` for a name under `localhost`, and any other name unchanged. */
const loopback = (name) =>
  typeof name === 'string' && /\.localhost\.?$/iu.test(name) ? 'localhost' : name;

/** `lookup` with the same properties, which `util.promisify` reads, that looks up `localhost` for a name under it. */
const resolving = (lookup) =>
  Object.defineProperties(
    (name, ...rest) => lookup(loopback(name), ...rest),
    Object.getOwnPropertyDescriptors(lookup),
  );

dns.lookup = resolving(dns.lookup);
dns.promises.lookup = resolving(dns.promises.lookup);
// A module that imports `lookup` by name gets the new function too.
syncBuiltinESMExports();
