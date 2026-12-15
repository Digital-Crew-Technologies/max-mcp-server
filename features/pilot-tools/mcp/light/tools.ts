// The `light` catalog: a few small tools over every operation of the server.
// See docs/adr/008-light-catalog-profile.md.

import { z } from "zod";
import type { McpServer } from "../../shared";
import {
  DIRECT_OPERATIONS,
  LIGHT_MAX_TOKENS,
  LIGHT_MAX_TOOLS,
  LIGHT_TOOL,
  estimateTokens,
} from "./config";
import { dispatch } from "./dispatch";
import { exampleCall, slimSchema } from "./example";
import {
  buildOperationIndex,
  onePurpose,
  resolveOperation,
  type Operation,
  type OperationIndex,
  type ToolResult,
} from "./operations";
import {
  buildSearchIndex,
  closestOperations,
  rankOperations,
  resolveDomain,
  type SearchIndex,
} from "./search";

type Registrar = (server: McpServer) => void;
type Built = { index: OperationIndex; search: SearchIndex };

const ok = (body: unknown): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(body) }],
});
const fail = (body: unknown): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(body) }],
  isError: true,
});

// The index is the same for every request of a deployment: it depends only on
// the registrars and on the flags that gate registrations. Building it runs
// every registrar and renders ~500 JSON Schemas, so it is built once per
// registrar and flag combination and reused. Handlers hold no request state —
// they read the caller's bearer from the request context when they run.
let cache = new WeakMap<Registrar, Map<string, Built>>();

function flagsKey(): string {
  return Object.keys(process.env)
    .filter((k) => k.startsWith("ENABLE_"))
    .sort()
    .map((k) => `${k}=${process.env[k]}`)
    .join("&");
}

/**
 * Build (or reuse) the operation index for the current flags. Pass the same
 * `registerPilotFull` function each time: it is the cache key.
 */
export function lightIndex(registerProfile: Registrar, registerPilotFull: Registrar): Built {
  let perFlags = cache.get(registerPilotFull);
  if (!perFlags) {
    perFlags = new Map();
    cache.set(registerPilotFull, perFlags);
  }
  const key = flagsKey();
  let built = perFlags.get(key);
  if (!built) {
    const index = buildOperationIndex(registerProfile, registerPilotFull);
    built = { index, search: buildSearchIndex(index) };
    perFlags.set(key, built);
  }
  return built;
}

/** Test hook: forget every cached index. */
export function resetLightIndexCache(): void {
  cache = new WeakMap();
}

// ── published input schemas ────────────────────────────────────────────────
// The JSON Schema shown to the model is exact (types, which field is
// required), but the Zod side accepts anything: a wrong call must reach the
// handler, which answers with a correction a model can act on, instead of
// being rejected by the SDK with a raw validation dump.
const field = (type: string, description: string, extra: Record<string, unknown> = {}) =>
  z.any().optional().meta({ type, description, ...extra });

const loose = (shape: Record<string, z.ZodTypeAny>, required: string[]) =>
  z.looseObject(shape).meta({ required, additionalProperties: true });

const SEARCH_LIMIT_DEFAULT = 8;
const SEARCH_LIMIT_MAX = 25;
const SCHEMA_BATCH_MAX = 10;
const DOMAIN_ABOUT_MAX = 110;
const DESCRIPTION_MAX = 1200;

function searchResult(built: Built, input: Record<string, unknown>): ToolResult {
  const { index, search } = built;
  const query = typeof input.query === "string" ? input.query.trim() : "";
  const rawDomain = typeof input.domain === "string" ? input.domain.trim() : "";

  if (query === "" && rawDomain === "") {
    return ok({
      domains: index.domains.map((d) => ({
        name: d.name,
        about: onePurpose(d.summary, DOMAIN_ABOUT_MAX),
        operations: d.operations,
      })),
      hint: `Call again with "query" (plain words) and/or "domain".`,
    });
  }

  let domain: string | undefined;
  if (rawDomain !== "") {
    domain = resolveDomain(search, rawDomain);
    if (!domain) {
      return fail({
        error: "unknown_domain",
        message: `No domain "${rawDomain.slice(0, 60)}".`,
        domains: index.domains.map((d) => d.name),
        fix: `Use one of "domains", or search with "query" only.`,
      });
    }
  }

  const ranked = rankOperations(search, query, domain);
  // A whole domain is listed in full; a query returns the best few.
  const wanted = Number(input.limit);
  const limit = Number.isInteger(wanted) && wanted > 0
    ? Math.min(wanted, query === "" ? ranked.length : SEARCH_LIMIT_MAX)
    : query === "" ? ranked.length : SEARCH_LIMIT_DEFAULT;
  const shown = ranked.slice(0, limit).map(({ op }) => ({
    id: op.id,
    purpose: query === "" ? onePurpose(op.description, 80) : op.purpose,
    read: op.readOnly,
    ...(op.required.length > 0 ? { required: op.required } : {}),
  }));

  if (shown.length === 0) {
    return ok({
      operations: [],
      hint: `No match for "${query.slice(0, 60)}"${domain ? ` in ${domain}` : ""}. Try other words, or one of these domains.`,
      domains: index.domains.map((d) => d.name),
    });
  }
  return ok({
    operations: shown,
    total: ranked.length,
    next: `${LIGHT_TOOL.schemas} for the exact fields, then ${LIGHT_TOOL.read} (read: true) or ${LIGHT_TOOL.run}.`,
  });
}

