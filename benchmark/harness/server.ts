// Boots the REAL tool registration in process and connects an MCP client to
// it over an in-memory transport. What a model sees through this client
// (names, descriptions, published input schemas) and what a call does
// (validation, request building, error text) is the server's own code, so a
// change to a schema or a description changes the benchmark score.
//
// Upstream HTTP is the only thing replaced: `fetch` is routed to the task's
// simulated backend, selected by the bearer token of the call.

import { SIM_ORIGIN } from "./env";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { registerWorkspaceProfileTools } from "../../features/workspace-profile/mcp/register";
import { registerPilotMcpTools } from "../../features/pilot-tools/mcp/register";
import { OPERATIONS_META_KEY, type PublishedOperation } from "../../features/pilot-tools/mcp/operation-meta";
import { runWithMcpRequest } from "../../shared/auth/request-context";
import type { McpServer as Registrar } from "../../features/pilot-tools/shared";
import type { Backend } from "../sim/backend";

export type CatalogId = "full" | "light";

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Exact per-action schemas a grouped tool publishes in `_meta`. */
  operations: PublishedOperation[];
}

export interface ToolResult {
  text: string;
  isError: boolean;
}

export interface Connection {
  catalog: CatalogId;
  tools: ToolDef[];
  call(token: string, name: string, args: Record<string, unknown>): Promise<ToolResult>;
}

// ── simulated upstream ─────────────────────────────────────────────────────

const backends = new Map<string, Backend>();
const SIM_HOST = new URL(SIM_ORIGIN).host;

/** The network fetch, kept for the model endpoint only. */
export const networkFetch: typeof fetch = globalThis.fetch.bind(globalThis);

const simFetch: typeof fetch = async (input, init) => {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(href);
  if (url.host !== SIM_HOST) {
    throw new Error(`benchmark: a tool handler tried to reach ${url.host}; only the simulated backend is reachable`);
  }
  const headers = new Headers(init?.headers);
  const token = headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const backend = backends.get(token);
  if (!backend) {
    return new Response(JSON.stringify({ error: "unauthorized", message: "Unknown benchmark token" }), { status: 401 });
  }
  const result = backend.handle((init?.method ?? "GET").toUpperCase(), url, typeof init?.body === "string" ? init.body : undefined);
  return new Response(JSON.stringify(result.json), { status: result.status, headers: { "content-type": "application/json" } });
};

let installed = false;
function installSimFetch(): void {
  if (installed) return;
  globalThis.fetch = simFetch;
  // The server logs every retry and validation failure; keep runs readable.
  console.warn = () => undefined;
  installed = true;
}

/** Bind a task's backend to a bearer token for the duration of the task. */
export function bindBackend(token: string, backend: Backend): () => void {
  installSimFetch();
  backends.set(token, backend);
  return () => {
    backends.delete(token);
  };
}

// ── real registration over an in-memory MCP transport ──────────────────────

type RegisterWithOptions = (server: Registrar, options?: { catalog?: CatalogId }) => void;

const connections = new Map<CatalogId, Promise<Connection>>();

async function connect(catalog: CatalogId): Promise<Connection> {
  installSimFetch();
  const server = new McpServer({ name: "max-benchmark", version: "1" }, { capabilities: { tools: {} } });
  const registrar = server as unknown as Registrar;
  if (catalog === "full") {
    // Same two calls, in the same order, as app/mcp/route.ts.
    registerWorkspaceProfileTools(registrar);
    registerPilotMcpTools(registrar);
  } else {
    // The light catalog is an option on the registration entry point and
    // registers everything itself, the workspace profile included. On a tree
    // where the option does not exist yet it is ignored, and profiles.ts
    // reports the profile as pending from the catalog it gets back.
    (registerPilotMcpTools as unknown as RegisterWithOptions)(registrar, { catalog });
  }

  const client = new Client({ name: "max-benchmark", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  const tools: ToolDef[] = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools(cursor ? { cursor } : undefined);
    for (const t of page.tools) {
      const meta = (t._meta ?? {}) as Record<string, unknown>;
      tools.push({
        name: t.name,
        description: t.description ?? "",
        inputSchema: t.inputSchema as Record<string, unknown>,
        operations: (meta[OPERATIONS_META_KEY] as PublishedOperation[] | undefined) ?? [],
      });
    }
    cursor = page.nextCursor;
  } while (cursor);

  return {
    catalog,
    tools,
    async call(token, name, args) {
      // The bearer travels exactly as in production: on the MCP request, read
      // by the handlers through the request context.
      const request = new Request(`${SIM_ORIGIN}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      try {
        const result = await runWithMcpRequest(request, () => client.callTool({ name, arguments: args }));
        const blocks = (result.content ?? []) as Array<{ type: string; text?: string }>;
        return { text: blocks.map((b) => b.text ?? "").join("\n"), isError: result.isError === true };
      } catch (error) {
        return { text: error instanceof Error ? error.message : String(error), isError: true };
      }
    },
  };
}

export function connectCatalog(catalog: CatalogId): Promise<Connection> {
  let existing = connections.get(catalog);
  if (!existing) {
    existing = connect(catalog);
    connections.set(catalog, existing);
  }
  return existing;
}
