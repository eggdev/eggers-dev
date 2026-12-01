# Data storage

Where each fact lives, and the rules that keep tenants apart.

Every table of the server lives in the SQLite storage of one Durable Object,
the owner's space ([decision 0009](../decisions/0009-durable-object-sqlite.md)).
Each package keeps its tables in `repo/schema.ts`, on `drizzle-orm/sqlite-core`.
The tests and the API under Bun run the same engine through `bun:sqlite`.

| Question                        | Answer                                          |
| ------------------------------- | ----------------------------------------------- |
| Which stores exist?             | See the runtime map in the [index](./index.md)  |
| Which tenant owns a record?     | The tenant ID in its key, column or name prefix |
| What leaves with a tenant?      | Everything in the data inventory below          |
| What can never change in place? | The frozen storage contracts below              |

## Every resource belongs to a tenant

A resource is owned by a tenant, never by a person. Signup creates a personal
tenant for each person, with that person as its only member. A product for one
person at a time still works this way.

The product does not have to show tenants. Organizations, teams and invites are
product features that kickoff decides on. The ownership model leaves room for
them: a second member joins an existing tenant, and no stored key or owner
column moves.

## Tenant isolation

Every tenant-owned record is scoped by the tenant ID: a column, a key prefix or
an object name. Every read and write takes the tenant ID as an argument. Two
tenants with the same logical name land on different records.

Each tenant-scoped test covers both paths: the owner succeeds, and another
tenant is denied.

<!-- kickoff: The isolation invariant from project intent, and any store that is not tenant-scoped, with the reason. -->

## Data inventory

One inventory lists every store that holds tenant data. Deletion and export both
read it, so they always cover the same data. Each table that grows needs a
retention rule or a written exemption in the inventory. No check covers this
rule. Review it in each change that adds a table.

<!-- kickoff: The file that holds the inventory, and a table: Store, What it holds, Retention, Exported. -->

## Frozen storage contracts

Some identifiers and stored shapes outlive any deploy: key formats, object
names, JSON stored in a column. They are cheap to list and costly to discover
later. A change to one adds fields on write and stays compatible on read,
unless a migration rewrites every stored copy. See
[two-way and one-way doors](../../principles/two-way-doors.md).

The template's sync engine holds these frozen contracts:

| Contract                                                                          | Defined in                                   |
| --------------------------------------------------------------------------------- | -------------------------------------------- |
| The `sync_counters`, `sync_events`, `sync_records` and `sync_transactions` tables | `packages/sync/repo/schema.ts`               |
| The change shape in each event, with its `groups`                                 | `packages/sync/types/protocol.ts`            |
| The `records`, `transactions` and `position` client stores                        | `packages/sync/runtime/indexed-db.ts`        |
| The rescue copies of waiting rows in `localStorage`                               | `packages/sync/runtime/indexed-db-copies.ts` |
| The saved pool state, with `groups`, `meta` and `actor`                           | `packages/sync/types/local-database.ts`      |

An event keeps its organization ID, so the log is scoped by tenant too. Its
`groups` column holds the sync groups of all its changes, as a JSON array that
`json_each` reads. `sync_records.groups` holds the groups of a record the same
way. Neither has an index, so a backlog or snapshot page scans the rows of the
organization. A saved pool state without `groups` and `meta` loads as an empty pool.
A saved position without `actor` keeps its copy, and takes the actor that the
server names first. A waiting transaction row holds `actor` too, with the
same shape. A row without it takes the actor that the server confirms next.
A session end leaves a mark: the key `ended` of the IndexedDB store
`position`, or a row of the SQLite table `pool_ended`. Its value is its
state: `fresh` after the clear, and `spent` after the first save of the next
start (the column `spent` in SQLite). Only the load of a fresh mark drops
each row without `actor`. The first save after a `Groups` message removes the
mark. The generation of a local database is a random string. It is the key `generation` of the IndexedDB store `position`, or the column `value` of the SQLite table `pool_generation`. Each clear writes a new one. A database
without it gets one at its first open. The count of the room made is the key
`room` of the IndexedDB store `position`, or the column `value` of the SQLite
table `pool_room`. Each `makeRoom` raises it, and each clear removes it. A recreate of the IndexedDB database leaves a copy in `localStorage`, and so does a tab that loses its database. Its key starts with `local-database:<name>:rescue:` and ends with the ID of the copy. It is JSON
with `generation` and `waiting`, the waiting rows in order. The copy of a
recreate also has `room`, `position` and `ended`. The next open writes back
each waiting row that the database does not hold, from each copy of its
generation, and removes the key. It reads the key
`local-database:<name>:rescue` of an older build too. The `records` store holds no record that is in no loaded
group of the position. A copy at sync ID 0 holds only part of a first load.
The next pull from 0 drops each record that it does not send again.

`sync_events` grows with each write. Its retention rule is
`SYNC_LOG_KEEP_DAYS`, which has no value in the template, so the log keeps
every event. With a value, the hourly `sync/trim-log` job deletes the older
events and the deleted records of `sync_records` that they leave behind. See
[the size of the log](./local-first-sync.md#the-size-of-the-log).

`sync_transactions` grows only while the trim runs: one row for each client
transaction whose event the trim deleted. It has a written exemption from
retention. Its rows are never dropped. A client can send a waiting
transaction again after any time, and the row makes the server apply it
once. A row costs about 200 bytes with its index.

<!-- kickoff: Each other frozen contract: each key format, object name and stored JSON shape, with the file that defines it. -->

## SQLite in a Durable Object

The columns follow one map. JSON is `text({ mode: 'json' })`, and a list is a
JSON array in a text column. A time is `integer({ mode: 'timestamp_ms' })`, and
a flag is `integer({ mode: 'boolean' })`. Each text primary key says
`.notNull()`, since SQLite lets a text primary key be NULL.

The object has limits that a repo must keep:

| Limit                              | What a repo does                                                                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| One statement binds 100 parameters | A multi-row insert goes through `inChunks` with `rowsPerInsert(table)`. A list of unknown length goes in as one JSON parameter: `inJson` or `overlapsJson` of `service/database.ts`. |
| One string or blob holds 2 MB      | A row stays small. An event holds the changes of one transaction.                                                                                                                    |
| One object holds 10 GB             | The trim and the retention rules above keep the log in bounds.                                                                                                                       |

`DatabaseTest()` refuses a statement with more than 100 parameters or a value
over 2 MB, so a unit test fails where the object would.
`packages/sync/testing/database.test.ts` proves it.

The object is the only writer, and it runs one transaction at a time. So a repo
takes no row lock: no `FOR UPDATE` and no `SKIP LOCKED`. A storage transaction
closes the input gate of the object, so a vendor call inside one would stop
every request.

## What to read when changing it

- `packages/sync/runtime/database.server.ts`: the Durable Object driver
- `packages/sync/runtime/database.bun.server.ts`: the SQLite file of the API under Bun
- `packages/sync/service/database.ts`: the `Database` type and the helpers for the 100-parameter limit
- `repo/schema.ts` and `repo/migrations/` of each package
- [Server](./server.md#database) and [migrations](../setup/migrations.md)

<!-- kickoff: The file that holds the inventory. -->

- [Normalized source of truth](../../principles/normalized-source-of-truth.md)
- [Soft delete](./soft-delete.md): what delete does, and when data goes for good
