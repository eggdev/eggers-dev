# Profile

The owner's profile: one record, edited in the studio and read by the public page.

- `contract/profile.ts` declares the record, the `profile/edit` command and the public route.
- `contract/checks.ts` holds the checks of each field and the public form of the profile.
- `runtime/routes.server.ts` answers `GET /public/profile` with the public fields only.
- `service/profile-records.ts` gives the whole profile to server code of another package, such as the public chat, which reads the voice.

- `ui/` exposes the live profile query and the edit command.

See [the owner edits the profile](../../docs/contributing/architecture/owner-edits-profile.md).

This package has these sections: `contract/`, `commands/`, `repo/`, `service/`, `runtime/`, `ui/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
