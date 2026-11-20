---
title: Studio app shell
status: proposed
date: 2026-11-20
issue: ''
screen: apps/app/app/index.tsx
prototype: apps/app/lib/proposals/app-shell.tsx
gallery: /proposals/app-shell
directions: [today, workbench, front-door, companion]
adopted: ''
decided: ''
retired: ''
---

# Studio app shell

## Problem

The owner uses the studio to tell Home about their work, then to check the
knowledge bank, the jobs and the profile. The studio has no shell yet. Today
is the home screen of the template, with one link to the notes. The shell
decides what Home is, and how the owner reaches the other three places. The
[owner adds work](../../contributing/architecture/owner-adds-work.md) journey
leaves this question open.

The three directions differ in what comes first. Workbench puts the places
first. Front door puts one empty launcher first. Companion puts the
information first, and the chat follows the owner.

Each direction uses the same invented sample content. It holds the longest
role and project names, a job title that takes two lines, 40 jobs and 40
facts. Jobs has an "Applied" filter with no rows, and the profile has an
empty phone field.

Each direction fully works. A message gets a canned reply from the studio.
"Add a project" asks for Context, then Action, Result and Learning.
"Add a job" asks for a posting. "Show new jobs" lists the new jobs with their
scores. The two answers to the question for you each get a reply.

## Directions

### Today

The template home screen: a bar with the product name, a heading, one line of
text and an "Open notes" button. It has no place for the studio. Open it with
`?d=today`. It is the baseline, so it is not in the picker.

### Workbench

Axis: places first. The bet: the four places are always in view, so the owner
moves in one press and always knows where they are. The cost is a column of
width on a desktop, a tab bar on a phone, and a Home that looks like a chat
app.

A side column holds the owner's name and the four places, with the fact count
and the count of new jobs. Home is one place among four. It holds the chat with
its history, the question for you at its end, the canned actions as small
pills and the input. On a phone the places move to a tab bar.

### Front door

Axis: a launcher, empty first. The bet: the owner meets one calm question and
one large input, so the first step is obvious. The cost is one more press to
reach a place, and no view of where the owner is.

Home shows a greeting, a large input and the three canned actions as full
choices, each with one line that says what follows. No history shows until
the owner talks. A "Go to" row opens the knowledge bank, Jobs or Profile, and
so does a typed word such as "jobs". Each place fills the screen and has a
way back. Once the owner talks, Home turns into the chat, and "New chat"
returns to the empty launcher.

### Companion

Axis: content first, the chat follows. The bet: Home shows what changed, and
the owner can ask about any place while it is open. The cost is a busy Home
and a chat that takes width on a desktop and a dock on a phone.

Home is a digest: the new jobs with their scores, the facts added lately and
the question for you. A bar at the top holds the four places. On a desktop the
chat is a panel beside every place. On a phone it is a docked bar that opens
into a sheet when the owner sends a message.

### Components

Each direction uses the design system components `Nav`, `NavItem`,
`ChatMessage`, `ChatInput`, `Button`, `List` and `Text`. A canned action is a
quiet `Button`: a small pill in Workbench and Companion, and a full row with a
second line in Front door. No direction needs a new component.

## Screenshots

The folder `test-results/proposals/app-shell/` holds them, in the dark scheme
at 390 px and 1280 px. Each direction also has one place other than Home. Run
the dev servers and open `/proposals/app-shell`. Keys 1 to 3 and the arrow
keys switch the direction, and `?v=2` in the address keeps the choice. Add
`&place=jobs` to open a place other than Home.

## Decision

## Spec
