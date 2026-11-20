---
title: Studio app shell
status: proposed
date: 2026-11-20
issue: ''
screen: apps/app/app/index.tsx
prototype: apps/app/lib/proposals/app-shell.tsx
gallery: /proposals/app-shell
directions: [today, a, b, c]
adopted: ''
decided: ''
retired: ''
---

# Studio app shell

## Problem

The owner uses the studio to tell Home about their work, then to check the
knowledge bank, the jobs and the profile. The studio has no shell yet. Today
is the home screen of the template, with one link to the notes. The shell
decides how the owner moves between Home and the other three places. The
[owner adds work](../../contributing/architecture/owner-adds-work.md) journey
leaves this question open.

Each direction shows Home with the same sample chat: two messages, one
question for you, the three canned actions and the chat input. The people and
companies are invented. The bank holds a long project title, and Jobs shows
the empty case of no new jobs.

## Directions

### Today

The template home screen: a bar with the product name, a heading, one line of
text and an "Open notes" button. It has no place for the studio.

### A: Sidebar

The bet: the four places are always in view, so the owner moves in one press
and always knows where they are. The cost is a column of width on a desktop
and a tab bar on a phone, which leave less room for the chat.

At desktop width a column of 11.5 rem holds the owner's name and the four
places. The content sits on a raised panel beside it, as in Linear. On a phone
the places move to a tab bar at the foot of the screen.

### B: Chat is the app

The bet: the chat is the product, so Home is the whole screen and the owner
talks first. The cost is one more press to reach a place, and no view of
where the owner is outside Home.

Home is one centered column with no menu. A short row under the chat input
opens the knowledge bank, Jobs or Profile. Each place opens as a full screen
with a "Back to Home" button.

### C: Top bar, docked chat

The bet: the owner can talk to the studio from every place, such as asking
about a job while the job list is open. The cost is a bar at the top and a
dock at the foot of every place, which leave less room for the place itself.

A slim bar at the top holds the owner's name and the four places. The chat
input stays docked at the foot of every place. The canned actions join the
dock on Home.

### New components

Each direction uses the same new components in `packages/design-system/ui/`:

- `Nav` and `NavItem`: a group of places as a side column, a tab bar or a top
  row. The chosen place has a fill, a heavier weight and the full text color.
- `ChatMessage`: a message from the owner, a reply from the studio, or a
  question for you.
- `ChatInput`: the chat field with its send button. Enter sends.

A canned action is a small quiet `Button` with the pill radius. The theme adds
the roles `selected` and `fg-subtle`, and `Text` adds the `subtle` tone.

## Screenshots

The proposal PR holds them, in the dark scheme at 390 px and 1280 px, and
direction A in the light scheme too. Direction C also has the Jobs place, to
show the docked chat outside Home. Run the dev servers and open
`/proposals/app-shell?d=a` to see a direction. Change the letter, or add
`&place=jobs`, to see another one.

## Decision

## Spec
