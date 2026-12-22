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

1. **The profile.** The owner opens the profile in the studio. It is a form. "About" holds the name, the headline, the pitch and the
   voice. "Contact" holds the email, the phone, the place and the links.
   "Search and sharing" holds the search title, the search description, the
   preview image and the switch "Show this page in search engines".
2. **The owner edits.** The owner types in a field. The field saves after a
   pause of 500 ms, and when it loses the focus. It has no Save button. A line
   at the top says "Saving…", then "All changes saved".
3. **Contact details.** The owner leaves a field empty to keep it off the
   public page. A link has a text and a web address. The owner adds a link and
   removes one.
4. **The voice.** The owner writes how the public chat should sound. The
   public page does not show it. The studio does not draft the voice.
5. **Search and sharing.** The owner sets what search engines and link
   previews show. Each field is optional. An empty title or description shows
   its fallback as the placeholder. A count under each says how much a
   search result shows. The preview image shows as a small picture, and a
   failed load says so. The switch saves at once. A preview under the fields
   shows the search result, and the shared link when an image is set.
6. **The public page.** A visitor loads the public page. The top shows the
   name, the headline, the pitch and the filled contact details. The server
   renders the page for each request and reads the profile each time. No
   build or publish step stands between the save and the visitor.

## States

- **Empty.** A new profile has no fields. The public page says "This page is
  not set up" until the profile has a name. An empty contact detail stays off
  the public page.
- **Error.** A field checks its value when the owner leaves it. A wrong value
  shows a red edge, a mark and a sentence that says how to fix it. The field
  does not save that value. The server runs the same checks, and refuses a
  value that the profile does not take. The status line then says why.
- **Offline.** The edit shows in the studio at once and waits in the queue on
  the device. The status line says "Offline. Changes are kept on this
  device." The public page shows the edit after the server accepts it.
- **Unavailable.** The public page cannot read the profile within 3 seconds,
  or the read fails. The server answers 503 with `Retry-After: 30` and a plain
  page that says so. It never shows an older or invented profile.

## How it works

The profile is one record of the organization: `profileRecord` in
`packages/profile/contract/profile.ts`, with the ID `profile`. It is in the
organization group, so the studio loads it when it connects. The table is
`profiles` in `packages/profile/repo/profile.ts`, keyed by the organization and
the ID.

The four search fields are optional in the record. The sync log and each
device keep copies from before them, and such a copy must still fit.
`searchSettingsOf` reads them: an empty text, and the switch on. The table
column `show_in_search` defaults to true, so an older row shows in search.

The studio writes it with one command, `profile/edit`. The input names only
the fields that change, so two edits of two fields both stand. Any actor of the
organization may run it. The checks of each
field are in `packages/profile/contract/checks.ts`. The studio and the server
both run them.

The public page reads it from `GET /public/profile` on the API. The route only
reads. It answers `{ "profile": null }` before the first edit. After it, the
answer holds the name, the headline, the pitch, the email, the phone, the
place and the links. It holds `searchTitle`, `searchDescription`,
`previewImage` and `showInSearch`, which end up in the HTML of the page
anyway. It also holds `updatedAt`, the time of the last edit, for the
sitemap. It holds no voice, no ID and no sync data.
`publicProfileOf` in `contract/checks.ts` picks these fields.

The route finds the owner's organization through the `Owner` service of
`packages/identity`. The development Layer reads the same header and cookie as
the development actors. Each journey run then reads its own organization.

The loader of `apps/app/app/index+ssr.tsx` calls the route on the server, in
`apps/app/lib/public-page/read-public.ts`. The deployed web Worker reads the
API through its service binding `API`, and the dev command sets
`DEV_API_URL` in local development.

## Proves

The journey for `one-copy` is
`features/studio/journeys/one-copy.journey.ts`. The owner types a name and a
headline in the studio, and waits for "All changes saved". A second browser
context with no local data then loads the public page and finds both. The
owner then types a search title, and the head of `/` uses it. The owner turns
the switch off, and the head says `noindex` and the sitemap lists no page.
The owner turns it on again. See
[project intent](../project-intent.md#end-to-end-journeys).

## LinkedIn copy

The Profile stack opens the LinkedIn editor at `/studio/profile/linkedin`.
The organization sync group carries one `LinkedIn` record, backed by
`jobs_linkedin`. `jobs/write-linkedin` preserves the last good draft while the
queued job writes scoped job and side-project entries followed by the headline
and About section. The job compares the public bank and profile inputs again
at commit. `jobs/edit-linkedin` checks a field against its current public
sources before saving it. The saved source IDs let the editor hide drafts
when a source is removed or made private. The skills list reads the live bank.
