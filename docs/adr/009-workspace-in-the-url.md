# ADR-009: The workspace of a connection is in its URL

## Status

Accepted.

## Context

The only endpoint was `/mcp`, and the workspace came from the credential: a Max
API key belongs to one workspace. Someone who works in three workspaces needed
three keys behind three identical URLs, and could not tell the connections
apart. For a signed-in member (max-agent's own chat), the workspace was the one
value stored on the account, so a chat in one browser tab followed a workspace
switch made in another.

max-agent now accepts personal API keys, which reach every workspace their
owner is a member of, and a request header, `X-Active-Workspace-Id`, that names
the workspace a request works in.

## Decision

**Naming the workspace.** `/mcp/<workspace_id>` names it on the URL.
`X-Active-Workspace-Id` names it in a header on plain `/mcp`; max-agent's chat
uses that form because a server older than this change ignores the header but
would answer 404 to the path. A path segment that is not a UUID is a 404, a
header that is not a UUID is a 400, and a path and a header that differ are a
400. A malformed value is never ignored: that would silently fall back to
another workspace. `/mcp` without either behaves as before.

**One rewrite, not a second route.** Middleware rewrites `/mcp/<workspace_id>`
to `/mcp` and leaves the workspace in the header. mcp-handler matches exact
pathnames, and a dynamic route would have been a second function with its own
handler, circuit breaker and dead-letter memory. The header has no internal
twin: middleware removes what the client sent and writes the value it settled,
so the route and the tools read one trusted header.

**Checking the key.** Middleware asks max-agent's verify route with the header
and compares `workspace_id` in the answer with the workspace asked for.

| Answer | Gateway |
|--------|---------|
| 200, same workspace | admitted |
| 200, another workspace or none | 403 `workspace_mismatch` |
| 200, personal key, no workspace asked, several reachable | 400 `workspace_required`, with the URL of each |
| 200, personal key, no workspace asked, one reachable | admitted, and the request is pinned to it |
| 403 `workspace_mismatch` / `workspace_forbidden` | 403, same code |
| 401 | 401 |
| timeout, network error, 5xx | 503 with `Retry-After`, or the outage grace |

The comparison is what makes deploy order free. A max-agent older than the
header ignores it and answers with the key's own workspace, which is refused
unless it is the right one.

The code is in `error.data.code` of the JSON-RPC error. A refusal about the
workspace is never a 401: a 401 tells an MCP client its credential is dead.

**Caches.** Verdicts and the one-hour outage grace are kept per (key,
workspace). A 403 ends the grace for that workspace; a 401 ends it for the key
everywhere. Notion access tokens are not cached at all any more. The Notion tools
read api.notion.com directly, so fetching the token is the one moment max-agent
checks the caller. A cached token outlived the membership it was issued for, and
one keyed by credential would also have crossed workspaces. The circuit breaker
stays per host, because it measures whether max-agent is up. Dead-letter entries
record `workspaceId`, which a replay must send.

**Sending it.** `fetchWithRetry` sets the header on every call to
`DIGITALCREW_API_BASE_URL`, after anything the caller set, and on no other
host. `test/contract/active-workspace.test.ts` runs every operation of the
catalog and checks each request it makes. No tool takes a workspace argument.

## Consequences

- One connection per workspace. A model cannot move between workspaces inside a
  connection, so a text it reads cannot steer a write into another tenant.
- `get_current_workspace` returns the workspace in use and, for a personal key,
  the list of the others.
- **Not verified by the gateway:** a member's token sent with
  `MCP_GATEWAY_SECRET`. The gateway forwards the workspace and max-agent checks
  membership on every call. With a max-agent that predates the header, such a
  request would work in the account's current workspace. Only max-agent sends
  requests in this form, and it sends the header only once it understands it.
- A Max API key sent as the bearer together with the shared secret is verified
  when a workspace is named, and not otherwise, as before.
- A membership that ends is refused by max-agent on the next tool call, Notion
  tools included (one small extra request each). The gateway itself may keep
  admitting the connection for up to five minutes, or for the outage grace while
  max-agent is unreachable. No workspace data comes from the gateway alone.
- `/mcp/<anything else>` used to reach Next's HTML 404 after authentication. It
  is now a JSON-RPC 404 before it.
