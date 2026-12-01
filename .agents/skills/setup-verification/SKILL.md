---
name: setup-verification
description: Author a missing verification journey, or maintain the committed verify skill and its flows. Use when verify lacks proof for a requested behavior or has gone stale. To execute existing flows, use the verify skill instead.
---

# Set up verification

The repository has one verify skill, `.agents/skills/verify/SKILL.md`, with its
flows in `verification.json`. This skill adds a journey to it, or brings it back
in step with the code. Delivery executes verify rather than inventing another
verify-<app> directory.

## Choose the operation

1. Read agent guidance, the requested outcome, existing verification commands and
   feature map. Recover relevant prior decisions; source behavior is evidence,
   not permission to redefine expected results.
2. Existing verify covers the request: hand execution to it. Do not regenerate.
3. Missing behavior: follow [journey authoring](./references/journey-authoring.md).
   For a core journey, start from its template in
   [core-journeys/](./references/core-journeys/).
4. Existing verify is stale: follow [maintenance](./references/maintenance.md).

Inputs are the repository, acceptance criteria and existing controls. Completion
is a committed journey and flow with one executed run and explicit gaps, or a
precise prerequisite. No deployment, paid service or schedule is authorized.

## Copy what users do

When the project has PostHog, read its recordings of the flow before you write
the journey steps. Without PostHog, skip this step.

1. List the recent recordings that pass through the flow's first screen:
   `GET /api/projects/<project id>/session_recordings` on the PostHog API, with
   the personal API key from the project's secrets.
2. Pick 5 to 10 of them across devices. Read the events of each one in order:
   `POST /api/projects/<project id>/query` with a HogQL query on its
   `$session_id`.
3. Add what users do as journey steps: the real order of screens, the devices,
   and the detours, such as the back button or a second try.

Keep the recordings and their user data out of the repository. Put only the
steps into the journey.

## Wire the flow

Add the journey as a flow in
[`verification.json`](../verify/verification.json), with the `paths` that make
it due, and list it in the verify feature index. The shared runner is
[tools/verification/verify.py](../../../tools/verification/verify.py); its
[configuration](./references/configuration.md) defines the executable contract.
Verify must remain usable without this authoring skill.

## Prove and hand off

Follow the generated instructions cold: select, doctor, execute one real mapped
journey, retain action/result proof, clean up, then check evidence survived.
A description or a zero-test selection is not an executed journey. Exercise a
negative control that the check must catch, then restore it and rerun. Keep
destructive controls in disposable fixtures, not the owner's live data.

Report each flow as passed, failed, prerequisite missing or not run. A draft is
not an operational handoff. Source drift, driver gaps and product regressions are
different findings; do not weaken expectations or change product code during
maintenance unless the owner separately authorized that fix.

Future upkeep uses this skill's maintain operation; routine reviews use verify.
Do not enable recurring work merely because the skill exists.
