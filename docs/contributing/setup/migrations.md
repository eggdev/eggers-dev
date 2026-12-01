# Migrations

A migration changes a stored shape. Once it reaches `main`, it never changes.
To change the shape again, write a new migration. See
[two-way and one-way doors](../../principles/two-way-doors.md).

## Where migrations live

Migration `.sql` files live in a folder named `migrations` under `apps/`,
`features/` or `packages/`. The check below finds them by that name, so the
folder needs no configuration. Other files in the folder, such as snapshots,
can change.

Drizzle Kit `1.0.0-rc.5` writes each package's migrations for SQLite, the
storage of the Durable Object. It reads `repo/schema.ts` and writes
`repo/migrations/<timestamp>_<name>/migration.sql` with a `snapshot.json`.
Each package's `drizzle.config.ts` says `dialect: 'sqlite'` and names both
paths.

A Worker has no file system, so the bundle carries each migration. Each
package's `repo/migrations.ts` imports each `migration.sql` as text and
exports them by folder name. After `db-generate`, add the new folder there:

```ts
import init from '@repo/notes/repo/migrations/20261201022859_init/migration.sql';
import tags from '@repo/notes/repo/migrations/20261210120000_tags/migration.sql';

export const migrations = { '20261201022859_init': init, '20261210120000_tags': tags };
```

Wrangler imports a `.sql` file as text by default. Bun does with the
`[loader]` line of `bunfig.toml`, and each package's `repo/sql.d.ts` types
it. Bun reads `bunfig.toml` only from its working folder. So
`apps/api/bunfig.toml` holds the same line for the dev target, which runs
there.

| Task               | Command                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Make a migration   | `mise exec -- bun nx run @repo/<package>:db-generate`                                                                                 |
| Apply migrations   | Start the API. `apps/api/src/server.ts` runs them before the first request.                                                           |
| Register a package | The `package` generator writes its `migrate` in `runtime/server.server.ts`. `nx sync` lists the package in `apps/api/src/packages.ts` |

The API runs the sync tables first, then each package's migrations, by package
name. A package owns its tables: `repo/` is private to it, so no migration
needs the table of another package.
`migratePackage(db, name, migrations)` of `packages/sync/service/migrations.ts`
runs them, with the migrator of `drizzle-orm/effect-sqlite-do`, on the Durable
Object and on `bun:sqlite` alike. Each package keeps its own migrations table,
`__migrations_<name>`. It takes no lock: one object holds the database.

<!-- kickoff: The command that dry-runs a migration against a copy of production data. -->

## Only drizzle-kit writes migrations

Never write a migration by hand, and never edit one. Change `repo/schema.ts`,
then run `db-generate`. No generator writes a migration either.

`check-db` runs in `validate`, in the pre-push hook and in CI. It takes about
one second. For each package with a `drizzle.config.ts`, it rejects:

- A config whose dialect is not `sqlite`.
- A schema change with no migration. `drizzle-kit check` reads the migrations
  folder, but for SQLite it does not compare the schema. So the check also
  runs `drizzle-kit generate --explain`, a dry run: any statement it plans is
  a schema change with no migration.
- An entry in `repo/migrations/` that drizzle-kit did not write. Each entry is
  a `<timestamp>_<name>/` folder that holds only `migration.sql` and
  `snapshot.json`.
- A `repo/migrations.ts` that leaves out the `migration.sql` of a folder, or
  imports anything else. A migration it leaves out never reaches the Worker.

To see a change before you write it, run
`mise exec -- bun x drizzle-kit generate --explain` in the package folder.

## The check of merged migrations

`check-migrations` compares the working tree with a base commit on `main`. It
rejects a change, a rename or a deletion of a migration that the base has. A new
migration passes. It runs in `validate`, in the pre-push hook and in CI.

| Where      | Base                                                       |
| ---------- | ---------------------------------------------------------- |
| Local      | The merge base with `origin/HEAD`, else with `origin/main` |
| CI, PR     | The PR's target branch                                     |
| CI, `main` | The commit before the push                                 |

When `check-migrations` fails, restore the merged migration and write a new one.

### Resets

A reset that the owner approves may delete merged migrations, such as the move
to one SQLite baseline of [decision 0009](../decisions/0009-durable-object-sqlite.md).
`tools/migration-resets.json` lists each deleted path, with the reason and the
decision. A listed path passes when it is deleted, and fails while it still
exists. The owner signs off the list in review, as for any path that
[decision 0005](../decisions/0005-the-owner-signs-off-what-cannot-be-paid-back.md) holds.

## One-way migrations

A migration waits for the owner only when its SQL can lose data: it drops,
empties, deletes or retypes stored data. `.clutch/risk.yaml` names those lines.
Any other migration merges on proof.

Rehearse a one-way migration on a preview with seed data before it merges, and
attach the difference before and after to the PR. See
[seed data](./seeding.md) and [previews](./previews.md).
