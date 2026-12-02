---
name: ats-systems
description: How applicant tracking systems really work, distilled from all 870 first-party help, admin and developer pages of Greenhouse, Lever, Workday (with HiredScore), Ashby and iCIMS. Covers resume parsing, candidate fields, application forms, knockout and auto-reject rules, recruiter search and filters, AI matching and grading, AI screening and opt-outs, duplicates and fraud, job posts, job-board feeds, public posting APIs and timing. Use when the user asks what an ATS does with a resume, what breaks parsing, which resume format or file type to export, what recruiters search and filter on, how knockout questions or AI match scores work, how to find new postings early from Greenhouse, Lever or Ashby boards, how a fit rating should model an ATS, or how Greenhouse, Lever, Workday, HiredScore, Ashby or iCIMS behave.
---

# ATS systems

This skill encodes what five applicant tracking system vendors publish about their own products: the Greenhouse, Lever and Ashby help centers, the Workday Administrator Guide (Recruiting) and HiredScore help, the iCIMS developer site and public articles, and the posting APIs of Greenhouse, Lever and Ashby. It is distilled from all 870 pages in those sections (Greenhouse 368, Lever 186, Workday 154, Ashby 123, iCIMS 39), fetched on 2026-12-01. Every claim cites its page as (`vendor/slug`); `references/article-index.md` links each slug to its URL.

## What this is for

Use this skill to answer, from the vendors' own docs, how an ATS treats a candidate: how it parses a resume, which fields it keeps, what auto-rejects an application, how recruiters search and filter, how AI scores and screens, how a posting reaches boards and APIs, and how long each step takes. Answer broad questions from the core list below plus the matching reference file. For a named page, feature or term, use `references/article-index.md` and `references/glossary.md`, then the theme file.

## The one-sentence thesis

> **An ATS acts only on what it can turn into structured data (parsed resume fields, form answers linked to fields, posting fields a board accepts), and its automatic decisions are fixed rules that people configure; the AI scores rank and label candidates, and the vendors say they never reject them.**

Everything else is a corollary of this.

## The core ideas

1. **The parser is the gate, and its limit is far below the upload limit.** Greenhouse cannot parse resumes over 2.5MB. Ashby accepts 50MB but uses only resumes of 16MB or less for search and autofill. Text-based DOC, DOCX and PDF files parse. Images, scans, columns, tables, headers and footers, and text boxes do not. (`greenhouse/unsuccessful-resume-parse`, `ashby/application-forms`, `lever/understanding-resume-parsing`, `references/resume-parsing.md`)
2. **A failed parse is silent.** The file stays attached but the fields stay empty. The candidate then drops out of parsed-field filters and gets no AI score: "Needs manual review" in Greenhouse, no grade in HiredScore. (`greenhouse/talent-matching-data-processing-faq`, `workday/hs-concept-spotlight`, `references/resume-parsing.md`)
3. **A record is one person plus one record per application, and only structured fields are searchable.** Name, contact details, location, education and links fill from the resume. Workday never parses Skills or Languages. A form answer counts across jobs only once it is linked to a field. (`lever/understanding-the-difference-between-candidate-profiles-and-opportunities`, `workday/concept-resume-parsing`, `greenhouse/link-custom-job-post-question-to-custom-field-on-candidate-profile`, `references/candidate-records.md`)
4. **Knockouts are fixed rules on Yes/No and select answers, checked once at submission.** Rules run in order and the first match wins. The rejection is silent to the team, and the email can be delayed. They bind only the vendor's own form: API, referral, agency, Indeed and invitation paths skip them. (`greenhouse/application-rules-overview`, `ashby/auto-reject-applications`, `workday/steps-automatically-advance-or-decline-candidates`, `references/screening-rules.md`)
5. **Identity is the email address.** Auto-merge, application limits and repeat-application blocks all key on an exact email match. Lever blocks a repeat application to the same posting ID for 6 months by default. Name, phone and LinkedIn matches only raise a flag. (`greenhouse/auto-merge`, `lever/blocking-repeat-applications`, `ashby/application-limits`, `references/duplicates-and-fraud.md`)
6. **What search reaches, and how it matches, differs by vendor.**
   - Greenhouse full-text search covers resumes, notes and scorecards, once its toggle is on.
   - Ashby searches resumes only, and NOT works only as `!` or `-`.
   - Greenhouse Talent Filtering needs exact keywords.
   - Lever's company, title, education and years-of-experience filters are computed from the parsed resume.

   (`greenhouse/search-candidates-using-boolean-queries`, `ashby/candidate-search`, `greenhouse/talent-filtering`, `lever/filtering-the-candidate-pipeline`, `references/search-and-filters.md`)
