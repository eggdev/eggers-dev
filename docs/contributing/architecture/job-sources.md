# Job sources past the watched companies

The hourly pull reads only the boards of the companies the owner watches.
Three more sources find companies the owner does not know yet, as
[decision 0013](../decisions/0013-raise-the-job-search-baseline.md) asks:
the board catalog, the Hacker News "Who is hiring?" thread, and hiring posts
on X. Each one states its limit and its cadence here. The journey that uses
them is [the owner reviews jobs](./owner-reviews-jobs.md).

## What every source shares

- **Title words first.** A source keeps a posting only when its title holds
  one of the owner's title words and none of the excluded words, and its
  place or remote mark suits the preferences (`suits` in
  `packages/jobs/contract/preferences.ts`). With no title word, a source
  reads nothing, so it can never flood the list.
- **One posting shows once.** A posting on a job board has its board key,
  `<provider>:<board>:<posting ID>`. Two jobs with one board key are one
  posting, from any source. A job with no board key, a Hacker News comment or
  an X post with no board link, or a job the owner typed, is matched by its
  company and title in a normal form, and a board posting is matched by name
  against those jobs too. `jobIndexOf` in `packages/jobs/contract/dedupe.ts`
  holds the rule. Two postings of one board with one title, such as one job
  in two cities, keep their own keys.
- **A deleted job stays gone.** Each found job has a posting key, so
  `jobs_dismissed` keeps it out of every source.
- **Ratings keep their cap.** A read that adds jobs asks for `jobs/rate-new`,
  which rates at most 25 a run and 100 in 24 hours across every source. It
  rates the freshest day first, then the best title match, then the newest
  (`ratingOrder` in `packages/jobs/repo/fits.ts`).
- **The source's state.** The table `jobs_sources` holds one row for each
  organization and source, and the record `JobSource` syncs it: `enabled`,
  `available`, `lastReadAt`, `problem`, the catalog's `progress` and `total`,
  and the X day and its `readsToday`. `jobs/set-source` turns a source on or
  off, and turning one on reads it at once.
- **The owner watches from the job.** A found job on a Greenhouse, Lever,
  Ashby or Workday board has "Watch <company>" on its page. It runs `jobs/add-company`
  with the board, and the next pull of that board makes its jobs the pull's.
  Then the catalog leaves the board out.

## Why the boards' own APIs

The `ats-systems` skill, from the vendors' own pages, settles what the
catalog can rely on (`.agents/skills/ats-systems/references/public-posting-apis.md`
and `timing.md`):

- Greenhouse, Lever and Ashby each publish an unauthenticated read of a
  board by its name (`greenhouse/job-board-api`, `lever/postings-api`,
  `ashby/dev-public-job-posting-api`). Lever says its published postings
  "may be scraped by third parties".
- None takes an updated-since parameter, so each read takes the whole board
  and compares by posting key.
- Ashby returns unlisted postings with `isListed: false`; the read drops
  them before anything else. Lever returns only published postings.
- Third-party boards and feeds lag the ATS by hours to 48 hours
  (`greenhouse/free-job-posts`, `ashby/indeed`), so reading the board itself
  once a day still sees a posting before most job sites do. A watched
  company is read each hour.
- Only Lever states a rate limit, and only for applications. Greenhouse
  says requests "may be rate limited", so each read is one request, with no
  retry.

### Workday

The studio reads public Workday career sites at
`<tenant>.wd<N>.myworkdayjobs.com`. A board key includes the tenant, region and
career site. A posting key also includes the posting's path. Links can include
a locale before the career site.

The reader posts to the site's CXS list endpoint and reads at most five
pages of 20 openings. It applies any title and place filter to the summaries
before fetching details for up to 20 matches, with up to four detail
requests at a time. The remaining matches and any failed detail reads keep
their summaries. A saved posting link reads its detail directly. Each
request has a 10-second timeout and a 10 MB response limit.

## The board catalog

`packages/jobs/service/catalog.txt` lists the public boards of companies on
Greenhouse, Lever and Ashby, one a line, as provider, board name and company
name. Its header states its source and license.

