# 0009: No database server, and no container

- **Status:** amended by [0015](./0015-laya-container-triage.md)
- **Date:** 2026-11-30

## Context

Record [0007](./0007-one-platform-runs-the-code.md) put the Bun API in a
Cloudflare Container and the data in Neon Postgres. It ruled out Durable
Object storage as a second store.

That shape has two vendors, a container image and a wake of 1 to 3 seconds.
The product has one owner and no production data. A Durable Object with
SQLite storage holds a database beside the code that reads it, making it
the sole store.

A spike on the branch `spike/do-sqlite` proved the risky parts on the local
Workers runtime:

- The Effect HTTP app runs in the `fetch` of a Durable Object.
- Drizzle transactions run on Durable Object SQLite.
- The RPC sync socket runs on the WebSocket hibernation API.
- The repo tests run on `bun:sqlite`.

## Decision

Cloudflare runs all the code and holds all the data. The product does not use
Neon, Postgres, a Container or D1.

One Durable Object, the owner's space, holds:

- every table, in its SQLite storage
- the sync socket, on the hibernation API
- one alarm, in place of the hourly cron and the job tick

The API is a Worker that sends each request to that object. The web Worker
reads the API through a service binding. Cloudflare Access stays the gate of
the studio, and the AI Gateway stays in front of the Claude API.

The sync engine, access, identity and the tools are Clutch template code. This
repository changes them first, and Clutch takes the change later. A template
sync can conflict in those paths until then.

## Consequences

The product has one vendor and no connection string. The first visitor after
a sleep waits for no container. The Dockerfile, `DATABASE_URL`, the CI
Postgres service and the tests on a real Postgres server go away. One SQLite
baseline replaces the 16 Postgres migrations.

The object sleeps while its sockets stay open, and its memory goes. A commit
after a wake closes each socket that slept with code 1012. The client then
connects and pulls from its last sync ID.

SQLite in a Durable Object has limits that Postgres did not have:

- one statement binds at most 100 parameters
- one row holds at most 2 MB
- one object holds at most 10 GB

The database has one writer and no second process, so the wake between
processes has nothing to tell. The data cannot move to another host by a
connection string. An export reads it through the API.

Do not add D1, KV, R2, Queues, a Container or a second Durable Object class.
The schema keeps `organization_id` on each table. So a second space can get
an object of its own with no change to a table.

**Revisit if:** the product gets a second owner who needs a space, the
database passes 5 GB, or a job needs more than the 15 minutes of one alarm.
