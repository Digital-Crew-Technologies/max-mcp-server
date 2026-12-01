import { z } from "zod";
import {
  getDigitalCrewBaseUrl,
  resolveBearerToken,
} from "@/shared/http/digitalcrew-client";
import { getVerifiedHermesCallerHeader } from "@/shared/auth/request-context";
import { VERIFIED_HERMES_CALLER_HEADER } from "@/shared/auth/hermes-caller";
import { responseBodyText, sanitizeUpstreamError } from "@/shared/http/response";
import { fetchWithRetry } from "./http";
import { toPublishableShape } from "./mcp/publishable-schema";
import { buildOperationMeta, OPERATIONS_META_KEY } from "./mcp/operation-meta";

export { resolveBearerToken, fetchWithRetry, responseBodyText };

export function apiUrl(path: string): string {
  return `${getDigitalCrewBaseUrl()}${path}`;
}

export function authHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  // Forward the verified Hermes caller identity (if this request carries one) so
  // max-agent can run its tenant cross-check + capability allowlist. The bearer
  // above stays the authoritative identity; this header is only ever used
  // downstream to reject (tenant mismatch) or gate (capability), never to elevate.
  const caller = getVerifiedHermesCallerHeader();
  if (caller) {
    headers[VERIFIED_HERMES_CALLER_HEADER] = caller;
  }
  return headers;
}

export function buildQuery(params: Record<string, unknown>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      if (Array.isArray(v)) {
        for (const item of v) q.append(k, String(item));
      } else {
        q.set(k, String(v));
      }
    }
  }
  const qs = q.toString();
  return qs ? `?${qs}` : "";
}

export type McpServer = {
  registerTool: (
    name: string,
    config: Record<string, unknown>,
    handler: (input: any) => Promise<{
      content: Array<{ type: "text"; text: string }>;
      // Optional MCP error flag; mcp-handler forwards it to the client. Tools
      // that distinguish failures from results (e.g. CRM write-gate) set this.
      isError?: boolean;
    }>,
  ) => void;
};

export async function callApi(
  tokenOverride: string | undefined,
  fn: (token: string) => Promise<Response>,
): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }> {
  try {
    const token = resolveBearerToken(tokenOverride);
    const res = await fn(token);
    const text = await responseBodyText(res);
    if (!res.ok) {
      const detail = text ? sanitizeUpstreamError(text) : res.statusText;
      return {
        content: [{ type: "text", text: `API error (${res.status}): ${detail}` }],
        isError: true,
      };
    }
    return { content: [{ type: "text", text }] };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { content: [{ type: "text", text: `Error: ${msg}` }], isError: true };
  }
}

export function strip(input: Record<string, unknown>, ...keys: string[]): Record<string, unknown> {
  const out = { ...input };
  for (const k of keys) delete out[k];
  return out;
}

/** Typed key removal — prefer over `strip(...) as any` in tool handlers. */
export function omitKey<T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> {
  const out = { ...o } as Record<string, unknown>;
  for (const k of keys) delete out[k as string];
  return out as Omit<T, K>;
}

/** MCP tool annotation hints (forwarded by mcp-handler to clients). */
export const toolHints = {
  readOnly: { annotations: { readOnlyHint: true } },
  destructive: { annotations: { destructiveHint: true } },
  idempotent: { annotations: { idempotentHint: true } },
} as const;

export const withToken = { bearer_token: z.string().optional() };

// ── Grouped tool registration ──────────────────────────────────────────────
//
// Domain-grouped tool registration. Instead of exposing one MCP tool per
// action (e.g. linkedin_find_profile, linkedin_send_invitation, ...), this
// exposes ONE tool per domain (e.g. `linkedin`) whose inputSchema is a
// Zod discriminated union over its actions. The LLM still sees each action's
// original required + typed args — no specificity loss — but the catalog
// shrinks from ~90 flat tools to ~13 domain groups.
//
// Why server-side: smaller catalog = ~80% fewer schema tokens shipped to
// every model in the wider ecosystem, not just our own max-agent client.

/** A single action inside a grouped tool. */
export type GroupedActionDef = {
  /** Short action name (e.g. "find_profile"). Becomes the `action` literal. */
  action: string;
  /** Human-readable title. */
  title: string;
  /** Description shown to the model. */
  description: string;
  /** Zod shape (Record<string, ZodType>) for this action's args. */
  inputShape: Record<string, z.ZodTypeAny>;
  /**
   * MCP annotation hints for this action (from `toolHints`). Used only to
   * aggregate the group's own hints — a group is read-only iff every action
   * in it is. Optional: an action that omits it is treated as NOT read-only,
   * which is the safe default for a hint clients use to skip confirmation.
   */
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
  /** Handler — receives the parsed input (still includes bearer_token). */
  handler: (
    input: Record<string, unknown>,
  ) => Promise<{ content: Array<{ type: "text"; text: string }> }>;
};

/**
 * Register a single grouped tool whose inputSchema is a discriminated union
 * over all `actions`. Each branch carries its own typed args, so the model
 * sees identical per-action specificity to the flat catalog.
 *
 * The resulting tool's description lists every action so the model can
 * pick the right one before generating args.
 */
