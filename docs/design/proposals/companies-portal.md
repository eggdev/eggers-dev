---
title: Companies portal
status: current # proposed | adopted | current | historical
date: 2026-12-11 # the day the proposal opened
issue: '#154' # the GitHub issue for the work
screen: features/studio/screens/companies-screen.tsx
prototype: ''
gallery: ''
directions: [today, a, b, c]
adopted: a # the chosen letter, once adopted
decided: 2026-12-11 # the date of the owner's choice
retired: '' # historical only: why, or the record that replaced it
---

# Companies portal

## Problem

The owner uses Studio's Companies place to discover employers, spot fresh software engineering openings, judge company size and workplace fit, and send strong roles into Jobs to prepare applications. Today's screen is a 25-row paginated alphabetical list showing only name, website or provider, and `Watching`: it hides hiring velocity, newest posting dates, software role counts, company headcount, Studio fit ratings, and any inline path from company discovery to application queuing.

## Data audit

An audit of `packages/jobs/contract/companies.txt` (`1,588` companies), `packages/jobs/service/catalog.txt` (`5,561` additional public boards), live public ATS APIs, and public company metadata shows what real signals can populate this portal without paid third-party data APIs or scraping restricted sites:

| Signal                            | Coverage & source                                                                                                                                                                              | Freshness & accuracy                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Live-readable ATS boards          | `741` of `1,588` directory companies (`384` Ashby, `301` Greenhouse, `56` Lever) plus `5,561` catalog boards                                                                                   | Live public JSON endpoints already supported by `packages/jobs/service/postings.ts`                                                                                                                                                                                                                                                                                                  |
| Non-feed companies                | `141` other ATS (`91` Workday, `15` iCIMS, `9` SmartRecruiters, `9` Workable, `8` Rippling, `4` Recruitee, `3` Teamtailor, `1` BambooHR, `1` Lever EU), `417` careers pages, `289` domain-only | Surface honestly as external careers links + any roles already tracked in Studio                                                                                                                                                                                                                                                                                                     |
| Newest SWE posted date            | Greenhouse `first_published` (present without HTML body), Lever `createdAt`, Ashby `publishedAt`                                                                                               | Exact timestamp per opening; never substitutes `updated_at` edits                                                                                                                                                                                                                                                                                                                    |
| Software role count & departments | Greenhouse `/departments` + title match, Lever `categories`, Ashby `department` & `team`                                                                                                       | Counts SWE vs total open roles (`0 SWE` boards remain distinguishable)                                                                                                                                                                                                                                                                                                               |
| Workplace & pay transparency      | Ashby `isRemote`/`workplaceType`/`compensationTierSummary`, Lever `workplaceType`/`salaryRange`, Greenhouse `location` + single-job `pay_input_ranges`                                         | Present wherever employers disclose location type or pay                                                                                                                                                                                                                                                                                                                             |
| Studio local DB state             | `WatchedCompany` (`lastPostingCount`, `lastReadAt`), tracked `Job` stages, AI `Fit` scores (`Apply`/`Maybe`/`Skip`), matched bank skills                                                       | Zero network cost from `packages/jobs/contract/jobs.ts`                                                                                                                                                                                                                                                                                                                              |
| Company size (headcount)          | SEC EDGAR `EntityNumberOfEmployees` for US public firms + Wikidata `P1128` + company site/disclosure metadata                                                                                  | Live Wikidata probes (`stripe.com` `8,000`, `anthropic.com` `5,300`, `cloudflare.com` `2,440`) leave startups/private firms sparse or stale (`figma` `324`, `linear`/`1password` missing). Pair verified size bands (`Startup <100`, `Growth 100–500`, `Mid-size 500–2k`, `Enterprise 2k+`, `Unknown` when unverified) with live `openings` footprint rather than guessing headcount |

## Directions

### Today

Axis: flat alphabetical index. Copies `features/studio/screens/companies-screen.tsx` (`name`, `domain || provider`, optional `Watching`, search by name or website, and pagination — using 8 rows per page in the 22-company sample dataset so pagination controls appear as they do for 1,588 companies). Zero size, freshness, software-role, or application actions appear until opening a company and waiting for a live board read.

### A: Hiring Radar

Axis: momentum-first company list with inline software role drawers. Ranks companies by newest software postings, software/total role counts, size band, workplace, pay summary, and Fit score, letting the owner expand a company row in place to inspect matching SWE roles and click `Add to Jobs` or `Watch` without leaving the directory.

