# 0008: No build-time render of the public page

- **Status:** accepted
- **Date:** 2026-11-21

## Context

The [owner edits the profile](../architecture/owner-edits-profile.md) journey
says that a visitor sees a profile edit at once, with no publish step. The
first prototype of the public page rendered at build time, with the `+ssg`
suffix. A page from the build shows the profile as it was at the last build.
One 1.27.1 cannot rebuild one page on request.

## Decision

The server renders the public page for each request, with the `+ssr` suffix.
Its loader reads the profile on each request and returns only what a visitor
may see. The studio stays a single-page app that renders in the browser.

The product does not render the public page at build time. It does not put a
shared cache in front of the page either. The loader sets
`Cache-Control: private, no-cache`, so each request reaches the server.

## Consequences

A profile edit shows on the next load, and the page needs no build or publish
step. The HTML holds the profile before any script runs, so a link preview and
a search engine read it.

Each visit waits for the server and for the read of the profile. When the API
sleeps, the first visit after it also waits for the API to wake. See
[decision 0007](./0007-one-platform-runs-the-code.md).

A shared cache would need a purge on each profile save. Build it as a short
`s-maxage` on the page and a purge of its address when the API saves the
profile.

**Revisit if:** a visitor waits more than one second for the first byte of
the public page, at the 75th percentile of a week.
