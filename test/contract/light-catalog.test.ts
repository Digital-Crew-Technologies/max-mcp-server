import { afterEach, describe, it, expect, vi } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { McpServer as OurMcpServer } from "@/features/pilot-tools/shared";
import { registerMcpCatalog, type CatalogProfile } from "@/features/pilot-tools/mcp/catalog";
import { registerPilotMcpTools } from "@/features/pilot-tools/mcp/register";
import { registerWorkspaceProfileTools } from "@/features/workspace-profile/mcp/register";
import {
  LIGHT_MAX_TOKENS,
  LIGHT_MAX_TOOLS,
  LIGHT_TOOL,
  estimateTokens,
} from "@/features/pilot-tools/mcp/light/config";
import { resetLightIndexCache } from "@/features/pilot-tools/mcp/light/tools";

// ── WHAT THIS FILE GUARANTEES ───────────────────────────────────────────────
// The light profile (ADR-008) is the catalog a small, cheap model gets:
//   1. it is small — at most 10 tools and 4,000 tokens of definitions, measured
//      on what a real MCP client receives;
//   2. it loses nothing — every operation of the full catalog can be found,
//      described and run through it;
//   3. it does not weaken a safeguard — flag-gated operations stay behind
//      their flags, and the read-only dispatcher never runs a write;
//   4. `full` is untouched.
// Everything is read through the SDK's own client, like published-schema.test.

type WireTool = {
  name: string;
  description?: string;
  inputSchema: { properties?: Record<string, { enum?: string[] }>; required?: string[] };
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
  _meta?: Record<string, unknown>;
};

const FLAGS = ["ENABLE_PURCHASE_TOOLS", "ENABLE_ADMIN_TOOLS", "ENABLE_WEBHOOK_SIMULATORS"] as const;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetLightIndexCache();
});

function setFlags(on: boolean): void {
  vi.stubEnv("GROUPED_TOOLS", "");
  for (const flag of FLAGS) vi.stubEnv(flag, on ? "true" : "");
  resetLightIndexCache();
}

async function connect(register: (server: OurMcpServer) => void) {
  const server = new McpServer({ name: "light-probe", version: "0" }, { capabilities: { tools: {} } });
  register(server as unknown as OurMcpServer);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "light-probe", version: "0" }, { capabilities: {} });
  await client.connect(clientTransport);
  const tools = (await client.listTools()).tools as unknown as WireTool[];
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = (await client.callTool({ name, arguments: args })) as {
      content: Array<{ text: string }>;
      isError?: boolean;
    };
    return { text: result.content[0].text, isError: result.isError === true };
  };
  const close = async () => {
    await client.close();
    await server.close();
  };
  return { tools, call, close };
}

const catalog = (profile: CatalogProfile) => connect((s) => registerMcpCatalog(s, { catalog: profile }));

/** Ids of every operation the full catalog publishes, read off the wire. */
function operationIds(tools: WireTool[]): string[] {
  return tools.flatMap((t) => {
    const actions = t.inputSchema.properties?.action?.enum;
    return actions ? actions.map((a) => `${t.name}.${a}`) : [t.name];
  });
}

/** What a model is sent for a tool: its name, description and input schema. */
const definitionTokens = (tools: WireTool[]) =>
  estimateTokens(
    JSON.stringify(tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })))
      .length,
  );

// max-agent classifies a tool as a read only if its name carries a read verb
// token and no write verb token; anything else is staged for human approval.
const READ_VERBS = ["get", "list", "search", "find", "lookup"];
const WRITE_VERBS = ["run", "create", "set", "update", "delete", "send", "add", "remove", "invoke"];
const readsAsRead = (name: string) => {
  const tokens = name.toLowerCase().split("_");
  return tokens.some((t) => READ_VERBS.includes(t)) && !tokens.some((t) => WRITE_VERBS.includes(t));
};

