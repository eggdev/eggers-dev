# Writing

Writing stores the owner’s drafts and published posts. The public routes read
published posts from the same table that Studio edits. Studio reads summaries
and loads a full post when the owner opens it. The sync engine confirms writes
with a revision containing only the post ID and version.

This package has these sections: `contract/`, `commands/`, `repo/`, `runtime/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
