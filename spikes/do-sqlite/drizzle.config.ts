import { defineConfig } from 'drizzle-kit';

/** drizzle-kit writes `src/migrations/` from `src/schema.ts`, for SQLite. */
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema.ts',
  out: './src/migrations',
});
