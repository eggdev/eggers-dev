# Jobs

The watched companies, the preferences, the hourly pull of job boards, the jobs it finds and the owner's applications. Nothing here is public.

- `contract/jobs.ts` declares the records, the commands and the jobs of the contract.
- `contract/applications.ts` holds the stages, the application fields of a job, the contact record and the commands that track an application.
- `contract/boards.ts` reads Greenhouse, Lever, Ashby and Workday links for the studio and server.
- `contract/preferences.ts` holds `suits`, the plain text match of a posting against the preferences.
- `commands/jobs.ts` holds every local change, so the first screen loads one module for them.
- `jobs/pull-boards.ts` reads the watched boards, on demand and every hour.
- `jobs/read-posting.ts` reads the one posting of a job added from a link.
- `jobs/rate-job.ts` rates a job with the studio's model, and checks whether the model is connected.
- `service/fit.ts` builds the prompt of a rating and checks its answer against the bank.
- `service/job-boards.ts` calls the public API of each board. `service/postings.ts` parses Greenhouse, Lever and Ashby responses. `service/workday.ts` reads up to five pages of Workday summaries and up to 20 posting details per pull.
- `service/posting-details.ts` normalizes dates, workplace and pay across providers.
- `service/html-text.ts` turns the HTML of a posting into plain text.

See [the owner reviews jobs](../../docs/contributing/architecture/owner-reviews-jobs.md) and [job sources](../../docs/contributing/architecture/job-sources.md).

This package has these sections: `contract/`, `types/`, `commands/`, `repo/`, `service/`, `jobs/`, `runtime/`, `ui/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.

## Resumes

The private Resume record holds one resume per job, and deleting the job
deletes it. Every line cites bank facts, and each cited fact holds the line's
text as a passage (`contract/resume-grounding.ts`). The owner edits one line at
a time, and an edit may only shorten a sentence of a cited fact. See [the resume journey](../../docs/contributing/architecture/owner-gets-a-resume.md).

Saving a rated job, or a rating that finishes after the save, queues the
`jobs/write-resume` outbox job when the job has no resume yet. The owner may
also ask for a rewrite. The job asks the model through `Model.ask` and keeps
only the lines that pass the grounding rule. A failed run keeps the last lines.
