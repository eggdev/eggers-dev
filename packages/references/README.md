# References

Work references and pending introduction requests, with private reference emails stored server-side only.

- Public reads return only `{ id, name, title, employer }` — never reference emails, phones, or private notes.
- Visitor introduction requests are sanitized, length-capped, rate-limited, and queued as `pending`.
- No email is sent from this repository and no LLM drafts introduction emails; `contract/canned-email.ts` renders a fixed-slot plain-text template with visitor context isolated in a quoted untrusted data block.
- Sections: `contract/`, `types/`, `commands/`, `repo/`, `service/`, `runtime/`, `testing/`.
