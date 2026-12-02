# 0012: No notes package and no MCP endpoint

- **Status:** accepted
- **Date:** 2026-12-01

## Context

The repository came from the Clutch template with `notes`, an example package
with a `/notes` route, a webhook and a counting job. The product never used
it. The template also served `POST /mcp`, which offered each command and load
function with a `tool` declaration to an agent. Only the notes contract
declared tools, so the endpoint offered nothing else, and Access had to guard
one more path.

## Decision

The product has no notes package and no MCP endpoint. The owner decided both
on 2026-12-01. Commands and load functions no longer declare a `tool`, and a
journey has no `tool` or `serverHolds` step. The MCP configs of the developer
tools, such as `.mcp.json`, are not the product and stay.

## Consequences

No migration drops a table or deletes a row. The SQLite storage of the
production space may still hold:

- the `notes` and `space_note_counts` tables, and `__migrations_notes`
- events and `sync_records` rows of the `Note` and `SpaceNoteCount` models
- queued `notes/count-notes` jobs

The space starts and syncs with them. The event log leaves each change of a
model that no contract declares out of the backlog and the snapshot, so no
client gets one. A commit of such a model is still refused. The job runner
fails a job that no package names after its last attempt, with
`This server has no job named notes/count-notes.`, as it does for any other
removed job. A later migration may drop the tables once the owner approves it.

An agent that called `/mcp` gets 404 from the API, and the Worker no longer
routes `eggers.dev/mcp*`. The Access application of that path is updated
outside the repository.

**Revisit if:** the owner wants an agent to read or change the studio's data
from outside the app.
