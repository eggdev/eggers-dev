# Journey: the owner edits the profile

The owner changes the profile in the studio. A visitor sees the change on the
public page at once, with no publish step. This journey proves the hard
invariant "there is one copy of the information".

| Question      | Answer                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------- |
| User          | The owner, then a visitor                                                                |
| Arrives from  | The studio, behind Cloudflare Access. The visitor arrives from a link to the public page |
| Goal          | A profile that says who the owner is, on the public page and at the head of each resume  |
| Features      | Profile, public page                                                                     |
| Proves        | Hard invariant 1, one copy, as `one-copy` in the primitives registry                     |
| Messages sent | None                                                                                     |
| Needs         | The sync engine, a public read of the profile, model work for the voice draft            |

## Screens

1. **The profile.** The owner opens the profile in the studio. It shows the
   name, the headline, the contact details, the pitch and the voice.
2. **The owner edits.** The owner changes the pitch and saves it. The studio
   shows the new pitch at once.
3. **Contact details.** The owner leaves a field empty to keep it off the
   public page.
4. **The voice.** The studio drafts the voice from the owner's own writing. The
   owner edits the draft.
5. **The public page.** A visitor loads the public page. The top shows the
   name, the headline, the new pitch and the filled contact details. The
   server renders the page for each request and reads the profile each time.
   No build or publish step stands between the save and the visitor.

## States

- **Empty.** A new profile has no fields. An empty contact detail stays off
  the public page.
- **Error.** The server refuses a value that the profile does not take. The
  studio drops the local change, and the screen says why.
- **Offline.** The edit shows in the studio at once and waits in the queue.
  The public page shows it after the server accepts it.

<!-- kickoff: What does the public page show before the owner fills any field of the profile? -->

## Proves

The journey for `one-copy` saves a new pitch in the studio. It then loads the
public page as a visitor and finds that pitch. See
[project intent](../project-intent.md#end-to-end-journeys).
