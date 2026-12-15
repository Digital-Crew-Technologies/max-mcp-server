# ADR-008: A `light` catalog profile, chosen per connection

## Status

Accepted.

## Context

The default grouped catalog is 47 tools and about 103,000 tokens of
definitions (`pnpm catalog:measure`), sent to the model on every step by any
client that loads it. Each grouped tool publishes a flattened schema: an
`action` enum plus every field of every action as optional (`deals`: 35
actions, 58 fields, only `action` required). A provider cannot validate a call
against it and a small model has to guess which fields go with which action.

max-agent works around this on its side: it reads the per-operation schemas
published in `_meta` (ADR-007) and gives its model discovery tools. An external
MCP client such as Claude gets the whole catalog. Max is also getting two user
modes, Light and Heavy, and most tasks have to work on Light, a small and cheap
model.

## Decision

The server serves a second catalog, `light`, over the same operations.

**Selection.** Per connection, on `/mcp`: the query parameter
`?catalog=light|full` or the header `X-MCP-Catalog: light|full`. The query
parameter wins when both are sent. The default is `full`, which is unchanged
(same tools, same schemas, same `_meta`). An unknown value is answered with a
400 that names the valid ones, so a typo cannot silently serve the large
catalog. In-process, `registerPilotMcpTools(server, { catalog })` and
`registerMcpCatalog(server, { catalog })` take the same choice; for `light`
either call registers the whole catalog.

**Operation ids.** `<tool>.<action>` for a grouped action (`deals.list_deals`),
the tool name for an ungrouped tool (`get_workspace_profile`). This is how the
full catalog addresses the same operation, so the two profiles can be compared
task for task. The index is built by running the full catalog's registrars
against a recorder: descriptions, strict Zod schemas, read-only flags and
handlers are the ones the full catalog uses, and an operation a flag keeps
unregistered is not in the index.

**Tools.** At most 10 tools and 4,000 tokens of definitions.

| Tool | What it does |
|------|--------------|
| `search_operations` | Free-text query and/or domain → the best few operation ids, each with a one-line purpose, a `read` flag and its required fields. No arguments lists the domains. |
| `get_operation_schemas` | For up to 10 ids: the exact JSON Schema (required fields included) and a minimal valid example call. |
| `get_data` | Runs one operation by id, **reads only**. Refuses anything not classified as a read. |
| `run_operation` | Runs any operation by id, writes included. |
| direct tools | A few high-value reads published under their own name with their own schema (`get_workspace_profile`, then others while the budget holds). |

Search is a deterministic lexical ranker (`light/search.ts`): the query is
normalized, expanded through a synonym table that maps English and French
vocabulary to the catalog's words (`light/synonyms.ts`), and scored against
names, descriptions and domain summaries with IDF weights. No embeddings, no
network.

**Two dispatchers, and why.** A client that decides approval from a tool's
name sees one entry point for every write and every read. max-agent treats a
name as a read only if it has a read verb token (get, list, search, find,
lookup) and no write verb token (run, create, set, update); everything else is
staged for human approval. So:

- `run_operation` has a write verb. It is staged for approval, which is right:
  it can create, send, delete and spend.
- `get_data`, `search_operations`, `get_operation_schemas` and the direct tools
  read as reads and declare `readOnlyHint`. `get_data` enforces it on the
  server: an operation that is not a read is refused before its handler runs.

A read is an operation whose registration declares `readOnlyHint`, plus a
reviewed list (`EXTRA_READ_OPERATIONS`) of operations that are reads but were
registered without the hint. A test holds each entry of that list to
"issues only GET requests". Adding the hint at the source would change the full
catalog's `_meta`, which this change must not do.

**Errors.** A failed call says what to change: the field, the problem
(missing, wrong type, value not allowed, unknown field with a "did you mean"),
what was expected, the required fields and a minimal valid call. An unknown id
returns the closest ids. Obvious slips are accepted: `deals/list_deals`, a bare
`list_deals` when it is unique, arguments sent as a JSON string or next to
`operation`, `"25"` for `25`. The published input schemas of the light tools
are exact, but their Zod side is permissive, so a wrong call reaches the
handler and gets this answer instead of the SDK's validation dump.

**Results.** One line of JSON; `null`, `""`, `[]` and `{}` are dropped; ids are
kept. A list is cut to 25 items (200 for lists of plain values). For a read
with its own paging arguments the page size is set to the cap before the call,
so `_page.next` is the upstream cursor, page or offset. A list that an
operation cannot page is cut by the server and `_page.next` carries `skip`.
Either way `_page` gives `shown`, the `total` when known and the exact
`{operation, arguments}` for the next page. Writes are never re-run to page.

**Direct tools.** `DIRECT_OPERATIONS` (`light/config.ts`) lists operation ids
in priority order. An entry is published only if the operation is registered,
is a read, and the catalog still fits both budgets with it; otherwise it is
skipped and stays reachable through `get_data`. The composite reads being added
on another branch are listed already and take their slots when they land.

## Consequences

- Measured (`pnpm catalog:measure`, default flags): `full` 47 tools, 380,299
  bytes, about 102,784 tokens; `light` 9 tools, 6,864 bytes, about 1,855
  tokens. A light client pays for schemas on demand, a few hundred tokens per
  operation it actually uses.
- A light task costs more round trips: typically search, schema, call. The
  direct tools remove them for the most common reads.
- `test/contract/light-catalog.test.ts` enforces the budget, that every
  full-catalog operation can be found, described and run through light (with
  every flag on and off), that flag-gated operations stay unreachable without
  their flag, that `get_data` runs exactly the reads, and that `full` is what
  it was.
- The synonym table and `OPERATION_KEYWORDS` are data to maintain. A benchmark
  that shows a query missing its operation is fixed by adding a row.
- Purchase, admin and simulator operations stay behind their flags in both
  profiles. Authentication is unchanged: the middleware runs before the route
  and the handlers are the same.
- Not changed: `full` responses are not compacted. Operations that are reads
  but query by POST (the HubSpot lookups) go through `run_operation` until
  their registration declares `readOnlyHint`.
