// Catalog profiles. A profile is what one MCP connection exposes to a model:
//
//   full   today's default catalog (one grouped tool per domain).
//   light  the lean profile built on branch claude/max-audit-light-catalog:
//          at most 10 tools and 4,000 tokens: a search over operations, a
//          schema lookup and a dispatcher. Selected in process through an
//          option on the registration entry point.
//
// The runner, the oracle and the grader only know this interface. `light`
// plugs in when its branch lands; until then `loadProfile("light")` reports
// it as pending instead of inventing a stand-in.

import { connectCatalog, type CatalogId, type Connection, type ToolDef, type ToolResult } from "./server";

export const LIGHT_MAX_TOOLS = 10;
export const LIGHT_MAX_TOKENS = 4000;

/** Tool definition in the OpenAI-compatible `tools` format. */
export interface ModelTool {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface CatalogProfile {
  id: CatalogId;
  available: boolean;
  /** Why the profile cannot run, when `available` is false. */
  reason?: string;
  tools: ToolDef[];
  modelTools: ModelTool[];
  stats: { toolCount: number; operationCount: number; definitionChars: number; approxTokens: number };
  /** Per-step prompt-token budget the acceptance gate holds this profile to. */
  promptTokenBudgetPerStep: number | null;
  /** Tool calls a task may spend in this profile, given its base budget. */
  toolCallBudget(base: number): number;
  call(token: string, name: string, args: Record<string, unknown>): Promise<ToolResult>;
  /** Map a canonical operation onto a concrete tool call in this profile. */
  resolve(operation: string, args: Record<string, unknown>): { name: string; args: Record<string, unknown> } | null;
}

/** Rough token count of the tool definitions (4 characters per token). */
export function approxTokens(chars: number): number {
  return Math.ceil(chars / 4);
}

function toModelTools(tools: ToolDef[]): ModelTool[] {
  return tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } }));
}

function stats(tools: ToolDef[]): CatalogProfile["stats"] {
  const definitionChars = JSON.stringify(toModelTools(tools)).length;
  return {
    toolCount: tools.length,
    operationCount: tools.reduce((n, t) => n + Math.max(1, t.operations.length), 0),
    definitionChars,
    approxTokens: approxTokens(definitionChars),
  };
}

/**
 * Canonical operation names: `group.action` always works; a bare action or
 * tool name works when it is unique across the catalog (`list_prospects`).
 */
function operationIndex(tools: ToolDef[]): Map<string, { tool: string; action?: string }> {
  const index = new Map<string, { tool: string; action?: string }>();
  const seen = new Map<string, number>();
  for (const t of tools) for (const o of t.operations) seen.set(o.action, (seen.get(o.action) ?? 0) + 1);
  for (const t of tools) {
    if (t.operations.length === 0) index.set(t.name, { tool: t.name });
    for (const o of t.operations) {
      index.set(`${t.name}.${o.action}`, { tool: t.name, action: o.action });
      if (seen.get(o.action) === 1 && !index.has(o.action)) index.set(o.action, { tool: t.name, action: o.action });
    }
  }
  return index;
}

function fullProfile(conn: Connection): CatalogProfile {
  const index = operationIndex(conn.tools);
  return {
    id: "full",
    available: true,
    tools: conn.tools,
    modelTools: toModelTools(conn.tools),
    stats: stats(conn.tools),
    promptTokenBudgetPerStep: null,
    toolCallBudget: (base) => base,
    call: (token, name, args) => conn.call(token, name, args),
    resolve(operation, args) {
      const hit = index.get(operation);
      if (!hit) return null;
      return { name: hit.tool, args: hit.action ? { action: hit.action, ...args } : args };
    },
  };
}

/**
 * The light profile's dispatcher is recognised by shape, not by name, because
 * its branch has not landed: a tool whose input has one field naming the
 * operation and one object field carrying its arguments.
 */
function findDispatcher(tools: ToolDef[]): { tool: string; opKey: string; argsKey: string } | null {
  const found: { tool: string; opKey: string; argsKey: string }[] = [];
  for (const t of tools) {
    const props = (t.inputSchema.properties ?? {}) as Record<string, { type?: string }>;
    const opKey = ["operation", "op", "operation_id", "name"].find((k) => k in props);
    const argsKey = ["arguments", "args", "params", "input"].find((k) => k in props);
    if (opKey && argsKey) found.push({ tool: t.name, opKey, argsKey });
  }
  // With a read-only dispatcher and a general one, the general one can run everything.
  return found.find((d) => /run|execute|invoke|call/.test(d.tool)) ?? found[found.length - 1] ?? null;
}

function lightProfile(conn: Connection, full: CatalogProfile): CatalogProfile {
  const s = stats(conn.tools);
  const dispatcher = findDispatcher(conn.tools);
  const base = { id: "light" as const, tools: conn.tools, modelTools: toModelTools(conn.tools), stats: s, promptTokenBudgetPerStep: LIGHT_MAX_TOKENS };
  const pending = (reason: string): CatalogProfile => ({ ...base, available: false, reason, toolCallBudget: (b) => b, call: async () => ({ text: reason, isError: true }), resolve: () => null });

  if (s.toolCount > LIGHT_MAX_TOOLS) {
    return pending(`pending: the registration entry point ignored { catalog: "light" } and returned ${s.toolCount} tools (the light catalog has at most ${LIGHT_MAX_TOOLS}). Branch claude/max-audit-light-catalog is not merged into this tree.`);
  }
  if (!dispatcher) return pending("pending: the light catalog exposes no dispatcher tool (one field naming the operation, one carrying its arguments).");

  return {
    ...base,
    available: true,
    // Each new operation may cost a search and a schema lookup before the call.
    toolCallBudget: (b) => b * 3 + 2,
    call: (token, name, args) => conn.call(token, name, args),
    resolve(operation, args) {
      const hit = full.resolve(operation, {});
      if (!hit) return null;
      const action = typeof hit.args.action === "string" ? hit.args.action : undefined;
      return { name: dispatcher.tool, args: { [dispatcher.opKey]: action ? `${hit.name}.${action}` : hit.name, [dispatcher.argsKey]: args } };
    },
  };
}

const cache = new Map<CatalogId, Promise<CatalogProfile>>();

export function loadProfile(id: CatalogId): Promise<CatalogProfile> {
  let existing = cache.get(id);
  if (!existing) {
    existing = (async () => {
      const full = fullProfile(await connectCatalog("full"));
      return id === "full" ? full : lightProfile(await connectCatalog("light"), full);
    })();
    cache.set(id, existing);
  }
  return existing;
}
