# Testing

How to choose a test type and run tests in this repository. The durable rules
are in [test the workflow](../principles/test-the-workflow.md) and
[no invasive test-only code](../principles/no-invasive-test-only-code.md).

## Journeys first

A [journey](./glossary.md#checks-and-process) is the main behavioral test. It
drives the real app the way a user does, so it fails when the product fails.
Each feature that an app ships has at least one journey for that platform.
`check-journeys` rejects a shipped feature with no journey. See
[journeys](./setup/verification.md#journeys) for the files and the commands.

Add an integration test when a vendor runtime decides the behavior, such as a
query or a socket. Add a unit test only for logic with many cases that a
journey would run slowly.

## Choose the lightest test type

After the journey, pick the lightest type that can prove the behavior wrong.

| Type        | Use when                                                                              | Avoid when                                                               |
| ----------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Unit        | Pure logic, or a module that a Test Layer from `testing/` covers honestly             | The assertion needs a real vendor runtime, such as a database or a queue |
| Integration | The behavior depends on the real local runtime of a vendor: queries, storage, sockets | The code under test never touches the runtime                            |
| End-to-end  | A journey through the real app. See [end-to-end testing](./end-to-end-testing.md)     | An edge case, copy, or anything a faster test covers                     |

## Test rules

A test proves the behavior that a user or a caller sees. A test that only
raises a coverage number costs run time and proves nothing. The
`repo-tests` lint plugin in `tools/lint/test-policy.mjs` enforces these rules
in every test file:

| Rule              | Rejects                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `no-hidden-tests` | `skip`, `only`, `todo`, `if`, `skipIf`, `todoIf` and `failing`, and `xtest`, `xit`, `fit` |
| `no-snapshots`    | `toMatchSnapshot`, `toMatchInlineSnapshot` and the snapshot forms of `toThrow`            |
| `assert-behavior` | A test with no assertion, and a test whose only assertions check that a value exists      |

An existence check is `toBeDefined`, `toBeTruthy`, `not.toBeNull`,
`not.toBeUndefined`, `not.toBeFalsy` or `not.toThrow`. Assert the value
instead. A helper that asserts has a name that starts with `expect` or
`assert`, such as `expectErrorCode`, so the rule counts it. The rule also counts
`outcome(...)`, the one assertion of a core journey.

## Deleted tests

A change may delete or thin a test when the behavior it proves is gone, or
when another test now proves it. The PR names that test, so review sees the
weaker proof.

## Flaky tests

A flaky test passes and fails on the same code. Fix it. Never skip it in the
file, never add a sleep, and never retry it until it passes. The lint rule
`repo-tests/no-hidden-tests` refuses `test.skip` and `test.skipIf`. The lint
rule `repo-tests/no-sleep-or-retry` refuses `Bun.sleep`, `Bun.sleepSync`, and a
`retry` or `retries` option. Review catches other waits, such as a `setTimeout`
promise or `page.waitForTimeout`.

When the fix takes longer than the PR at hand, rerun the failed job once, and
file a GitHub issue that names the test and the failing run. The issue owns the
fix. Run `bun tools/journeys/run.ts --hunt 20` to count how often each web
journey fails a first run. See
[flake hunt](./end-to-end-testing.md#flake-hunt).

## Slow tests

`tools/test-budget.ts` fails a `bun test` target that takes longer than its
budget. It then lists the 10 slowest test files and the 10 slowest tests, each
with its time. Run `bun tools/test-budget.ts --report 60 -- bun test <path>` to
see the same list when the run passes. The times come from a JUnit report that
Bun writes to a temporary file, so they show locally as well as in CI. A test
file's time is the sum of its tests' times. A test in a `describe` block is
named with its blocks, such as `inner > outer > name`.

## Console output

An unexpected `console.error` or `console.warn` fails the test. Stray output
hides real regressions, so keep test output clean.

When a test expects a message, allow that exact message in the test. Never
silence the console for a whole file or with a blanket mock. Anything outside
the allowance still fails the test.

The guard is a test preload. See [test output](./setup/checks.md#test-output)
for how a test allows a message.

## Release test resources with `using`

A test resource that needs cleanup returns a disposable. The test declares it
with `using` or `await using`, so cleanup runs even when an assertion fails:

```ts
import { expect, test } from 'bun:test';
import { createServer } from 'node:http';

async function createDisposableServer() {
  const server = createServer((_request, response) => response.end('ok'));
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('The test server has no port');
  return {
    url: `http://localhost:${address.port}`,
    [Symbol.asyncDispose]: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('fetches from a disposable server', async () => {
  await using server = await createDisposableServer();
  expect(await (await fetch(server.url)).text()).toBe('ok');
});
```

## Setup

Put setup builders and Test Layers in `packages/<name>/testing/`, and call them
inside each test. Do not hide setup in `beforeEach`. Examples:

- `packages/sync/testing/database.ts` gives each test its own SQLite
  database in memory, on `bun:sqlite`, migrated with the list it is given.
  It is the engine of the Durable Object, not a fake.
- `packages/sync/testing/render-warm.tsx` renders a screen with a warm object
  pool and fails on any network call.
- `packages/jobs/testing/jobs.ts` gives the job boards as a Test Layer, so a
  test reads a board with no network.

## The limits of the Durable Object

The server's tables live in the SQLite of one Durable Object. `bun:sqlite`
binds 32,766 parameters in one statement and takes a row of a gigabyte. The
object binds 100, and a row holds 2 MB. So the driver of `DatabaseTest()`
checks each statement before `bun:sqlite` runs it. A statement with more than
100 parameters, or a value or a row over 2 MB, dies there. It dies with the
error that the object gives: `too many SQL variables` or `string or blob too
big`, or with `row too big`. A unit test
then fails where production would. `packages/sync/testing/database.test.ts`
proves the guard. The guard finds only the statements that a test runs, so a
test of each multi-row write gives it more rows than one statement takes.

A test may wrap Drizzle's query logger, such as to hold a query. It builds on
`limitGuard` of the same file, so the guard still runs.

The database has one writer and no second process, so no test runs two
servers over one database.

## Split a test file

When a test file passes its size limit, split it by workflow. Compare the test
count from `bun test` before and after the split. The counts are the same.
