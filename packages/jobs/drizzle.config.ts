import { defineConfig } from 'drizzle-kit';

/** drizzle-kit reads this file to write `repo/migrations/` from `repo/schema.ts`, `repo/board-openings-schema.ts`, and `repo/triage-schema.ts`. */
export default defineConfig({
  dialect: 'sqlite',
  schema: ['./repo/schema.ts', './repo/board-openings-schema.ts', './repo/triage-schema.ts'],
  out: './repo/migrations',
});
