# Review tooling and runtime

The review tooling came from Clutch, and this repository owns it since the
fork. setup-verification authors the committed verify skill and journey map.

## Ownership

- deliver owns an authorized task through its destination.
- setup-verification authors or maintains the project's single verify executor.
- verify calls actual project commands, fixtures and assertions.
- The central review runtime owns machine-wide resource admission and cleanup.

The durable queue library lives in packages/runtime. It is not in either
installer's exported paths: consumers do not receive independent schedulers.
Its SQLite tests prove FIFO transactions, leases and cleanup quarantine. An
installed machine service, CLI session driving, owned-resource cleanup and common
T3/Appium/Maestro enforcement are still integration work. No advisory local lock
is claimed to enforce those driver boundaries.

The Python fallback under tools/verification runs existing project commands,
retains receipts, bounds collection and cleans proven owned command groups.
It refuses native-labelled execution until a managed driver path exists. It is
not a sandbox or a resident machine supervisor. Source/build/fixture identity
and visible product assertions remain project responsibilities.
