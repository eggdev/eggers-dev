# Journey: a stranger reaches the studio

A person who is not the owner opens the studio address, or calls a studio
command. Cloudflare Access stops the page and the sync socket, and the server
refuses the command. This journey proves the hard invariant "only the owner
changes the information".

| Question      | Answer                                                                              |
| ------------- | ----------------------------------------------------------------------------------- |
| User          | Anyone who is not the owner, such as a visitor who guesses the studio address       |
| Arrives from  | The studio address, or a direct request to the sync socket                          |
| Goal          | None. The product refuses them                                                      |
| Features      | The studio as a whole                                                               |
| Proves        | Hard invariant 3, as `only-the-owner-writes` in the primitives registry             |
| Messages sent | None                                                                                |
| Needs         | Cloudflare Access in front of the studio, and a server check of the Access identity |

## Screens

1. **Cloudflare Access.** The stranger opens `/studio`, or any path under it.
   Cloudflare Access sends them to its own sign-in. The stranger has no
   identity that Access accepts, so no studio file loads.
2. **A direct request.** The stranger opens the sync socket, at
   `eggers.dev/sync` or at `api.eggers.dev/sync`. Access refuses it. A
   request that reaches the API around Access carries no valid Access token,
   so the server refuses the upgrade before any command runs.
3. **The bank.** The bank, the profile and the jobs do not change.

## Where the gate is

| Address                         | Who may open it                              | Gate                                |
| ------------------------------- | -------------------------------------------- | ----------------------------------- |
| `eggers.dev/`                   | Anyone                                       | None                                |
| `eggers.dev/studio`             | The owner, and each path under it            | Access application, owner's email   |
| `eggers.dev/sync`               | The owner                                    | Access application, server check    |
| `api.eggers.dev`                | The owner                                    | Access application, server check    |
| `api.eggers.dev/public/profile` | Anyone, so the server render of `/` reads it | Access bypass. The route only reads |

The owner's setup in [deploy](../setup/deploy.md#cloudflare-access) creates
both Access applications.

## Rules the journey holds

- The server refuses each studio request that has no valid Cloudflare Access
  identity for the owner. `ActorsAccess` in `apps/api/src/access.ts` checks
  the `Cf-Access-Jwt-Assertion` token of each socket and each call. It checks
  the team's signature, the team as issuer, the studio application as
  audience, the time, and the owner's email.
- The server tells three refusals apart, so the owner's client never loses
  data to a fault:

  | Request                                                                         | Server answer                           | The client                               |
  | ------------------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------- |
  | A verified token of another email                                               | The socket closes with code 4401        | Deletes its local data, as signed out    |
  | The owner's token, past its time                                                | The socket closes with code 4408        | Keeps its data and edits, connects again |
  | No token, a token that does not verify, or keys of the team that cannot be read | A server fault: the upgrade answers 500 | Keeps its data, and tries again          |

- A clock up to 30 seconds from the clock of Access still passes.
- The deployed image sets `API_IDENTITY=cloudflare-access`, so production
  never uses the development actors, which trust the `x-dev-*` headers and
  cookies. A production process with no `API_IDENTITY`, with another
  value, or with a missing Access setting refuses to start.
- The app has no sign-in code. A refusal is not a screen of the app.
- A request from the public page never writes. The public routes of the API
  only read, and each write goes through a command on the sync socket.

## Proves

The journey `stranger-reaches-the-studio`, in
`features/studio/journeys/stranger-reaches-the-studio.pw.ts`, says
`Production: only`. It runs on the deployed site after each deploy, with no
identity. `/` opens. `/studio` and `/studio/bank` answer with the redirect of
Access, and Access answers each upgrade of the sync socket before the server
can.

Only the live site has Access, so the dev servers cannot run this journey.
`apps/api/src/access.test.ts` proves the server half on the whole API, in each
run, with a stand-in Access team. A socket with no token or with development
headers gets no upgrade. A socket with another person's token closes with
code 4401, and one with the owner's late token closes with code 4408. The
profile stays empty. The owner's token opens the socket. See
[project intent](../project-intent.md#end-to-end-journeys).