describe("light catalog: size budget (contract)", () => {
  it.each([
    ["default flags", false],
    ["every flag on", true],
  ])("fits in 10 tools and 4,000 tokens of definitions (%s)", async (_label, flags) => {
    setFlags(flags);
    const { tools, close } = await catalog("light");
    await close();
    expect(tools.length).toBeLessThanOrEqual(LIGHT_MAX_TOOLS);
    expect(LIGHT_MAX_TOOLS).toBe(10);
    expect(LIGHT_MAX_TOKENS).toBe(4000);
    expect(
      definitionTokens(tools),
      `The light catalog is the one a small model loads on every step. Shorten a ` +
        `description or drop a direct tool (features/pilot-tools/mcp/light/config.ts).`,
    ).toBeLessThanOrEqual(LIGHT_MAX_TOKENS);
  });

  it("is a small fraction of the full catalog", async () => {
    setFlags(false);
    const light = await catalog("light");
    const full = await catalog("full");
    await light.close();
    await full.close();
    expect(definitionTokens(light.tools)).toBeLessThan(definitionTokens(full.tools) / 20);
  });

  it("publishes the core tools with exact, non-empty schemas", async () => {
    setFlags(false);
    const { tools, close } = await catalog("light");
    await close();
    const byName = new Map(tools.map((t) => [t.name, t]));
    for (const name of Object.values(LIGHT_TOOL)) expect(byName.has(name), name).toBe(true);
    expect(byName.get(LIGHT_TOOL.read)?.inputSchema.required).toEqual(["operation"]);
    expect(byName.get(LIGHT_TOOL.run)?.inputSchema.required).toEqual(["operation"]);
    expect(byName.get(LIGHT_TOOL.schemas)?.inputSchema.required).toEqual(["operations"]);
    expect(Object.keys(byName.get(LIGHT_TOOL.search)?.inputSchema.properties ?? {})).toEqual([
      "query",
      "domain",
      "limit",
    ]);
    expect(byName.has("get_workspace_profile")).toBe(true);
  });

  it("names tools so a client that classifies by name reads them correctly", async () => {
    setFlags(true);
    const { tools, close } = await catalog("light");
    await close();
    for (const t of tools) {
      if (t.name === LIGHT_TOOL.run) continue;
      expect(readsAsRead(t.name), `${t.name} must read as a read`).toBe(true);
      expect(t.annotations?.readOnlyHint, t.name).toBe(true);
    }
    // The one write-capable entry point must be staged for approval.
    expect(readsAsRead(LIGHT_TOOL.run)).toBe(false);
    const run = tools.find((t) => t.name === LIGHT_TOOL.run);
    expect(run?.annotations?.readOnlyHint).toBe(false);
    expect(run?.annotations?.destructiveHint).toBe(true);
  });
});

