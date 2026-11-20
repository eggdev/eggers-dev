# Jobs

> Draft for the owner's review, 2026-11-20. Words are fixed in [the glossary](../glossary.md).

## What it is

Jobs is the list of jobs the owner may apply for. The studio pulls jobs from the job boards of
watched companies every day, and the owner can add a job by hand. Each job has a company, a
posting, a stage and a fit rating.

The owner should not have to visit each company's job board, and should not have to guess which
jobs are worth the effort. Jobs brings the postings in and puts the best fit first.

## What the owner can do

- Set the preferences.
- "Watch a company", with a link to its job board, and "Stop watching".
- "Add a job", with a link to the posting or with the posting pasted in.
- Read the found jobs, and "Save" one or mark it "Not for me".
- Filter the list by stage, by recommendation and by place.
- Open a job to read its posting, its fit rating and its resume.
- Move a job to another stage.
- Write a note on a job.
- "Delete job".

## Rules

### A job

- A job is one position at one company. It has a title, a place, a posting, a stage and the
  owner's notes.
- A company has a name, a website and one line on what it does. Several jobs can belong to one
  company.
- The studio knows a posting by the company's own reference for it. Adding the same posting twice
  makes one job.

### Preferences

- The preferences say what the owner is looking for. The owner writes them. No model writes them.
- They hold the kind of job, the level, the kinds of employment, the places the owner will work
  in or work from, where the owner may work, the companies to leave out, and free notes.

### Pulling jobs

- The studio checks the job board of each watched company once a day.
- The studio records when it first saw a posting and when it last saw it. It does not trust the
  date that the company writes.
- When a posting leaves the board, the studio marks its job "Posting closed". The stage does not
  change.
- A model tags each posting once, when the studio first reads it.
- Code filters the new postings. It uses the tags and the preferences: the level, the kind of
  work, the place, and the companies to leave out.
- A posting that passes the filter becomes a job at the stage Found. The studio then rates its
  fit (see [Fit](fit.md)).
- The list shows found jobs with the highest score first.

### Stages

- A job has one stage: Found, Saved, Applied, Interviewing or Closed.
- Found means the studio pulled it and the owner has not chosen yet. A job that the owner adds
  starts at Saved.
- Only the owner moves a job to another stage.
- A closed job has a reason: Offer, Rejected, No reply or Not for me. The list hides closed jobs
  until the owner asks for them.
- "Not for me" closes a found job.

### Deleting

- Deleting a job deletes its fit rating and its resume. The studio asks first.
- The studio does not pull again a posting whose job the owner deleted or closed.
- "Stop watching" ends the daily check of that company. Its jobs stay.

## Open questions

1. Which job boards must the studio read first? The earlier build read Greenhouse, Lever and
   Ashby.
2. Should the studio tell the owner when an applied job has had no reply for some days?
