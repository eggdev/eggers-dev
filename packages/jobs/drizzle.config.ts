import { defineConfig } from 'drizzle-kit';

/** drizzle-kit reads this file to write `repo/migrations/` from all job schema modules. */
export default defineConfig({
  dialect: 'sqlite',
  schema: [
    './repo/schema.ts',
    './repo/board-openings-schema.ts',
    './repo/triage-schema.ts',
    './repo/career-schema.ts',
    './repo/apply-guide-schema.ts',
  ],
  out: './repo/migrations',
});