The bet: makes scanning hiring velocity and jumping into top SWE roles at a single company effortless while preserving the familiar single-column Studio rhythm; the cost is longer vertical rows and one-company-at-a-time expansion.

Design-system note: reuses `@repo/design-system/ui/shell`, `nav`, `text-field`, `select`, `switch`, and `button`; adopting `MetaTag` recommends extracting a shared `Badge` / `Tag` primitive into `packages/design-system/ui/`.

### B: Triage Desk

Axis: split-pane master–detail workbench and batch apply queue. Pairs a compact filterable company rail (`Size`, `Newest SWE`, `Workplace`, `SWE roles only`) on desktop with an instant Company Dossier and per-company role cards (`Queue for apply`, `Watch board`), plus an `Apply queue (N)` batch review view; on mobile (`390 px`), selecting a company pushes the full-screen dossier with a back action.

The bet: turns company exploration into an inbox-style triage session where dozens of companies can be reviewed cleanly without losing scroll position or hopping routes; the cost is narrower desktop columns and higher density.

Design-system note: split master–detail container (`desktop:w-80` list beside scrolling detail) would benefit from a shared split-pane pattern if reused elsewhere in Studio.

### C: Openings First

Axis: role-stream first, company size as a primary lens. Inverts the hierarchy so `Live SWE stream` shows newest software roles across all live-readable companies with company size, provider, pay, Fit score, `Watch`, and `Add to Jobs` directly on each row, while `By company size` groups employers into `Startup (<100)`, `Growth`, `Mid-size`, `Enterprise`, and `Size unknown` brackets that drill straight into a company-scoped stream.

The bet: reaches actual software job postings and `Add to Jobs` in zero company-level clicks while letting company size filter or organize every result; the cost is a busier filter shelf (size, freshness, engineering track, workplace, watched-only) and less company-level summary per card unless switching to `By company size`.

Design-system note: same `Badge` / `Tag` primitive for inline metadata chips.

## Screenshots

Attached in the proposal pull request (captured at `1440×900` desktop and `390×844` phone across Today and Directions A, B, and C).

## Decision

Adopted Direction A (`Hiring Radar`) refined as a sortable Data Table with an expandable nested table of each organization's jobs, pulling semantic status tint roles, `Badge`, `Skeleton`, and `Table` primitives adapted from the Clutch design system:

> "Yeah lets do A but more data table with a nested table of the jobs associated with the org - take a look at the Clutch design system, pull in some stuff from there that you need"

## Spec

- **Design system primitives & tokens (`packages/design-system/ui/`):** Added opaque WCAG-AA light/dark tint pairs (`table-head`, `info-tint`/`info-fg`, `success-tint`/`success-fg`, `warning-tint`/`warning-fg`, `error-tint`/`error-fg`), `--container-6xl`, `transition-row`, `Badge`, `Skeleton`, cross-platform `Table` (`TableFrame`, `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead` with `aria-sort`, `TableCell`, `TableExpandedRow`, `TableFooter`), and Lucide sort/chevron icons (`chevron-down`, `arrow-down`, `arrow-up-down`).
- **Employer size & hiring signals (`packages/jobs/`):**
  - Shared `isSoftwareRole(title, department)` classifier (`packages/jobs/contract/software-roles.ts`).
  - Public employer size/headcount/HQ/sector enrichment from Wikidata (CC0) and SEC EDGAR (`tools/company-metadata.ts` -> `packages/jobs/contract/company-metadata.txt`, 871 domains, 306 verified headcounts).
  - Disclosed `pay` added optionally to `BoardOpening` (`packages/jobs/contract/board-openings.ts`).
  - Persisted and synced `BoardSummary` record (`packages/jobs/contract/board-summaries.ts`, `jobs_board_summaries` SQLite table via Drizzle migration) updated on on-demand board reads, hourly watch pulls, and daily directory catalog sweeps.
- **Production Companies portal (`features/studio/`):**
  - Lenses (`All`, `Fresh SWE`, `High Fit`, `Watching`, `Live boards`), keyword search, size/freshness/workplace/`Software roles only` filters, and sortable Data Table columns (`Company`, `Size`, `Roles`, `Newest SWE`, `Workplace & Fit`).
  - Inline expandable drawer per org showing a nested `Table` of that org's jobs (live openings on Greenhouse/Lever/Ashby loaded on demand, Studio tracked stage + Fit scores, disclosed pay, inline `Software only` filter, and 1-click `Add to Jobs`), plus inline `Watch` / `Watching` toggle and responsive compact phone rows.