function schemasResult(built: Built, input: Record<string, unknown>): ToolResult {
  let wanted: unknown = input.operations ?? input.operation ?? input.ids ?? input.id;
  if (typeof wanted === "string") {
    const text = wanted.trim();
    try {
      wanted = text.startsWith("[") ? JSON.parse(text) : text.split(/[\s,]+/).filter(Boolean);
    } catch {
      wanted = text.split(/[\s,]+/).filter(Boolean);
    }
  }
  if (!Array.isArray(wanted) || wanted.length === 0) {
    return fail({
      error: "missing_operations",
      message: `Give 1 to ${SCHEMA_BATCH_MAX} operation ids in "operations", for example {"operations":["deals.list_deals","deals.create_deal"]}.`,
      fix: `Find ids with ${LIGHT_TOOL.search}.`,
    });
  }

  const ids = wanted.slice(0, SCHEMA_BATCH_MAX);
  const operations = ids.map((raw) => {
    const op = resolveOperation(built.index, raw);
    if (!op) {
      return {
        id: String(raw).slice(0, 80),
        error: "unknown_operation",
        closest: closestOperations(built.search, String(raw), 3).map((c) => ({
          id: c.id,
          purpose: c.purpose,
        })),
      };
    }
    return describeOperation(op);
  });
  return ok({
    operations,
    ...(wanted.length > ids.length
      ? { note: `Only the first ${SCHEMA_BATCH_MAX} were returned; ask for the other ${wanted.length - ids.length} in another call.` }
      : {}),
  });
}

function describeOperation(op: Operation) {
  const description = op.description.replace(/\s+/g, " ").trim();
  return {
    id: op.id,
    read: op.readOnly,
    call: op.readOnly ? LIGHT_TOOL.read : LIGHT_TOOL.run,
    description:
      description.length > DESCRIPTION_MAX ? `${description.slice(0, DESCRIPTION_MAX - 1)}…` : description,
    schema: slimSchema(op.inputSchema),
    example: exampleCall(op),
  };
}

/** What a dispatcher was really given, however the model shaped the call. */
function dispatcherInput(input: Record<string, unknown>) {
  const { operation, arguments: args, skip, ...rest } = input;
  const extras = Object.keys(rest);
  // Fields written next to "operation" instead of inside "arguments".
  const merged = args === undefined || args === null || args === "" ? (extras.length > 0 ? rest : undefined) : args;
  return { operation, arguments: merged, skip };
}

type ToolDef = {
  name: string;
  config: Record<string, unknown>;
  handler: (input: Record<string, unknown>) => Promise<ToolResult>;
};

