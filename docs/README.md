# Product documentation

> Draft for the owner's review, 2026-11-20. Nothing here is final until the owner has read and
> edited it.

These documents are the specification of the product. The repository holds no code. A build
starts from these documents alone.

## The product

The product holds one body of information about the owner, and two surfaces use it.

The information has two parts. The profile says who the owner is: a name, a headline, how to
reach them, a short pitch and their voice. The knowledge bank holds the owner's work as roles,
projects and facts.

The public page is the surface that anyone can open. It shows the profile, and a chat there
answers questions about the owner's work from the bank. The studio is the owner's surface. The
owner adds to the information there, and the studio uses the same information to rate jobs and
write resumes.

There is one copy of the information. The owner edits it in the studio, and the public page shows
the change.

Three things are new in this product. The build has to protect them.

- The knowledge bank holds separate facts, and each fact shows where it came from. A separate fact
  can be cited, corrected and used again.
- A project has four parts, called CARL: Context, Action, Result, Learning. The Learning part is
  the insight that the owner can share.
- The public page answers questions. A visitor asks instead of reading a long page.

## The features

| Feature | What it is | Document |
| --- | --- | --- |
| Profile | Who the owner is. It is always public. | [features/profile.md](features/profile.md) |
| Knowledge bank | The owner's work, kept as roles, projects and facts. | [features/knowledge-bank.md](features/knowledge-bank.md) |
| Public page | The surface anyone can open. It shows the profile and answers questions. | [features/public-page.md](features/public-page.md) |
| Home | The front door of the studio: one chat input and a few canned actions. | [features/home.md](features/home.md) |
| Jobs | The jobs the studio pulls from company job boards, and the ones the owner adds. | [features/jobs.md](features/jobs.md) |
| Fit | The rating of the owner against one job. | [features/fit.md](features/fit.md) |
| Resume | The resume the studio writes for one job. | [features/resume.md](features/resume.md) |
| Outreach | Later. Finding a person at the company and writing to them. | [features/outreach.md](features/outreach.md) |

[glossary.md](glossary.md) fixes one word for each thing.

## How the features fit together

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

A change moves through the product in three steps.

1. The owner tells the Home chat something, or edits the profile or the bank by hand.
2. The information changes at once, and the public page shows the change.
3. A fit rating or a resume that cites a changed fact says that the bank has changed since it was
   written. The owner chooses whether the studio writes it again.

## The rules that hold everywhere

Every feature has to keep these rules.

1. There is one copy of the information. No surface keeps its own version of the profile or the
   bank.
2. Nothing invents a number, a title, a date or an employer. A number appears in a resume or a
   chat answer only as a fact in the bank states it.
3. A resume and a fit rating cite facts. The owner can open each fact.
4. Every fact shows where it came from. The owner told it, or the studio read it from a source
   that the owner gave.
5. The owner's word wins. What the owner says goes into the bank with no review step. A correction
   by the owner replaces what the studio read, for good. The studio never writes over text that
   the owner typed or edited, unless the owner asks.
6. The information is built only from what the owner gives. The studio does not research the
   owner on the open web.
7. Only the owner changes the information, and only in the studio.
8. The public page uses the profile and the bank. It leaves out what the owner marked "Private".
   It does not use the jobs, the fit ratings, the resumes or the Home chat.
9. The studio says when it does not know. A fit rating says how sure it is.
10. The owner can read, export and delete everything. A deleted thing is gone and does not come
    back.
11. Slow work runs in the background. Slow work is anything that takes more than about 10
    seconds. The screen that started it shows its state, and Home says what finished.

## The order to build in

This order is a proposal. Each stage is useful without the next one.

| Stage | What it adds |
| --- | --- |
| 1 | Profile, Knowledge bank, Home |
| 2 | Public page |
| 3 | Jobs that the owner adds, Fit, Resume |
| 4 | Jobs that the studio pulls from watched companies |
| 5 | Outreach |

## Not in these documents

- Interview prep: stories to say aloud, practice and practice questions.
- Finding companies from news of funding or launches, when they have posted no job.
- A product for many users, with plans and payments. The product has one owner.
- The look of the screens: colour, type, spacing and layout.

## How a feature document is built

Every feature document has the same four parts, in the same order. The public page document has
one more part, "What a visitor can do".

| Part | What it holds |
| --- | --- |
| What it is | What the feature is and why it exists, in a few sentences. |
| What the owner can do | The actions. A word in quotation marks is the label that the screen shows. |
| Rules | What the feature has to do. Each rule is one statement that is true or false of a build. |
| Open questions | What the owner has not decided. |

A rule names who acts. The actor is the owner, the studio, code or a model. "Code" means a fixed
check that gives the same result every time. "A model" means text that a language model wrote,
which can be wrong.

## How to edit these documents

- Change a word in the glossary first. Then change it everywhere it is used.
- When the owner answers an open question, write the answer into Rules and delete the question.
- State a rule in one feature document only. This README sums the rules up and adds none.
- This repository is public. These documents must not hold anything about the owner's career.
