# Profile

The owner's profile: one record, edited in the studio and read by the public page.

- `contract/profile.ts` declares the record, the `profile/edit` command and the public route.
- `contract/checks.ts` holds the checks of each field and the public form of the profile.
- `runtime/routes.server.ts` answers `GET /public/profile` with the public fields only.

See [the owner edits the profile](../../docs/contributing/architecture/owner-edits-profile.md).

This package has these sections: `contract/`, `commands/`, `repo/`, `runtime/`, `ui/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