function coreTools(built: Built): ToolDef[] {
  const { index, search } = built;
  return [
    {
      name: LIGHT_TOOL.search,
      config: {
        title: "Search operations",
        description:
          `Find what Max can do: campaigns, prospects, lists, companies, deals, inbox, LinkedIn, meetings, tasks, enrichment, analytics. ` +
          `Give "query" in plain words (English or French) and/or a "domain". Returns operation ids, each with a one-line purpose, ` +
          `"read" (true = safe read) and its required fields. No arguments: lists the domains. ` +
          `Steps: ${LIGHT_TOOL.search}, then ${LIGHT_TOOL.schemas}, then ${LIGHT_TOOL.read} or ${LIGHT_TOOL.run}.`,
        inputSchema: loose(
          {
            query: field("string", `What you want to do, e.g. "reply rate of a campaign".`),
            domain: field("string", `Limit to one domain, e.g. "deals". Alone: lists all its operations.`),
            limit: field("integer", `Max results (default ${SEARCH_LIMIT_DEFAULT}).`),
          },
          [],
        ),
        annotations: { readOnlyHint: true, idempotentHint: true },
      },
      handler: async (input) => searchResult(built, input),
    },
    {
      name: LIGHT_TOOL.schemas,
      config: {
        title: "Get operation schemas",
        description:
          `Exact arguments of operations: for each id, its JSON Schema (required fields included) and a minimal example call. ` +
          `Up to ${SCHEMA_BATCH_MAX} ids per call. Use it before the first call of an operation.`,
        inputSchema: loose(
          {
            operations: field("array", `Operation ids from ${LIGHT_TOOL.search}, e.g. ["deals.list_deals"].`, {
              items: { type: "string" },
            }),
          },
          ["operations"],
        ),
        annotations: { readOnlyHint: true, idempotentHint: true },
      },
      handler: async (input) => schemasResult(built, input),
    },
    {
      name: LIGHT_TOOL.read,
      config: {
        title: "Get data (read-only)",
        description:
          `Run one READ operation (read: true) and return its result. Changes nothing; refuses writes. ` +
          `Long lists are cut: when the result has "_page.next", pass it back unchanged to get the next page.`,
        inputSchema: loose(
          {
            operation: field("string", `Operation id, e.g. "prospects.list_prospects".`),
            arguments: field("object", `The operation's fields. {} when it needs none.`),
            skip: field("integer", `Only when copied from "_page.next".`),
          },
          ["operation"],
        ),
        annotations: { readOnlyHint: true },
      },
      handler: async (input) => dispatch(index, search, { ...dispatcherInput(input), readOnly: true }),
    },
    {
      name: LIGHT_TOOL.run,
      config: {
        title: "Run operation (can write)",
        description:
          `Run any operation, including ones that CHANGE data, send messages or cost credits (create, update, delete, send, launch, enrich). ` +
          `For reads use ${LIGHT_TOOL.read}. A wrong call returns the fields to fix and a valid example.`,
        inputSchema: loose(
          {
            operation: field("string", `Operation id, e.g. "deals.create_deal".`),
            arguments: field("object", `The operation's fields, exactly as its schema says.`),
          },
          ["operation"],
        ),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
      },
      handler: async (input) => dispatch(index, search, { ...dispatcherInput(input), readOnly: false }),
    },
  ];
}

/** A read operation published under its own name, with its own exact schema. */
function directTool(built: Built, op: Operation, name: string): ToolDef {
  const properties = (slimSchema(op.inputSchema).properties ?? {}) as Record<string, Record<string, unknown>>;
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const [key, schema] of Object.entries(properties)) {
    const { type, description, ...extra } = schema;
    shape[key] = z.any().optional().meta({
      ...(typeof type === "string" ? { type } : {}),
      ...(typeof description === "string" ? { description } : {}),
      ...extra,
    });
  }
  return {
    name,
    config: {
      title: op.title,
      description: op.purpose,
      inputSchema: loose(shape, op.required),
      annotations: { readOnlyHint: true },
    },
    handler: async (input) => {
      const { skip, ...args } = input;
      return dispatch(built.index, built.search, {
        operation: op.id,
        arguments: args,
        skip,
        readOnly: true,
      });
    },
  };
}

const wireJson = (schema: z.ZodTypeAny) =>
  z.toJSONSchema(schema, { target: "draft-7", io: "input", unrepresentable: "any" });

/** Size of tool definitions as a model receives them (name, description, schema). */
export function definitionChars(tools: ReadonlyArray<{ name: string; config: Record<string, unknown> }>): number {
  return JSON.stringify(
    tools.map((t) => ({
      name: t.name,
      description: t.config.description,
      inputSchema: wireJson(t.config.inputSchema as z.ZodTypeAny),
    })),
  ).length;
}

/**
 * The light catalog's tools for the current flags. Direct tools are added in
 * priority order while the tool and token budgets hold, so the catalog fits
 * by construction whatever lands in DIRECT_OPERATIONS.
 */
export function lightTools(registerProfile: Registrar, registerPilotFull: Registrar): ToolDef[] {
  const built = lightIndex(registerProfile, registerPilotFull);
  const tools = coreTools(built);
  for (const entry of DIRECT_OPERATIONS) {
    if (tools.length >= LIGHT_MAX_TOOLS) break;
    if (tools.some((t) => t.name === entry.tool)) continue;
    const op = built.index.byId.get(entry.operation);
    if (!op || !op.readOnly) continue;
    const candidate = directTool(built, op, entry.tool);
    if (estimateTokens(definitionChars([...tools, candidate])) > LIGHT_MAX_TOKENS) continue;
    tools.push(candidate);
  }
  return tools;
}

/** Register the whole light catalog on `server`. */
export function registerLightCatalog(
  server: McpServer,
  registerProfile: Registrar,
  registerPilotFull: Registrar,
): void {
  for (const tool of lightTools(registerProfile, registerPilotFull)) {
    server.registerTool(tool.name, tool.config, tool.handler);
  }
}
