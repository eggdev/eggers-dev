# Journey: a stranger reaches the studio

A person who is not the owner opens the studio address, or calls a studio
command. Cloudflare Access stops the page, and the server refuses the command.
This journey proves the hard invariant "only the owner changes the
information".

| Question      | Answer                                                                              |
| ------------- | ----------------------------------------------------------------------------------- |
| User          | Anyone who is not the owner, such as a visitor who guesses the studio address       |
| Arrives from  | The studio address, or a direct request to a studio command                         |
| Goal          | None. The product refuses them                                                      |
| Features      | The studio as a whole                                                               |
| Proves        | Hard invariant 3, as `only-the-owner-writes` in the primitives registry             |
| Messages sent | None                                                                                |
| Needs         | Cloudflare Access in front of the studio, and a server check of the Access identity |

## Screens

1. **Cloudflare Access.** The stranger opens the studio address. Cloudflare
   Access asks for an identity. The stranger has no identity that Access
   accepts, so the studio never loads.
2. **A direct request.** The stranger sends a request to a studio command with
   no Cloudflare Access identity. The server refuses it.
3. **The bank.** The bank, the profile and the jobs do not change.

## Rules the journey holds

- The server refuses each studio request that has no valid Cloudflare Access
  identity for the owner.
- The app has no sign-in code. A refusal is not a screen of the app.
- A request from the public page never writes.

## Proves

The journey for `only-the-owner-writes` calls a studio command with no
Cloudflare Access identity. The server refuses it, and the bank does not
change. See [project intent](../project-intent.md#end-to-end-journeys).
