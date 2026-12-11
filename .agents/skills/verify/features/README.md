# Verification flows

Each flow is a key of `flows` in [`verification.json`](../verification.json).
Its `paths` say which changes make it due.

- [Session ownership](./session-ownership.md): FIFO admission, stale-lease
  rejection, quarantine and recovery through the public SQLite API. Run
  session-queue once.
- [Review helpers](./review-helpers.md): command cleanup, receipts, source
  drift and resource bounds. Run review-tools once.

Each web journey is a flow, and its header is its feature page. The journeys
live in `features/<feature>/journeys/`:

- studio: `studio-open`, `one-copy`, `private-stays-private`,
  `nothing-invented`, `general-resume`, `linkedin`, `bank-on-server`, `bank-import`, `jobs-by-hand`, `company-directory`,
  `stranger-reaches-the-studio`
- public page: `public-page-open`, `public-page-live`, `public-chat`,
  `public-reads-pass-access`

No native journey is runnable here; native flows need the device host.
