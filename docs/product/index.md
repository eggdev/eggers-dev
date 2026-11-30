# Product documentation

> Draft for the owner's review, 2026-11-20.

These documents say what the product is, what each feature is, and what each feature produces.
They do not say how a feature works inside. The repository holds no code. A build starts from
these documents.

## The product

The product holds one body of information about the owner, and two surfaces use it.

The information has two parts. The profile says who the owner is. The knowledge bank holds the
owner's work as roles, projects and facts.

The public page is the surface that anyone can open. It shows the profile, and a chat there
answers questions about the owner's work. The studio is the owner's surface. The owner adds to
the information there, and the studio uses the same information to rate jobs and write resumes.

```
    +------------------------------------------+
    |         The owner's information          |
    |                                          |
    |   Profile            Knowledge bank      |
    |   who the owner is   roles > projects    |
    |                      > facts             |
    +------------------------------------------+
            |                        |
            v                        v
       Public page                Studio
    shows the profile,       Home chat, jobs,
    answers questions        fit, resumes
```

## The features

| Feature        | What it produces                                                                        | Document                                                 |
| -------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Profile        | The owner's name, headline, contact details, pitch and voice, shown on the public page. | [features/profile.md](features/profile.md)               |
| Knowledge bank | The owner's work as roles, projects in four parts, and facts.                           | [features/knowledge-bank.md](features/knowledge-bank.md) |
| Public page    | Answers to a visitor's questions, from the bank, in the owner's voice.                  | [features/public-page.md](features/public-page.md)       |
| Home           | A chat and a few canned actions that add to the information.                            | [features/home.md](features/home.md)                     |
| Jobs           | A list of jobs pulled from company job boards, best fit first.                          | [features/jobs.md](features/jobs.md)                     |
| Fit            | A score, a recommendation, strengths and gaps for one job.                              | [features/fit.md](features/fit.md)                       |
| Resume         | A resume written for one job.                                                           | [features/resume.md](features/resume.md)                 |

[glossary.md](glossary.md) fixes one word for each thing.

## Three principles

1. There is one copy of the information. The owner edits it in the studio, and the public page
   shows the change. No surface keeps its own version.
2. Nothing invents a number, a title, a date or an employer. A resume, a fit rating and a chat
   answer say only what the information holds.
3. The profile is always public. Everything in the bank is open to the public chat unless the
   owner marks it "Private". The jobs, the fit ratings and the resumes are never on the public
   page.

## Later

- Outreach: finding a person at a company and drafting a message to them.
- Interview prep: stories to say aloud, and practice.

## How a feature document is built

Each feature document has three parts: what it is, what goes in, and what comes out. A word in
quotation marks is the label that the screen shows.

This repository is public. These documents must not hold anything about the owner's career.