export function registerGroupedTool(
  server: McpServer,
  groupName: string,
  blurb: string,
  actions: GroupedActionDef[],
): void {
  if (actions.length === 0) return;

  // `action` is the discriminator. An action with its own `action` argument
  // would REPLACE the literal in its union branch below, and the operation
  // would silently vanish from the grouped catalog while flat mode still shows
  // it. Rename the argument and map it back to the upstream field in the handler.
  for (const a of actions) {
    if ("action" in a.inputShape) {
      throw new Error(
        `Action "${a.action}" in group "${groupName}" declares an argument named ` +
          `"action", which collides with the group's discriminator. Rename it ` +
          `(e.g. "decision", "operation", "rule_action") and map it back in the handler.`,
      );
    }
  }

  // Build per-action z.object with an `action` literal discriminator.
  // Each branch is z.object({ action: z.literal(name), ...args }) — the
  // shape Zod's discriminatedUnion requires.
  // NOTE: the `action` literal deliberately carries NO .describe(). The tool
  // description below already lists every action and its purpose, and a
  // per-literal describe() repeats that text verbatim inside the JSON Schema —
  // the same sentence shipped twice to every model, on every turn. Removing it
  // is pure token saving with no loss of information to the model.
  const branches = actions.map((a) =>
    z.object({
      action: z.literal(a.action),
      ...a.inputShape,
    }),
  );

  // Discriminated union over `action` — renders as JSON Schema oneOf, which
  // is what the model uses to pick the right per-action arg shape.
  // Zod's discriminatedUnion requires a tuple typed against the literal
  // discriminator field. Our branches array is correctly shaped at runtime
  // (we guarded actions.length above) but TS can't see the literal on each
  // branch through the .map(). Use a parameterized cast to the exact tuple
  // type the API expects.
  type ActionBranch = (typeof branches)[number];
  const unionSchema = z.discriminatedUnion(
    "action",
    branches as unknown as readonly [ActionBranch, ...ActionBranch[]],
  );

  // What actually goes on the wire. If this ever comes back null the tool
  // would publish an empty schema — the exact silent failure this guards.
  const publishedShape = toPublishableShape(unionSchema);
  if (!publishedShape) {
    throw new Error(
      `Grouped tool "${groupName}" produced no publishable input schema. It ` +
        `would reach the model with no arguments at all. See ` +
        `features/pilot-tools/mcp/publishable-schema.ts.`,
    );
  }

  const actionsList = actions
    .map((a) => `  • ${a.action} — ${a.description.split("\n")[0]}`)
    .join("\n");

  // A group is only read-only if EVERY action in it is: one write action makes
  // the whole tool a write, and a client that skips confirmation on a
  // readOnlyHint must never be told otherwise. Same logic for idempotent.
  // destructiveHint is the inverse — true if ANY action is destructive.
  const groupAnnotations = {
    readOnlyHint: actions.every((a) => a.annotations?.readOnlyHint === true),
    idempotentHint: actions.every((a) => a.annotations?.idempotentHint === true),
    destructiveHint: actions.some((a) => a.annotations?.destructiveHint === true),
  };

  server.registerTool(
    groupName,
    {
      title: `${groupName.charAt(0).toUpperCase()}${groupName.slice(1)} (grouped)`,
      description: `${blurb}\n\nActions (set "action": "<one of>"):\n${actionsList}`,
      annotations: groupAnnotations,
      // ⚠️ MUST be a raw shape, NOT `unionSchema`.
      //
      // @modelcontextprotocol/sdk 1.26 publishes a tool's inputSchema through
      // normalizeObjectSchema, which accepts only a raw shape or a schema with
      // `.shape`. A discriminated union has neither, so the SDK silently
      // published `{"type":"object","properties":{}}` — every grouped tool
      // reached the model with NO arguments at all, and nothing errored,
      // because the SDK's CALL path falls back to the original schema.
      // Verified over a real MCP client: 21 of 23 tools were empty.
      //
      // toPublishableShape flattens the union into `action` (an enum) plus
      // every branch's fields as optional. Per-action requirements are not
      // lost — `unionSchema` below still parses the input strictly before any
      // handler runs.
      inputSchema: publishedShape,
      // Each action's EXACT schema (required fields included), which the
      // flattened shape above cannot express. MCP `_meta` is client metadata:
      // it is listed in tools/list but is not part of what a client sends its
      // model. max-agent's hierarchical discovery reads it. See operation-meta.ts.
      _meta: { [OPERATIONS_META_KEY]: buildOperationMeta(actions) },
      // Not part of MCP — the SDK destructures only the keys it knows and
      // ignores this one. It carries the STRICT per-action union that governs
      // dispatch, so tests can assert on what the server actually enforces
      // rather than on the permissive shape it publishes.
      _strictInputSchema: unionSchema,
    } as Record<string, unknown>,
    async (input: Record<string, unknown>) => {
      const action = String((input as { action?: unknown }).action ?? "");
      const handler = actions.find((a) => a.action === action)?.handler;
      if (!handler) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Unknown action "${action}" for group "${groupName}". Valid: ${actions
                .map((a) => a.action)
                .join(", ")}`,
            },
          ],
          isError: true,
        };
      }
      // The PUBLISHED shape is deliberately permissive — every field optional,
      // because a field required by one action is not required by another.
      // The strict union is what actually governs: parse against it here so a
      // missing or mistyped argument is rejected with a useful message rather
      // than reaching the upstream API as a malformed request.
      const parsed = unionSchema.safeParse(input);
      if (!parsed.success) {
        const detail = parsed.error.issues
          .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
          .join("; ");
        return {
          content: [
            {
              type: "text" as const,
              text:
                `Invalid arguments for ${groupName}.${action}: ${detail}. ` +
                `Check the action's required fields and try again.`,
            },
          ],
          isError: true,
        };
      }

      // Forward the ORIGINAL input, not parsed.data. Zod's object parse strips
      // unknown keys, and an action whose shape happens not to declare
      // bearer_token would have it silently removed on the way to the handler —
      // turning a validation step into a data-loss step. The parse above is a
      // gate, not a transform.
      const { action: _drop, ...args } = input;
      void _drop;
      return handler(args);
    },
  );
}
