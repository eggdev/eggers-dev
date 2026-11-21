# Jobs

The watched companies, the preferences, the daily pull of job boards and the jobs it finds. Nothing here is public.

- `contract/jobs.ts` declares the four records, the nine commands and the two jobs.
- `contract/boards.ts` reads a Greenhouse, Lever or Ashby board link, for the studio and the server.
- `contract/preferences.ts` holds `suits`, the plain text match of a posting against the preferences.
- `commands/jobs.ts` holds every local change, so the first screen loads one module for them.
- `jobs/pull-boards.ts` reads the watched boards, on demand and once a day.
- `jobs/read-posting.ts` reads the one posting of a job added from a link.
- `service/job-boards.ts` calls the public API of each board. `service/postings.ts` reads its JSON.
- `service/html-text.ts` turns the HTML of a posting into plain text.

See [the owner reviews jobs](../../docs/contributing/architecture/owner-reviews-jobs.md).

This package has these sections: `contract/`, `types/`, `commands/`, `repo/`, `service/`, `jobs/`, `runtime/`, `ui/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
