# Jobs

The watched companies, the preferences, the daily pull of job boards and the jobs it finds. Nothing here is public.

- `contract/jobs.ts` declares the six records, the ten commands and the five jobs.
- `contract/boards.ts` reads a Greenhouse, Lever or Ashby board link, for the studio and the server.
- `contract/preferences.ts` holds `suits`, the plain text match of a posting against the preferences.
- `commands/jobs.ts` holds every local change, so the first screen loads one module for them.
- `jobs/pull-boards.ts` reads the watched boards, on demand and once a day.
- `jobs/read-posting.ts` reads the one posting of a job added from a link.
- `jobs/rate-job.ts` rates a job with the studio's model, and checks whether the model is connected.
- `service/fit.ts` builds the prompt of a rating and checks its answer against the bank.
- `service/job-boards.ts` calls the public API of each board. `service/postings.ts` reads its JSON.
- `service/html-text.ts` turns the HTML of a posting into plain text.

See [the owner reviews jobs](../../docs/contributing/architecture/owner-reviews-jobs.md).

This package has these sections: `contract/`, `types/`, `commands/`, `repo/`, `service/`, `jobs/`, `runtime/`, `ui/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.

## Resumes

The private Resume record follows a rated job. Saving the job queues generation;
the owner may also request it from the job screen. The outbox calls structured
`Model.ask`. Every line quotes a passage in a cited bank fact, and edits obey the
same rule. See [the resume journey](../../docs/contributing/architecture/owner-gets-a-resume.md).