7. **AI matching reads the resume against the job description or a recruiter's calibration, not the form answers.**
   - Greenhouse: Strong, Good, Partial or Limited.
   - Lever: a percentage of skills with evidence found.
   - HiredScore: A to D, based on how many basic and preferred qualifications are met.
   - Ashby: one verdict per criterion.

   Each score is a sortable, filterable label that the vendor says never auto-rejects. (`greenhouse/talent-matching`, `lever/talent-fit-in-lever`, `workday/hs-reference-candidate-grades`, `ashby/ai-assisted-application-review`, `references/ai-matching.md`)
8. **Matching is semantic and capped, not keyword counting.** Greenhouse maps several resume terms to one calibrated skill, so "a longer list of matched terms doesn't always mean a higher match score". Lever says there is "no formula or set of 'boxes'". (`greenhouse/talent-matching-faq`, `lever/talent-fit-ai-brief`, `references/ai-matching.md`)
9. **AI screening informs and a human decides.** Failing a minimum qualification in an Ashby AI interview ends the interview, not the application. Opt-outs remove the score: per job in Greenhouse, across every job in iCIMS. (`ashby/ai-interviewer-instructions-for-use`, `greenhouse/operational-readiness-guide-talent-matching-policy`, `icims/understanding-how-the-icims-talent-cloud-can-support-the-nyc-automated-employment-decision-tools-legislation`, `references/ai-screening-and-oversight.md`)
10. **A job and its posts are separate objects.** "Unlisted" still takes applications by direct link. Confidential jobs stay off boards. A post with several locations becomes one board listing per location, capped at 7. (`ashby/job-postings`, `lever/understanding-the-differences-between-job-posting-states`, `lever/creating-and-managing-multi-location-postings`, `references/job-posts.md`)
11. **Boards pull feeds, and location is the usual reason a post is dropped.** Free posting is switched on for a whole board, not per job. Easy Apply rebuilds the form as screener questions and drops some answers and the tracking link. Source comes from a URL token (`gh_src`, `lever-source`, `?source=`), and the last click wins. (`greenhouse/free-job-posts`, `ashby/indeed`, `ashby/ziprecruiter`, `greenhouse/tracking-a-candidate-s-source`, `references/job-board-distribution.md`)
12. **Greenhouse, Lever and Ashby publish unauthenticated posting reads keyed by a board name. iCIMS and Workday document none.** The endpoints are `boards-api.greenhouse.io/v1/boards/{token}/jobs`, `api.lever.co/v0/postings/{site}` and `api.ashbyhq.com/posting-api/job-board/{name}`. None takes an updated-since parameter. Ashby includes unlisted jobs (`isListed`). Lever exposes only `published` postings. (`greenhouse/job-board-api`, `lever/postings-api`, `ashby/dev-public-job-posting-api`, `icims/dev-job-portal-api`, `references/public-posting-apis.md`)
13. **Everything downstream lags.** A free board listing can take up to 48 hours, and Lever's first Indeed or ZipRecruiter review up to 30 business days. Feeds refresh from hourly to three times a day. A closed job can stay listed until the next sync, and reposting does not make an ad fresh. (`greenhouse/free-job-posts`, `lever/enabling-and-using-the-indeed-job-feed-and-indeed-apply-integration`, `icims/dev-standard-xml-feed-job-boards`, `references/timing.md`)
14. **Fraud and duplicate tools flag, people decide, except blocklists.** Device, IP, email and phone signals produce a report. Greenhouse blocklisted applications never reach the pipeline and get no email. (`greenhouse/fraud-detection`, `greenhouse/operational-readiness-guide-spam-blocklist-policy`, `references/duplicates-and-fraud.md`)

## An application through the ATS, end to end

