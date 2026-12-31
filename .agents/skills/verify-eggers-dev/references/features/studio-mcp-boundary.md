# Studio MCP and Access Boundary

## Surface and entry points

- **Cloudflare Access & Worker perimeter:** `apps/api/src/access.ts` and `packages/identity/` validate RS256 Cloudflare Access JWTs for the human owner on `/sync` and `/studio/query/*`, and narrow machine callers on `/studio/mcp`, `/studio/bank-import`, and `/studio/agent-stats` to their dedicated service-token audiences and client IDs.
- **MCP server, stdio bridge & deploy canary:** `apps/api/src/mcp/route.ts` and `apps/api/src/mcp/readonly.ts` serve stateless Streamable HTTP JSON-RPC 2.0 at `POST /studio/mcp`; `tools/mcp-bridge.ts` bridges local stdio clients; `tools/cloudflare-deploy.ts` verifies exact-SHA and perimeter invariants post-deploy.

## Invariants and contracts

- **`only-the-owner-writes` (`docs/contributing/architecture/primitives.yaml`):** Unauthenticated or wrong-scope requests to `/studio`, `/sync`, or `/studio/mcp` are rejected (`302`/`401`/`403`), and the `Internal` Worker service binding (`apps/api/src/worker.ts`) refuses every non-`/public/*` path (except `/version` and `/public/version`) with `404`.
- **Read vs. write MCP capability split:** Passing `X-Eggers-Mcp-Mode: readonly` on `POST /studio/mcp` (or setting `EGGERS_MCP_READONLY=1` in `tools/mcp-bridge.ts`) restricts `tools/list` to the 11 read/search tools (`expectedReadOnlyTools` in `apps/api/src/mcp/readonly.test.ts:28-40`) and rejects all 27 write/mutation tools (`expectedWriteTools` in `apps/api/src/mcp/readonly.test.ts:42-70`) with HTTP `403` and `403 Forbidden: MCP session is read-only`; `apps/api/src/mcp/readonly.test.ts:72-84` verifies exhaustive classification across all 38 tools in `ReadonlyMcp.allMcpTools` (`apps/api/src/mcp/readonly.ts:12-17`), and unrecognized `X-Eggers-Mcp-Mode` header values fail closed with `403`.
- **Exact-SHA post-deploy canary:** `tools/cloudflare-deploy.ts` stamps `BUILD_SHA` into both Workers and fails closed (`exit 1`) unless `GET /version` and `GET /public/version` report the exact 40-character Git SHA alongside `GET /` `200`, stranger `GET /studio` `302`/`403`, and unauthenticated `POST /studio/mcp` `403`.

## Executable proof

```sh
mise exec -- bun test apps/api/src/access.test.ts apps/api/src/mcp-auth.test.ts apps/api/src/mcp.test.ts apps/api/src/mcp/readonly.test.ts tools/mcp-bridge.test.ts tools/cloudflare-deploy.test.ts
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey stranger-reaches-the-studio
```

## Failure modes and negative controls

- Never echo `EGGERS_MCP_CLIENT_ID`, `EGGERS_MCP_CLIENT_SECRET`, or Cloudflare API tokens in logs or JSON-RPC errors; `tools/mcp-bridge.ts` redacts credential substrings on all error paths.
- Negative controls: verify `bank-import` and `agent-stats` tokens fail with `401` on `/studio/mcp`, `mcp` tokens fail on `/sync`, and `X-Eggers-Mcp-Mode: read-only` (typo) fails closed with `403` (`apps/api/src/mcp/readonly.test.ts`).