- **Source.** The board URLs of the Common Crawl URL index, downloaded from
  `data.commoncrawl.org`, whose robots.txt welcomes downloads over https.
  `index.commoncrawl.org` disallows its query API in robots.txt, so the
  script does not use it. The index is used under the
  [Common Crawl Terms of Use](https://commoncrawl.org/terms-of-use).
- **Each entry checked.** `tools/job-catalog.ts` checks each board with one
  request to the public API the studio reads, and drops a board that does
  not answer or holds no posting. It reads Lever one board a second, as
  Lever's robots.txt asks. Greenhouse names the company; for Lever and Ashby
  the name comes from the board name. Lever's EU host is left out.
- **Refresh.** `mise exec -- bun tools/job-catalog.ts` writes the file again,
  from the latest six crawls, in about half an hour. It keeps the boards
  with the most postings, up to what the daily read holds.
- **Cadence and limits.** The schedule `jobs/read-catalog` runs every 10
  minutes and reads the next 50 boards, so 144 runs read 7,200 boards a day,
  and the catalog holds no more (`catalogCapacity` in
  `packages/jobs/contract/sources.ts`). A day's read starts 24 hours after
  the last one started, and goes on from the key of the last board it read.
  Each run is one alarm, so its 50 board reads stay well within the
  subrequests of one Worker invocation, beside the hourly pull and the
  ratings.
- **Politeness.** One request a board, 10 seconds, no redirect, no answer
  past 10 MB, as the hourly pull. Four boards at most at once: Lever's boards
  one at a time with a second after each, the rest three at once.
- **CPU.** A large board sends every posting's HTML. The read checks each
  title, place and remote mark first, and turns into text only the postings
  that suit (`postingsOf` with `keep` in
  `packages/jobs/service/postings.ts`), which is most of the work saved.
- **Watched boards** are left out of the catalog's read. A catalog posting
  that left its board is no longer listed.
- **Request volume.** About one request a board a day, so at most 7,200 a
  day for a full catalog.

## The company list

`packages/jobs/contract/companies.txt` lists about 1,600 tech companies, one
a line: name, domain, status, provider, board, and careers page. Its header
names the columns, the source and the rule. The **Companies** tab at
`/studio/companies` joins this list with the owner's watched boards and
employers from synced jobs. A board identifies a company across display-name
changes. Jobs and Watching also link to the directory.

Opening a company reads its Greenhouse, Lever or Ashby board through the
owner-only `GET /studio/boards/openings` route (or reads from the server-side
opening index when available). The API validates the board
address and fetches the provider's fixed API host. It returns the current
listings and their publication dates independently of the owner's saved
preferences. **Add to Jobs** on an opening adds it at Found. Jobs reads the
posting from its board, keeps the employer link and runs the usual fit rating.
The opening then links to the same job through later stages. An opening also
links to an earlier manual or feed job when its company and title identify a
single match. Separate board listings with the same title keep their own IDs. Other employers
show their available career links and listed jobs from Studio. A failed
board read keeps the tracked openings visible and offers a retry.

### Server-side opening index and Available jobs search

To make every open posting searchable and filterable across the whole directory
without pushing tens of thousands of raw postings over WebSocket sync:

- **Per-opening SQLite index (`jobs_board_openings`).** Whenever any board is
  read and accepted (`GET /studio/boards/openings`, hourly watch pulls, catalog
  sweeps, or directory indexing), active non-expired postings are stored in
  `jobs_board_openings` alongside `jobs_board_summaries`. Each board's rows are
  replaced atomically when a fresher summary is accepted, and rows past
  `closes_at` are excluded.
- **Directory indexer (`jobs/index-directory`).** A manual command or the
  10-minute `indexDirectoryOften` schedule sweeps all supported directory
  boards in polite batches of 40 (`directoryIndexLimits.boardsPerRun`) with a
  10-second delay between batches over a 24-hour cycle. Reads reject every
  posting in the `keep` callback to parse only `PostingHead` metadata and skip
  HTML detail decoding, run without `titleWords`, and never create candidate
  rows in `jobs_jobs`. Synced progress is exposed via `BoardIndex`
  (`jobs_board_index`).
- **Search route (`GET /studio/boards/search`).** An owner-authenticated,
  `private, no-store` endpoint supporting multi-word query text, `softwareOnly`,
  `workplace`, `posted` (`24h`, `7d`, `14d`, `30d`), `size`, `hasPay`, `boardId`,
  sorting (`newest`, `company`, `title`, `pay`), and pagination in two modes:
  `mode=openings` powers the **Available jobs** table on `/studio/companies`,
  and `mode=companies` aggregates exact per-opening conjunction counts and top
  3 sample postings back into the **Companies** table.

- **Status.** `board` identifies a verified Greenhouse, Lever or Ashby board
  by name. `other-ats` records a board URL from the employer's careers page.
  The live reader supports Workday and the EU Lever host from these URLs.
  Other providers such as iCIMS open externally. `careers-page` records a
  careers page alone and `not-found` means neither link was found.
- **Source.** The company pages in the sitemap of swetierlist.com, a
  crowd-voted ranking site. It publishes no license. So the script takes
  only facts: the company name and its website. It never stores or shows a
  rank, tier, vote or any other field the site compiled. It never calls
  `/api/` or `/ph/`, which the site's robots.txt disallows. It reads one page
  at a time, a little over a second apart, with a generic User-Agent.
- **How a board is found.** The script reads each company's home page and
  the careers pages it links to. A Greenhouse, Lever or Ashby board linked
  there is the company's. Else it tries the boards of the catalog with the
  company's name, slug or domain, then a few guesses of the board name. Each
  board gets one request to its provider's public API, Lever one a second.
  A board from the catalog or a guess counts only when its answer is the
  company's (`confirms` in `tools/company-list-parts.ts`): a posting on the
  company's domain, the company name Greenhouse gives, or, for Lever and
  Ashby, the whole name as the board name and the name in a posting. This
  keeps two companies with one name apart.
- **Refresh.** `mise exec -- bun tools/company-list.ts` writes the file
  again. A full run takes a few hours. It keeps what it learned under
  `node_modules/.cache/company-list`, so a run that stops goes on where it
  was. Delete that folder for a fresh run. A board request that gets a 429,
  a 5xx or no answer is sent again, 3 times at most, with a longer wait each
  time. A company whose request still failed is not kept, and the log names
  it, so the next run tries it again.
- **Reader.** `companiesOf` in `packages/jobs/contract/companies.ts` parses
  the file when the directory screen loads.

## Hacker News "Who is hiring?"

The schedule `jobs/read-hn` runs once a day, through the free Algolia Hacker
News Search API, which needs no key.

- It finds the latest story of the account `whoishiring` whose title starts
  "Ask HN: Who is hiring?", then the comments of that thread after the last
  one read, 1,000 a page, 3 pages at most. A top-level comment is a post;
  replies are left out. A thread is read for 31 days after it went up, and a
  new month's thread starts from its first comment.
- `hnJobOf` in `packages/jobs/service/hn-comments.ts` reads the first line,
  `Company | Title | Place | REMOTE | Full-time | $pay | link`, by what each
  field holds: a link, a pay, a kind of employment, a workplace mark,
  titles, or a place. It finds the first link and the first email of the
  comment. A line with no fields is matched by its whole first line.
- The job links to the comment. Its posting starts with "Apply:" and the
  link or email, then the comment's text, which the fit rating reads. A
  comment that links to one posting on a job board takes that posting's
  board key.
- **Request volume.** Two requests a day, three in a thread's first days.

## Hiring posts on X

The schedule `jobs/read-x` runs four times a day, through the X API v2
recent search, `GET https://api.x.com/2/tweets/search/recent`, with the app
bearer token `X_BEARER_TOKEN`, a secret of the API Worker. Without it the
source is off, and the watching screen says so.

- **The owner's hard cap: 50 posts a UTC day.** X bills about $0.005 for
  each post it returns, so the cap is about $0.25 a day. One constant holds
  it, `sourceLimits.xReadsPerDay` in `packages/jobs/contract/sources.ts`.
  Before each search, the read reserves its share of the day in a commit,
  and asks X for no more than it reserved: 12 a run, never under X's least of
  10, never past what is left. After the search, the count keeps only the
  posts X returned. A search that fails keeps its reservation, since X may
  have billed it, and a run that repeats reserves nothing twice. So the cap
  holds across runs, retries and failures.
- **The query.** Any title word, a hiring word, no retweet, no reply, in
  English, and none of the excluded words, such as
  `("senior frontend" OR "staff engineer") (hiring OR "we're hiring" OR "is hiring" OR "join us") -is:retweet -is:reply lang:en -intern`.
  The last words drop until it fits the 512 characters of a self-serve
  recent search. `since_id` asks only for posts after the newest one read.
- **A post with a board link** becomes the posting it links to, read
  through `JobBoards.readPosting` with its board key. Any other post becomes
  a job of its own text, linked to the post, with its author.
- **Request volume.** Four searches a day, and at most one board read for
  each post that links to a posting, so at most 48 more.

## Tests

No test calls X, Hacker News or a real board. `packages/jobs/testing/jobs.ts`
has invented boards, an invented Hacker News and an invented X, and an
invented catalog goes through the `Catalog` reference.

- `packages/jobs/jobs/read-feeds.test.ts`: the X cap holds at 50 across
  runs, retries and failures; X without its token; Hacker News reads each
  comment once; one posting from the catalog, Hacker News, X and a watched
  board shows once.
- `packages/jobs/jobs/read-catalog.test.ts`: 50 boards a run, 4 at once at
  most, each board once a day; watched boards left out; a posting that left
  its board; watching a company from a catalog job.
- `packages/jobs/contract/companies.test.ts` and `tools/company-list.test.ts`:
  the company list reads back, a company page gives only its name and
  website, the board links of each provider, and a board of another company
  with the same name is not taken.
- `packages/jobs/service/hn-comments.test.ts`: the comment parser on
  comments in the shape of real posts.
- `packages/jobs/repo/board-openings.test.ts`: chunked SQLite writes, expired
  opening exclusion, multi-word search with LIKE escaping, conjunction filtering,
  pay sorting, top-3 company samples, and organization isolation.
- `packages/jobs/jobs/index-directory.test.ts`: 40-board batch indexing,
  HTML-skip reads, batch chaining, 24h cycle reset, and zero writes to
  `jobs_jobs`.
- `apps/api/src/job-discovery.test.ts` and `apps/api/src/board-search.test.ts`:
  over the sync socket and HTTP routes, catalog discovery, `GET /studio/boards/search`
  auth/isolation, and public route isolation.
