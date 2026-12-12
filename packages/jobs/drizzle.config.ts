import { defineConfig } from 'drizzle-kit';

/** drizzle-kit reads this file to write `repo/migrations/` from `repo/schema.ts` and `repo/board-openings-schema.ts`. */
export default defineConfig({
  dialect: 'sqlite',
  schema: ['./repo/schema.ts', './repo/board-openings-schema.ts'],
  out: './repo/migrations',
});
