---
title: Studio app shell
status: current
date: 2026-11-20
issue: ''
screen: apps/app/app/studio+spa/_layout.tsx
prototype: apps/app/app/proposals/app-shell+spa/_layout.tsx
gallery: /studio
directions: [today, workbench, studio-shell]
adopted: studio-shell
decided: 2026-11-21
retired: ''
---

# Studio app shell

## Problem

The owner uses the studio to tell Home about their work, then to check the
knowledge bank, the jobs and the profile. The studio had no shell. The home
screen of the template held one link to the notes. The shell decides what
Home is, and how the owner reaches the other three places. The
[owner adds work](../../contributing/architecture/owner-adds-work.md) journey
left this question open.

## Directions

### Today

The template home screen: a bar with the product name, a heading, one line of
text and an "Open notes" button. It had no place for the studio.

### Workbench

Axis: places first. The bet: the four places are always in view, so the owner
moves in one press. The cost is a shell drawn from one route with no real
stacks, and a chat that lives on Home only. A side column holds the owner's
name and the four places, with their counts. On a phone the places move to a
tab bar.

### Studio shell

Axis: a native-quality shell with real routes. The bet: the owner can talk to
the studio from any screen, and each place keeps its position like a native
app. The cost is the most code, and a chat input that takes a line at the foot
of each screen. Linear's app shell is the visual reference.

### Rejected directions

The owner rejected three directions on 2026-11-20: Workbench, Front door and
Companion. The owner's words: "we can do better with most of these designs."
Workbench stayed as the one comparison until the owner chose the studio shell.

## Screenshots

The journeys `studio-open` and `public-page-open` take the screenshots at
each journey device, in `features/studio/journeys/__screenshots__/` and
`features/public-page/journeys/__screenshots__/`. CI renders them, and
`mise exec -- bun run visual pull <pr>` stores them as the baselines.

## Decision

The owner chose the studio shell on 2026-11-21, in the session thread of the
T3 project `eggers-dev`. The question was "Do you want me to adopt them as the
real app: the public page at `/`, and the studio at `/studio`?" The owner's
answer: "Yes lets get them configured to be the real application". The shell
and the public page shipped in the same change, so the record is current.

## Spec

Each line holds at 1440 px and at 390 px unless it names one width. The
screens read the studio source. A development build reads invented sample
information, and a production build reads an empty source.

### Studio frame

- At 1440 px the sidebar sits at the left on the canvas, with no fill and no
  edge. From the top: the owner's initials and name, then Home, Jobs,
  Knowledge bank and Profile, then "View public page" at the foot.
- With no profile, the sidebar names "Studio" in place of the owner.
- Jobs shows the number of new jobs at its right, and Knowledge bank shows
  the number of facts.
- The content is one panel with a rounded edge, inset 8 px from the top, the
  right and the bottom of the window.
- At 390 px the panel fills the screen. A tab bar under it holds Home, Jobs,
  Bank and Profile, each an icon over its label.
- The current place has the selected fill and the same font weight as the
  others.
- Each screen has a 44 px header with its title, and at most one action at
  its right. A pushed screen shows its trail, such as "Jobs / Staff backend
  engineer". At 390 px the trail is a chevron and the screen under it.
- The body scrolls between the header and the footer. The footer holds the
  chat input.
- Each tab keeps its pushed screen and its scroll while the owner opens
  another tab. Back returns a list to the offset where the owner left it.

### Home

- The talk starts at the top of a 576 px column. The owner's messages sit at
  the right, and the studio's replies sit at the left under "Studio".
- The question for you follows the first talk, with one button for each
  answer.
- Over the input, one row holds the canned actions: "Add a project", "Add a
  job" and "Show new jobs". At 390 px the row scrolls sideways.
- "Send" is the one primary action.
- The reply to "Show new jobs" lists the new jobs as rows.
- Empty: with no chat, the body says "Your talk with the studio shows here",
  with one line on what the chat does.
- Chat not connected: no canned action shows. The line "The studio chat is
  not connected." sits over the input. The input has the raised fill, takes
  no text, and "Send" stays disabled.

### Other places

- Each place other than Home has one compact chat input at its foot. Its
  placeholder names the place, such as "Ask about these jobs…". A message
  sent there shows in the Home chat, and the shell opens Home.
- Chat not connected: the footer shows the same line and a disabled input,
  and the header action that starts a chat task does not show.
- Jobs: under the header, the stages All, New, Saved and Applied, each with
  its count. The rows come best fit first. Each row holds the score, the
  title, the company and the place, a "New" or "Saved" mark, and the
  recommendation at the right. At 390 px the title takes up to three lines over the company.
- Jobs empty, with no jobs and no chat: "No jobs yet". A line says that the
  daily pull of job boards is not set up. An empty stage names the stage,
  such as "You have not saved a job yet", with "Show all jobs".
- Job: the title, the company and the place come first. A raised box then
  holds the score out of 10, the recommendation and the summary. "Write a
  resume" in the box is the one primary action. Then the strengths, each with its fact and a link
  to its project, then the gaps.
- Resume: one line on the job it answers, then the resume on a raised
  surface, one block for each role. Each line says how many facts are behind
  it. "Copy text" is the one primary action, and it reads "Copied" for 1.5 s.
- Knowledge bank: a line with the counts, then each role as a heading that
  stays in view, with its projects under it. A private project shows the
  "Private" mark.
- Knowledge bank empty: "Your knowledge bank is empty", and a line that says
  the Home chat adds to it once the chat is connected.
- Project: the title, the role and its dates, then Context, Action, Result
  and Learning in order, then the facts, each private fact with its mark.
- Profile: "View public page" sits in the header. A line says that
  everything here is on the public page. Three groups follow: who you are,
  the contact details, and the owner's words. An empty field reads "Empty. It stays off
  your public page."
- Profile empty: the line says that the profile is empty, so the public page
  says that it is not set up.
- A job, a project or a resume that does not exist says so, and offers the
  list it belongs to.

### Public page

- The page has no sidebar, no tab bar and no studio chat. The server renders
  it for each request, and its HTML holds the profile before any script runs.
- One 576 px column holds the owner's name as the heading, then the
  headline. The contact details follow as underlined links, with the place
  after them, then the pitch.
- Under a line: "Ask about <first name>’s work", the note that an AI answers
  and can be wrong, the suggested questions, then the talk.
- Each answer carries the label "<first name>, written by AI". A suggested
  question that the visitor asked is disabled.
- The chat input stays at the foot of the window.
- Not set up: with no profile, the page shows "This page is not set up" and
  one line, with no chat and no contact details.
- The page title is the owner's name and headline.
