# UX thesis

Every screen protects one truth: one copy of the owner's work drives the public page, the studio, every resume, and every fit rating without a publish step or invented facts.

[Product intent](../contributing/project-intent.md) sets the goals and guarantees. [DESIGN.md](../../DESIGN.md) sets the visual rules.

## Reference product

Follow the [workspace reference](./workspace.md): a calm desktop rail and phone tab bar with only the active route mounted. Lists load lightweight paginated rows from SQLite and defer full 20 KB job postings and resume documents until the owner opens a detail screen.

## Screens

| Screen                                     | Task                           | First useful content                                     | Next decision                                          |
| ------------------------------------------ | ------------------------------ | -------------------------------------------------------- | ------------------------------------------------------ |
| Public page (`/`)                          | Learn about the owner          | SSR headline, pitch, highlights, links                   | Ask the public chat or download `/resume.pdf`          |
| Home (`/studio`, default)                  | Capture work and ask questions | Home chat composer, recent thread, alert count           | Send message, inspect added facts, open alerted job    |
| Jobs (`/studio/jobs`)                      | Triage matching jobs           | Paginated job+fit rows sorted by score/date              | Filter, search, open job detail, or add job            |
| Job detail (`/studio/jobs/:id`)            | Evaluate and apply             | Fit rating, prompt alerts, posting summary               | Rate, generate resume/prep, advance stage, add contact |
| Add job (`/studio/jobs/add`)               | Capture a listing              | URL or typed posting form                                | Save job and queue posting read                        |
| Watching (`/studio/jobs/watching`)         | Manage discovery               | Watched companies, preferences, sources                  | Pull now, toggle sources, edit rules                   |
| Applications (`/studio/jobs/applications`) | Track active applications      | Paginated stage list and counts                          | Update stage, notes, or follow up                      |
| Companies (`/studio/companies`)            | Browse directory and openings  | Paginated 1,599-company directory and Available Jobs tab | Search, filter watched/sector/size, open company       |
| Company detail (`/studio/companies/:id`)   | Inspect employer               | Metadata, apply guide, openings, company jobs            | Check apply guide, watch, add contact                  |
| Bank (`/studio/bank`)                      | Browse career record           | Roles and projects tree                                  | Open role/project, add work, import, credentials       |
| Role (`/studio/bank/role/:id`)             | Maintain role                  | Role dates, kind, website, attached projects             | Edit role or add project                               |
| Project (`/studio/bank/:id`)               | Keep grounded evidence         | CARL fields, tech chips, facts, Private toggle           | Edit, add fact, apply coach suggestion                 |
| Credentials (`/studio/bank/credentials`)   | Maintain education/certs       | Education and certification rows                         | Add, edit, or delete entry                             |
| Bank import (`/studio/bank/import`)        | Ingest evidence                | Import v1 JSON box and GitHub repo miner                 | Preview duplicates and import                          |
| Profile (`/studio/profile`)                | Edit public identity           | Headline, pitch, bio, links                              | Save changes immediately to `/`                        |
| General resume (`/studio/profile/resume`)  | Build public resume            | Shared ResumeWorkbench and snapshots                     | Edit, save snapshot, export Text/PDF/DOCX/Resumx       |
| LinkedIn (`/studio/profile/linkedin`)      | Maintain LinkedIn copy         | Grounded section drafts                                  | Generate, edit, copy                                   |

## Honest states

- Show authorized content immediately. Reserve space for missing data. Only a successful read can show an empty state with a reason and next step.
- On refresh failure, keep permitted content and offer a safe retry. Remove restricted data when access ends.
- Mark [writes](../principles/local-first.md#writes) pending until confirmed. Keep a waiting editor open and prevent repeat submission. After refusal, restore confirmed values, retain permitted input and explain recovery.
- Protect drafts on dismissal. Canceling a destructive action changes nothing.

## What users never see

Keep architecture terms and raw vendor errors out of the interface. Log diagnostics for operators.

## Voice and copy

Direct, calm, factual, sentence case. Label every action with a verb and its result. Show evidence links behind every resume and fit claim.

## Done

A visible change is done when it matches the [product genome](./genome.md) and [spatial archetypes](./archetypes.md), uses design-system components and tokens on both 390×844 phone and 1440×900 desktop viewports, keeps every state honest (loading skeleton, empty reason, error retry, pending write), preserves keyboard and screen-reader access, passes its journey without horizontal overflow, optical findings, or layout shift above budget, and ships with inspected screenshots or filmstrips.
