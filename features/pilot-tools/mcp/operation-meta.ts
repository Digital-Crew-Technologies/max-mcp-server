// Publish each grouped action's EXACT input schema alongside the grouped tool.
//
// ── WHY ───────────────────────────────────────────────────────────────────
// A grouped tool's published inputSchema is flattened (see
// publishable-schema.ts): `action` is an enum and every action's fields are
// optional, because the MCP SDK cannot publish a top-level union. Strict
// validation still happens on the server, but a client can no longer tell
// which fields a given action requires.
//
// max-agent's tool tiering (hierarchical discovery) hands the model exact
// per-operation schemas on demand instead of the whole catalog. It can only do
// that if the server says what each operation takes. This module renders that
// information into the tool's `_meta`, which MCP reserves for client metadata:
// it travels in tools/list but is not part of the tool definition a client
// passes to its model.
//
// The schemas are derived from the same Zod shapes the server validates
// against, so they cannot drift from what the server enforces.

import { z } from "zod";

/** Namespaced per the MCP `_meta` key convention (reverse-DNS prefix). */
export const OPERATIONS_META_KEY = "tech.digitalcrew.max/operations";

/** One operation of a grouped tool, as published in `_meta`. */
export type PublishedOperation = {
  /** The `action` value that selects this operation. */
  action: string;
  /** The operation's own description (what it does, how to use it). */
  description: string;
  /** True only when the operation is declared read-only. */
  readOnly: boolean;
  /** JSON Schema (draft-7, input side) of the operation's arguments. */
  inputSchema: Record<string, unknown>;
};

type ActionLike = {
  action: string;
  description: string;
  inputShape: Record<string, z.ZodTypeAny>;
  annotations?: { readOnlyHint?: boolean };
};

// What the MCP SDK uses when it publishes tools/list: draft-7, input side.
// `unrepresentable: "any"` keeps a transform or custom check from throwing;
// the server still enforces it.
const WIRE = { target: "draft-7", io: "input", unrepresentable: "any" } as const;

/**
 * Render one exact JSON Schema per action. `bearer_token` is omitted: it is a
 * fallback transport credential, never something a model should fill in.
 */
export function buildOperationMeta(actions: readonly ActionLike[]): PublishedOperation[] {
  return actions.map((a) => {
    const { bearer_token: _omit, ...shape } = a.inputShape;
    void _omit;
    const inputSchema = z.toJSONSchema(z.object(shape), WIRE) as Record<string, unknown>;
    delete inputSchema.$schema;
    return {
      action: a.action,
      description: a.description,
      readOnly: a.annotations?.readOnlyHint === true,
      inputSchema,
    };
  });
}
