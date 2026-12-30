---
title: Writing on Eggers.dev
status: current
date: 2026-12-29
issue: ZAG-59
screen: features/public-page/model/public-page-html.ts
directions: [today, a, b]
adopted: a
tasteEntry: T-004
decided: 2026-12-29
---

# Writing on Eggers.dev

## Choose

Which direction fits how you want to write and publish, A or B?

Recommended: **A**, because readers can scan recent posts and the owner can open a draft in a dedicated editor.

|                    | Thesis                                                                                         | Optimizes                                               | Gives up                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Today              | The public page has a profile and chat, and Studio has no place to write a post.               |                                                         |                                                                                     |
| A: Writing library | Give visitors a list of recent posts and give the owner a separate post list and editor.       | Finding a post or draft, even as the collection grows.  | Opening a draft takes one more click.                                               |
| B: Latest first    | Give the newest article pride of place and keep the Studio list next to the editor on desktop. | Starting with one article and resuming a draft quickly. | Earlier posts need a second click and the list takes space from the desktop editor. |

Phone and desktop renders are attached to [the adoption pull request](https://github.com/eggdev/eggers-dev/pull/224).

## Problem

Brendan needs a place to write about his opinions and the work he has built. Visitors need to find the published posts from the homepage and read them on a link they can share. Each post needs its own search and sharing settings.

## Directions

**A. Writing library.** A right rail holds up to five recent post titles and an All writing link. On phones, a hamburger opens the same list. Studio opens a triage stream with a New post action. Selecting a draft opens a separate focus surface with title, summary, body, draft actions and a collapsed Search and sharing section.

**B. Latest first.** The homepage leads with the latest post and links to the archive. Studio opens a focus surface with the current draft and a narrow post list on desktop. On a phone the post picker collapses above the editor.

Both Studio directions open Writing from Profile. Both directions give the article one reading column and a return link. Both keep saved drafts private until publishing and retain the editor input if a save is refused. The preview illustrates the public homepage, article and working editor with sample content.

## Publishing behavior

The two directions use the same publishing workflow. The owner can save a private draft, preview the rendered article, publish it, update the live post with a deliberate save, and return it to draft. The editor supports headings, links, lists, emphasis and code. A new post does not appear on the public site until publishing succeeds.

Search title and description default to the post title and summary. An optional hosted preview image and an indexing control live under Search and sharing. Draft URLs return 404. Published URLs have server-rendered metadata, and indexable posts appear in the sitemap.

[BaseHub's rich text editor](https://docs.basehub.com/blocks/primitives/rich-text) and [draft preview workflow](https://docs.basehub.com/documentation/nextjs-integration/environments-and-caching) informed the writing tools and the separation between drafting and publishing.

## Subtraction pass

Keep the homepage links in one column and omit category badges and cover art. Expose only the article title, summary and date for each public post. Studio keeps search and sharing controls under one disclosure. The separate editor in A has no persistent post rail. The post list in B collapses on a phone.

## Foundations review

| Direction | Before                                              | After                                                                          | Why                                                               |
| --------- | --------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Today     | Unconfigured profile screenshots                    | Populated Spotlight composition and current Studio Home screenshot             | Compare the same public surface and a representative Studio shell |
| A, B      | One linked article and a cramped archive            | Linked article titles with stacked summaries and dates                         | Each row has a usable target and fits the phone                   |
| A, B      | Link-styled disclosures and ambiguous sample states | Chevron buttons, named state frames, row-sized skeletons and a recovery action | Each example shows its state and next action                      |
| A, B      | Repeated landmarks and skipped headings             | View-specific structure and headings in order                                  | The full gallery works with landmark and heading navigation       |

Rounds: 2. The independent recheck approved both directions.

## Craft critique

| Direction | Observation                                              | Adjustment                                                                  | Lens                            |
| --------- | -------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------- |
| A         | The collection and editor read as one screen.            | Show a separate editor and a return link.                                   | Triage stream and focus surface |
| B         | The phone editor competed with the post list.            | Collapse the list into a post switcher.                                     | Document focus                  |
| A, B      | The authoring form omitted the proposed publishing path. | Show blank draft, preview, search and sharing, and published editor states. | Publishing workflow             |

## Decision

Brendan selected the Writing library with a revision on 2026-12-29. The homepage stays within the viewport. The desktop right rail holds recent Writing posts and the archive link, and scrolls independently of the main area. A hamburger opens Writing on a phone. Studio keeps the dedicated editor. A Projects section is a possible later addition.

## Spec

- Keep the profile or Spotlight conversation in the main column. Put Writing to its right at desktop widths. Give both columns their own scrolling area within the viewport.
- Display up to five published titles, newest first, and one All writing link. Hide Writing and its menu entry before the first post is published.
- On phones, the header opens the Writing links with a labeled hamburger button. The button reflects expanded state and remains reachable by keyboard.
- Give Writing a place in Studio's main navigation, with its own list and dedicated composer. Keep drafts private, preview before publishing, and expose per-post search and sharing controls.
- Keep the archive and article on their own server-rendered routes with direct links.
