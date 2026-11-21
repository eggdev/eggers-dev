---
title: Studio app shell
status: proposed
date: 2026-11-20
issue: ''
screen: apps/app/app/index.tsx
prototype: apps/app/app/proposals/app-shell+spa/_layout.tsx
gallery: /proposals/app-shell
directions: [today, workbench, studio-shell]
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

Each direction uses the same invented sample content. It holds the longest
role and project names, a job title that takes two lines, 40 jobs and 40
facts. Jobs has an "Applied" view with no rows, and the profile has an empty
phone field.

## Directions

### Today

The template home screen: a bar with the product name, a heading, one line of
text and an "Open notes" button. It has no place for the studio. It is the
baseline, at `/`.

### Workbench

Axis: places first. The bet: the four places are always in view, so the owner
moves in one press. The cost is a shell drawn from one route with no real
stacks, and a chat that lives on Home only.

A side column holds the owner's name and the four places, with their counts.
On a phone the places move to a tab bar. It stays as the one comparison for
the studio shell, at `/proposals/app-shell-workbench`.

### Studio shell

Axis: a native-quality shell with real routes. The bet: the owner can talk to
the studio from any screen, and each place keeps its position like a native
app. The cost is the most code, and a chat input that takes a line at the foot
of each screen.

Linear's app shell is the visual reference. On a desktop the sidebar sits on
the canvas with no edge. The content is one rounded panel, inset 8 px from
the window. The panel has a 44 px header, a body that scrolls, and the agent
chat input at its foot. On a phone the panel fills the screen, and a native
style tab bar sits under it.

Home is the conversation, with the three canned actions over the input. In
another place the input is one compact line, and its placeholder names the
place. A message sent there goes into the Home chat, and the shell opens Home.

Each place is a tab, and each tab holds a stack. Jobs pushes a job, then its
resume. The knowledge bank pushes a project. A tab keeps its pushed screen
while the owner opens another.

"View public page", in the sidebar and in the profile, is a plain link. It
leaves the studio and opens the public page at `/proposals/public-page`. The
public page has no sidebar, no tab bar and no studio chat. It shows the
profile, then a public chat with suggested questions and canned answers. An
answer uses no fact marked "Private". The browser Back button returns to the
studio.

The studio routes live in `apps/app/app/proposals/app-shell+spa/`, so the
browser renders them. The public page is
`apps/app/app/proposals/public-page+ssr.tsx`. The server renders it for each
request, so a profile edit shows on the next load. Its loader returns the
public profile and the suggested questions, and the chat works once the
script loads. The chat speaks as the owner, in the first person. Each answer
carries the label "Robin, written by AI", and the page says that an AI writes
the answers and can be wrong. Its code is in
`apps/app/lib/proposals/public-page/`.
On the web, One's
headless `Tabs` and `Stack` keep the state, and the shell draws the frame. A
native build uses One's `Tabs` and a native `Stack` in each tab. `NativeTabs`
needs two native modules, so it waits for the owner's approval.

It adds `Icon`, `shell.tsx` and a press helper to the design system. It adds
a compact size to `ChatInput` and `Button`, and flush rows to `List`. It
rewrites `NavItem`, so the current place keeps its font weight. It adds the
`text-micro` role for tab labels.

### Rejected directions

The owner rejected three directions on 2026-11-20: Workbench, Front door and
Companion. They differed in arrangement, but none had the quality of shell
that the owner wants. The owner's words: "we can do better with most of these
designs." Front door and Companion are deleted. Workbench stays as the one
comparison, because the record needs two directions besides today.

## Screenshots

The folder `test-results/proposals/app-shell/` holds them, in the dark scheme
at 1440 px and 390 px, with one light image. Run the dev servers and open
`/proposals/app-shell`. A deep link such as `/proposals/app-shell/jobs/job-0`
opens one screen, and `?stage=applied` on Jobs opens the empty view.

## Decision

## Spec