describe("light catalog: every full-catalog operation is reachable (contract)", () => {
  it.each([
    ["default flags", false],
    ["every flag on", true],
  ])("finds, describes and runs each one (%s)", async (_label, flags) => {
    setFlags(flags);
    vi.stubEnv("DIGITALCREW_API_BASE_URL", "https://max-agent.example.com");
    const requests: string[] = [];
    vi.stubGlobal("fetch", async (url: unknown, init?: { method?: string }) => {
      requests.push(`${init?.method ?? "GET"} ${String(url)}`);
      // A 400 ends every handler at its first request: nothing is retried and
      // the operations that poll until a job is done do not wait.
      return new Response('{"error":"contract test"}', {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    });

    const full = await catalog("full");
    const ids = operationIds(full.tools);
    await full.close();
    expect(ids.length).toBeGreaterThanOrEqual(513);

    const light = await catalog("light");

    // 1. Described: an exact schema and an example for every id, in batches.
    const described = new Map<string, { read: boolean; example: { arguments: Record<string, unknown> } }>();
    for (let i = 0; i < ids.length; i += 10) {
      const { text, isError } = await light.call(LIGHT_TOOL.schemas, { operations: ids.slice(i, i + 10) });
      expect(isError).toBe(false);
      for (const op of JSON.parse(text).operations) {
        expect(op.error, `${op.id} is not reachable through the light catalog`).toBeUndefined();
        expect(op.schema.type, op.id).toBe("object");
        described.set(op.id, op);
      }
    }
    expect([...described.keys()]).toEqual(ids);

    // 2. Found: the id is listed under its domain.
    const { text: domainsText } = await light.call(LIGHT_TOOL.search, {});
    const listed = new Set<string>();
    for (const d of JSON.parse(domainsText).domains as Array<{ name: string }>) {
      const { text } = await light.call(LIGHT_TOOL.search, { domain: d.name });
      for (const op of JSON.parse(text).operations as Array<{ id: string }>) listed.add(op.id);
    }
    expect(ids.filter((id) => !listed.has(id))).toEqual([]);
    expect(listed.size).toBe(ids.length);

    // 3. Run: the dispatcher accepts the example and reaches the operation's
    //    own handler. A light-layer refusal would carry one of these codes.
    const lightErrors = /"error":"(unknown_operation|invalid_arguments|missing_operation|not_a_read)"/;
    for (const id of ids) {
      const op = described.get(id)!;
      const args = { ...op.example.arguments, bearer_token: "test-token" };
      const ran = await light.call(LIGHT_TOOL.run, { operation: id, arguments: args });
      expect(ran.text, id).not.toMatch(lightErrors);
      // The read-only dispatcher runs exactly the reads.
      const before = requests.length;
      const read = await light.call(LIGHT_TOOL.read, { operation: id, arguments: args });
      if (op.read) expect(read.text, id).not.toMatch(lightErrors);
      else {
        expect(read.text, id).toContain('"error":"not_a_read"');
        expect(requests.length, `${id} was called by the read-only dispatcher`).toBe(before);
      }
    }
    await light.close();
  }, 60_000);
});

describe("light catalog: safeguards (contract)", () => {
  it("keeps admin, simulator and purchase operations behind their flags", async () => {
    setFlags(true);
    const gatedOn = await catalog("full");
    const withFlags = new Set(operationIds(gatedOn.tools));
    await gatedOn.close();

    setFlags(false);
    const plain = await catalog("full");
    const withoutFlags = new Set(operationIds(plain.tools));
    await plain.close();

    const gated = [...withFlags].filter((id) => !withoutFlags.has(id));
    expect(gated.some((id) => id.startsWith("admin."))).toBe(true);
    expect(gated.some((id) => id.startsWith("simulators."))).toBe(true);
    expect(gated.some((id) => id.startsWith("deliverability."))).toBe(true);

    const light = await catalog("light");
    const { text } = await light.call(LIGHT_TOOL.schemas, { operations: gated.slice(0, 10) });
    for (const op of JSON.parse(text).operations) expect(op.error, op.id).toBe("unknown_operation");
    for (const id of gated) {
      const ran = await light.call(LIGHT_TOOL.run, { operation: id, arguments: {} });
      expect(ran.isError, id).toBe(true);
      expect(ran.text, id).toContain('"error":"unknown_operation"');
    }
    const { text: domains } = await light.call(LIGHT_TOOL.search, {});
    const names = (JSON.parse(domains).domains as Array<{ name: string }>).map((d) => d.name);
    expect(names).not.toContain("admin");
    expect(names).not.toContain("simulators");
    await light.close();
  });

  it("a read by the light profile's classification is declared read-only or on the reviewed list", async () => {
    setFlags(true);
    const { OPERATIONS_META_KEY } = await import("@/features/pilot-tools/mcp/operation-meta");
    const { EXTRA_READ_OPERATIONS } = await import("@/features/pilot-tools/mcp/light/config");
    const full = await catalog("full");
    const declared = new Set<string>();
    for (const t of full.tools) {
      const ops = t._meta?.[OPERATIONS_META_KEY] as Array<{ action: string; readOnly: boolean }> | undefined;
      if (ops) for (const op of ops) if (op.readOnly) declared.add(`${t.name}.${op.action}`);
      if (!ops && t.annotations?.readOnlyHint === true) declared.add(t.name);
    }
    const ids = operationIds(full.tools);
    await full.close();

    const light = await catalog("light");
    const reads: string[] = [];
    for (let i = 0; i < ids.length; i += 10) {
      const { text } = await light.call(LIGHT_TOOL.schemas, { operations: ids.slice(i, i + 10) });
      for (const op of JSON.parse(text).operations) if (op.read) reads.push(op.id);
    }
    await light.close();
    expect(reads.filter((id) => !declared.has(id)).sort()).toEqual([...EXTRA_READ_OPERATIONS].sort());
  });
});

describe("the full catalog is unchanged (contract)", () => {
  it("is the default, and is exactly what the two registrars publish", async () => {
    setFlags(false);
    const legacy = await connect((s) => {
      registerWorkspaceProfileTools(s);
      registerPilotMcpTools(s);
    });
    const viaDefault = await connect((s) => registerMcpCatalog(s));
    const viaFull = await catalog("full");
    await Promise.all([legacy.close(), viaDefault.close(), viaFull.close()]);

    expect(JSON.stringify(viaDefault.tools)).toBe(JSON.stringify(legacy.tools));
    expect(JSON.stringify(viaFull.tools)).toBe(JSON.stringify(legacy.tools));
    // No light tool leaks into it.
    for (const name of Object.values(LIGHT_TOOL)) {
      expect(legacy.tools.map((t) => t.name)).not.toContain(name);
    }
  });

  it("registerPilotMcpTools takes the profile as an option, without HTTP", async () => {
    setFlags(false);
    const light = await connect((s) => registerPilotMcpTools(s, { catalog: "light" }));
    const viaCatalog = await catalog("light");
    await Promise.all([light.close(), viaCatalog.close()]);
    expect(JSON.stringify(light.tools)).toBe(JSON.stringify(viaCatalog.tools));
    expect(light.tools.map((t) => t.name).slice(0, 4)).toEqual(Object.values(LIGHT_TOOL));
  });

  it("light does not depend on GROUPED_TOOLS", async () => {
    setFlags(false);
    const grouped = await catalog("light");
    const groupedIds = JSON.parse((await grouped.call(LIGHT_TOOL.search, { domain: "deals" })).text);
    await grouped.close();
    vi.stubEnv("GROUPED_TOOLS", "false");
    resetLightIndexCache();
    const flat = await catalog("light");
    const flatIds = JSON.parse((await flat.call(LIGHT_TOOL.search, { domain: "deals" })).text);
    await flat.close();
    expect(flatIds).toEqual(groupedIds);
    expect(JSON.stringify(flat.tools)).toBe(JSON.stringify(grouped.tools));
  });
});
