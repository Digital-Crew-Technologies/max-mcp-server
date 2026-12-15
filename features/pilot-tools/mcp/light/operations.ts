// The operation index behind the light catalog.
//
// It is built by running the SAME registrars the full catalog runs, against a
// recorder, in grouped mode. Nothing is re-declared here: an operation's id,
// description, read/write class, strict Zod schema and handler all come from
// the registration the full catalog publishes, so the two profiles cannot
// drift, and a flag-gated operation (purchases, admin, simulators) that is not
// registered is not in the index either.
//
// OPERATION IDS
//   grouped tool action  → "<tool>.<action>"   e.g. "deals.list_deals"
//   ungrouped tool       → the tool name       e.g. "get_workspace_profile"
// which is exactly how the full catalog addresses the same operation
// (`deals` with action "list_deals"), so a benchmark can compare like for like.

import { z } from "zod";
import type { McpServer } from "../../shared";
import {
  buildOperationMeta,
  OPERATIONS_META_KEY,
  type PublishedOperation,
} from "../operation-meta";
import { EXTRA_READ_OPERATIONS } from "./config";

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

export type Operation = {
  /** Stable id: "<tool>.<action>" or a bare tool name. */
  id: string;
  /** The grouped tool it lives in, or a derived domain for ungrouped tools. */
  domain: string;
  /** The action (or the tool name when ungrouped). */
  action: string;
  title: string;
  description: string;
  /** One line, for search results. */
  purpose: string;
  /** Classified as a read: declared read-only, or on the reviewed allowlist. */
  readOnly: boolean;
  /** Exact JSON Schema of the arguments (draft-7), without bearer_token. */
  inputSchema: Record<string, unknown>;
  /** Names of the arguments the operation accepts (bearer_token included). */
  fields: string[];
  required: string[];
  /** True when the schema accepts keys it does not declare. */
  open: boolean;
  /** Validate arguments with the operation's own strict Zod schema. */
  validate: (args: Record<string, unknown>) => ReturnType<z.ZodTypeAny["safeParse"]>;
  /** Run it. Arguments must have passed `validate`. */
  invoke: (args: Record<string, unknown>) => Promise<ToolResult>;
};

export type Domain = { name: string; summary: string; operations: number };

export type OperationIndex = {
  operations: Operation[];
  byId: Map<string, Operation>;
  domains: Domain[];
};

type Handler = (input: Record<string, unknown>) => Promise<ToolResult>;
type Recorded = { name: string; config: Record<string, unknown>; handler: Handler };

const PURPOSE_MAX = 150;

