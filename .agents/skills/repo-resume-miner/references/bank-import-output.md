# Bank-Import Output Contract (`version: 1`)

Emit mined per-project findings in Eggers.dev's `bank-import` v1 format (see [owner-imports-work.md](../../../../docs/contributing/architecture/owner-imports-work.md)) so the owner can review every item before adding it to the knowledge bank.

## JSON Shape

Wrap the JSON in a ` ```bank-import ` fenced block on lines of its own:

```bank-import
{
  "version": 1,
  "source": "owner/repo-name",
  "role": {
    "kind": "job",
    "employer": "Example Co",
    "legalName": "",
    "website": "https://example.com",
    "title": "Staff Software Engineer",
    "standardTitle": "Staff Software Engineer",
    "location": "Remote",
    "start": "2024-01",
    "end": "confirm",
    "private": false
  },
  "projects": [
    {
      "name": "Project Name",
      "context": "Concrete problem or product context verified from code/docs.",
      "action": "Specific engineering work implemented and verified in the repository.",
      "result": "Verified outcome from tests, code reuse, or owner-confirmed data (leave empty if unverified).",
      "learning": "Architectural trade-off or lesson observed in the implementation.",
      "teamSize": "",
      "partners": "",
      "reach": "",
      "private": false,
      "technologies": ["TypeScript", "PostgreSQL"],
      "facts": [
        {
          "text": "Verified standalone project fact grounded directly in inspected code.",
          "private": false,
          "tier": "bank",
          "question": ""
        },
        {
          "text": "Draft fact that needs a production user/latency number before entering the bank.",
          "private": false,
          "tier": "bank+question",
          "question": "Do you have verified production user count or latency impact for this service?"
        }
      ]
    }
  ]
}
```

## Validation Rules (`packages/bank/contract/limits.ts`)

Respect these hard limits so Studio accepts every item cleanly:

- `version`: must be `1`.
- `role`: omit or set `null` when mining standalone projects or when importing onto an existing role via `--role <id>` / `/studio/bank/import?role=<id>`.
- `role.kind`: `"job"` (work at an employer) or `"side"` (personal/open-source project where `employer` is the project name, `title` is e.g. `"Creator"`, and `website` keeps its full public URL).
- `role.start` / `role.end`: `YYYY-MM`, empty `""` for current, or `"confirm"` when the end month cannot be verified from git (Studio blocks `"confirm"` until the owner fills in the real month).
- Field character ceilings:
  - `employer`, `legalName`, `location`: ≤ 120
  - `title`, `standardTitle`, `teamSize`, `partners`, `reach`: ≤ 160
  - `name` (project): ≤ 200
  - `website`: ≤ 500
  - `context`, `action`, `result`, `learning`: ≤ 4000 each
  - `fact.text`: ≤ 500
  - `technologies[]`: ≤ 60 each (confirmed technologies verified in manifests/imports only)
- `tier`:
  - `"bank"` — fully proved by inspected code, tests, configs, or shipped commits.
  - `"bank+question"` — arrives **unticked** in Studio with `question` shown underneath, waiting on the owner to confirm metrics, scope, reach, or ownership.

## How the Owner Imports It

1. **In Studio UI (recommended for reviewing `bank+question` items):** paste the ` ```bank-import ` block into `/studio/bank/import` (or `/studio/bank/import?role=<id>`), press **Check**, inspect each tick and question, and press **Add**.
2. **Via CLI (only imports `tier: "bank"` defaults; skips duplicates and `bank+question`):**

   ```bash
   op-env-run bank-import -- mise exec -- bun tools/bank-import.ts --list-roles
   op-env-run bank-import -- mise exec -- bun tools/bank-import.ts mined.md --dry-run
   op-env-run bank-import -- mise exec -- bun tools/bank-import.ts mined.md --role <id>
   ```
