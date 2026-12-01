# ADR-007: Publish each grouped action's exact schema in `_meta`

## Status

Accepted.

## Context

A grouped tool publishes a flattened `inputSchema`: `action` is an enum and
every action's fields are optional (ADR-006, `publishable-schema.ts`). The
server still validates each call against the strict per-action union, but a
client cannot tell which fields a given action requires.

max-agent is adding hierarchical tool discovery behind its `MAX_TOOL_TIERING`
flag: instead of sending the whole catalog to the model on every step (about
94,000 tokens in grouped mode), it gives the model a short domain index and
hands over exact per-operation schemas only when the model asks for them. A
benchmark of this approach over the same 473 operations (15 workflows, real
model, Langfuse-traced) used 83.7% fewer tokens and cost 51.6% less than flat
mode, with every task completed. It needs to know what each operation takes.

## Decision

Every grouped tool carries `_meta["tech.digitalcrew.max/operations"]`: one
entry per action, in the same order as the `action` enum, with the action
name, its description, a read-only flag, and its exact JSON Schema (draft-7,
input side). The schemas are rendered from the same Zod shapes the server
validates against. `bearer_token` is omitted.

MCP reserves `_meta` for client metadata. It is listed in `tools/list` but is
not part of the tool definition a client passes to its model, so the
model-facing catalog is byte-for-byte unchanged (355,159 bytes, default flags).

## Consequences

- `tools/list` grows from about 355 KB to about 771 KB. Only clients read the
  extra bytes; models do not.
- `test/contract/operation-meta.test.ts` checks that every grouped tool lists
  exactly its actions, that all 473 default operations are covered, and that
  each published `required` list matches what the strict union enforces.
- Clients that ignore `_meta` see no change.