/** First sentence of a description, on one line, capped. */
export function onePurpose(description: string, max = PURPOSE_MAX): string {
  const line = description.split("\n")[0].replace(/\s+/g, " ").trim();
  // Whole sentences until there is enough to tell operations apart.
  let text = "";
  for (const sentence of line.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [line]) {
    text += sentence;
    if (text.trim().length >= 25) break;
  }
  text = text.trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function shapeOf(schema: unknown): Record<string, z.ZodTypeAny> {
  if (schema instanceof z.ZodObject) return schema.shape as Record<string, z.ZodTypeAny>;
  const shape = (schema as { shape?: unknown } | undefined)?.shape;
  if (shape && typeof shape === "object") return shape as Record<string, z.ZodTypeAny>;
  if (schema && typeof schema === "object" && !("_def" in schema)) {
    return schema as Record<string, z.ZodTypeAny>;
  }
  return {};
}

function isZod(schema: unknown): schema is z.ZodTypeAny {
  return (
    !!schema &&
    typeof schema === "object" &&
    "_def" in schema &&
    typeof (schema as { safeParse?: unknown }).safeParse === "function"
  );
}

/** Does a Zod object accept undeclared keys (looseObject / catchall)? */
function isOpen(schema: unknown): boolean {
  const catchall = (schema as { _def?: { catchall?: { _def?: { type?: string } } } })?._def?.catchall;
  return !!catchall && catchall._def?.type !== "never";
}

function requiredOf(inputSchema: Record<string, unknown>): string[] {
  const required = inputSchema.required;
  return Array.isArray(required) ? required.filter((r): r is string => typeof r === "string") : [];
}

/** Domain for a tool that is not a grouped one. */
function ungroupedDomain(name: string, source: "profile" | "pilot"): string {
  if (source === "profile") return "profile";
  if (name.startsWith("fullenrich_")) return "fullenrich";
  if (name === "prospect_list_meetings") return "meetings";
  if (name === "prospect_list_tasks") return "tasks";
  return name.split("_")[0];
}

const UNGROUPED_SUMMARIES: Record<string, string> = {
  profile: "Workspace profile: the company's own description, offer and agent settings.",
  fullenrich:
    "FullEnrich paid lookups by category (emails, phones, identity, LinkedIn, career, education, location, company) and their job status.",
};

function operationsOfGroupedTool(rec: Recorded, published: PublishedOperation[]): Operation[] {
  const strict = rec.config._strictInputSchema as
    | { options?: z.ZodTypeAny[]; _def?: { options?: z.ZodTypeAny[] } }
    | undefined;
  const branches = strict?.options ?? strict?._def?.options ?? [];
  const branchByAction = new Map<string, z.ZodTypeAny>();
  for (const branch of branches) {
    const literal = shapeOf(branch).action as { value?: unknown } | undefined;
    if (typeof literal?.value === "string") branchByAction.set(literal.value, branch);
  }

  return published.map((op) => {
    const branch = branchByAction.get(op.action);
    const fields = Object.keys(shapeOf(branch)).filter((k) => k !== "action");
    return {
      id: `${rec.name}.${op.action}`,
      domain: rec.name,
      action: op.action,
      title: op.action,
      description: op.description,
      purpose: onePurpose(op.description),
      readOnly: op.readOnly,
      inputSchema: op.inputSchema,
      fields,
      required: requiredOf(op.inputSchema),
      open: isOpen(branch),
      validate: (args) =>
        branch
          ? branch.safeParse({ ...args, action: op.action })
          : z.object({}).safeParse(args),
      invoke: (args) => rec.handler({ ...args, action: op.action }),
    };
  });
}

function operationOfFlatTool(rec: Recorded, source: "profile" | "pilot"): Operation {
  const description = typeof rec.config.description === "string" ? rec.config.description : "";
  const annotations = rec.config.annotations as { readOnlyHint?: boolean } | undefined;
  const published = rec.config.inputSchema;
  const strict = isZod(rec.config._strictInputSchema)
    ? rec.config._strictInputSchema
    : isZod(published)
      ? published
      : z.object(shapeOf(published));
  const shape = shapeOf(published);
  const [meta] = buildOperationMeta([
    { action: rec.name, description, inputShape: shape, annotations },
  ]);
  return {
    id: rec.name,
    domain: ungroupedDomain(rec.name, source),
    action: rec.name,
    title: typeof rec.config.title === "string" ? rec.config.title : rec.name,
    description,
    purpose: onePurpose(description),
    readOnly: meta.readOnly,
    inputSchema: meta.inputSchema,
    fields: Object.keys(shape),
    required: requiredOf(meta.inputSchema),
    open: isOpen(strict) || isOpen(published),
    validate: (args) => strict.safeParse(args),
    invoke: (args) => rec.handler(args),
  };
}

function record(register: (server: McpServer) => void): Recorded[] {
  const out: Recorded[] = [];
  register({
    registerTool(name, config, handler) {
      out.push({ name, config, handler: handler as Handler });
    },
  });
  return out;
}

/**
 * Build the index from the registrars.
 * @param registerProfile the workspace-profile registrar
 * @param registerPilotFull the pilot registrar, pinned to the grouped catalog
 */
export function buildOperationIndex(
  registerProfile: (server: McpServer) => void,
  registerPilotFull: (server: McpServer) => void,
): OperationIndex {
  const operations: Operation[] = [];
  const summaries = new Map<string, string>(Object.entries(UNGROUPED_SUMMARIES));

  const add = (recorded: Recorded[], source: "profile" | "pilot") => {
    for (const rec of recorded) {
      const published = (rec.config._meta as Record<string, unknown> | undefined)?.[
        OPERATIONS_META_KEY
      ] as PublishedOperation[] | undefined;
      if (Array.isArray(published) && published.length > 0) {
        operations.push(...operationsOfGroupedTool(rec, published));
        const description = typeof rec.config.description === "string" ? rec.config.description : "";
        summaries.set(rec.name, description.split("\n\nActions (")[0].replace(/\s+/g, " ").trim());
      } else {
        operations.push(operationOfFlatTool(rec, source));
      }
    }
  };
  add(record(registerProfile), "profile");
  add(record(registerPilotFull), "pilot");

  const extraReads = new Set(EXTRA_READ_OPERATIONS);
  for (const op of operations) {
    if (!op.readOnly && extraReads.has(op.id)) op.readOnly = true;
  }

  const byId = new Map<string, Operation>();
  for (const op of operations) {
    if (byId.has(op.id)) throw new Error(`Duplicate operation id "${op.id}" in the light catalog index.`);
    byId.set(op.id, op);
  }

  const domains: Domain[] = [];
  for (const op of operations) {
    const existing = domains.find((d) => d.name === op.domain);
    if (existing) existing.operations += 1;
    else domains.push({ name: op.domain, summary: summaries.get(op.domain) ?? "", operations: 1 });
  }

  return { operations, byId, domains };
}

/**
 * Resolve what a model typed to an operation. Forgiving on purpose: a weak
 * model writes `deals/list_deals`, `Deals.List_Deals` or just `list_deals`.
 * A bare action is accepted only when exactly one operation has it.
 */
export function resolveOperation(index: OperationIndex, raw: unknown): Operation | undefined {
  if (typeof raw !== "string") return undefined;
  const id = raw.trim().toLowerCase().replace(/\s+/g, "_").replace(/[/:>]+/g, ".");
  if (id === "") return undefined;
  const exact = index.byId.get(id);
  if (exact) return exact;

  const bare = id.includes(".") ? id.slice(id.indexOf(".") + 1) : id;
  const sameAction = index.operations.filter((op) => op.action === bare);
  if (!id.includes(".") && sameAction.length === 1) return sameAction[0];
  if (id.includes(".")) {
    const domain = id.slice(0, id.indexOf("."));
    // "deals.deals_list" style slips: right domain, unique action elsewhere.
    const inDomain = sameAction.filter((op) => op.domain === domain);
    if (inDomain.length === 1) return inDomain[0];
    // Ungrouped tool addressed with its domain: "fullenrich.fullenrich_get_job".
    const flat = index.byId.get(bare);
    if (flat && flat.domain === domain) return flat;
  }
  return undefined;
}