1. **Post**: the recruiter publishes a post for a job, choosing listed, unlisted, internal or confidential. (`references/job-posts.md`)
2. **Distribute**: the career site updates at once. Feeds and APIs carry the post to boards on their own schedules. (`references/job-board-distribution.md`, `references/timing.md`)
3. **Apply**: the candidate uses the vendor form or a board's Easy Apply. The source token is recorded. (`references/application-forms.md`)
4. **Parse**: the resume becomes fields, or stays an attachment only. (`references/resume-parsing.md`)
5. **Match identity**: an exact email match merges the application into an existing record, or a limit blocks it. (`references/duplicates-and-fraud.md`)
6. **Screen**: knockout and routing rules run, then the AI label is computed from the parsed resume. (`references/screening-rules.md`, `references/ai-matching.md`)
7. **Review**: recruiters sort by the label and search or filter on structured and parsed fields. (`references/search-and-filters.md`)
8. **Decide**: a person advances or rejects. The reason is stored, and the email may be delayed or skipped. (`references/screening-rules.md`)

## Reference files

- **`references/resume-parsing.md`**: accepted and parseable file types, parse and upload size limits, layouts that break parsing, which fields fill, languages, where parsed text goes.
- **`references/candidate-records.md`**: person record vs application record, structured fields per vendor (including the iCIMS data model), field sources, tags, custom fields, files, access, retention.
- **`references/application-forms.md`**: how forms attach to jobs, question types, linked answers, EEO and self-ID, apply-with buttons and Easy Apply, candidate accounts.
- **`references/screening-rules.md`**: auto-reject, rule order, auto-advance and routing, repeat-application blocks, exempt paths, rejection reasons and emails, closing a job.
- **`references/search-and-filters.md`**: what full-text search reaches, operators, exact vs fuzzy matching, filters per vendor, saved searches and pools, sourcing tools.
- **`references/ai-matching.md`**: inputs, exclusions and scales of Talent Matching, Talent Fit, HiredScore, Skills Match, Ashby criteria and iCIMS Role Fit; no-score cases, rescoring, rediscovery, bias tests.
- **`references/ai-screening-and-oversight.md`**: AI interviewers and chatbots, disclosure, opt-out scope, notetakers, agents and MCP, NYC AEDT and the EU AI Act.
- **`references/duplicates-and-fraud.md`**: match and merge rules, channels exempt from merging, what a merge does to data, repeat applicants, spam, fraud signals, CLEAR identity verification.
- **`references/job-posts.md`**: job vs post, posting fields, location, remote and multi-location, pay, visibility states, careers-page options, Google for Jobs.
- **`references/job-board-distribution.md`**: free and paid boards, feeds vs push, why boards drop posts, Easy Apply, source attribution, programmatic ads.
- **`references/public-posting-apis.md`**: each public endpoint's URL, fields, filters, exclusions and limits; application submission; authenticated variants; posting webhooks.
- **`references/timing.md`**: delays before a post appears, feed cadence, auto-unpost and end dates, time zones, alert schedules, reapply windows, caches.
- **`references/glossary.md`**: 374 vendor terms and feature names, each with its source.
- **`references/article-index.md`**: all 870 pages with slug, title, one-line thesis and URL, grouped by theme.

## How to answer

- **Name the vendor in every claim.** The five products differ on most details, so "an ATS does X" is true only when every vendor in the corpus does X.
- **Prefer the concrete**: exact limits (2.5MB, 16MB, 7 locations, 6 months, 48 hours), field and parameter names, enum values, setting names.
- **Always cite** the slug(s), so the user can open the page.
- If the user asks about a specific page or feature, check `references/article-index.md` first, then the theme file.
- **Keep contradictions visible.** Where two pages disagree (Greenhouse upload caps of 50, 100 or 500MB; LinkedIn timing), give both with their dates.
- If the corpus doesn't cover the question, say so, and do not fill the gap with generic "ATS-friendly resume" advice. Some examples: Taleo, SuccessFactors or SmartRecruiters; Workday's undocumented job-site endpoints; how a recruiter thinks.

## Scope

This skill holds only what the five vendors publish in the sections listed in `references/article-index.md`. Workday and iCIMS publish much less than the others: the Workday developer site and Community need a login, and most iCIMS knowledge articles are for customers only. The skill describes product behavior, not recruiter judgment or hiring strategy; the `big-org-recruiter` skill covers that. When this skill and the owner's own decisions in this repository disagree, the owner's decisions win.
