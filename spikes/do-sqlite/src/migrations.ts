import init from './migrations/20261201014719_init/migration.sql';

/**
 * Each migration as text, by the name of its folder. A Worker has no file
 * system, so the bundle carries the SQL. Wrangler and the Cloudflare Vite
 * plugin import `.sql` as text by default; Bun does with the `[loader]` line
 * of `bunfig.toml`.
 */
export const migrations = { '20261201014719_init': init };
