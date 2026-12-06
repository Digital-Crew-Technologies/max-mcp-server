import { describe, it, expect } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { z } from "zod";
import type { McpServer as OurMcpServer } from "@/features/pilot-tools/shared";
import { registerWorkspaceProfileTools } from "@/features/workspace-profile/mcp/register";
import { registerPilotMcpTools } from "@/features/pilot-tools/mcp/register";
import {
  OPERATIONS_META_KEY,
  type PublishedOperation,
} from "@/features/pilot-tools/mcp/operation-meta";

// Grouped tools publish a flattened inputSchema (every field optional). Their
// `_meta` must carry each action's EXACT schema so a client doing hierarchical
// discovery can tell the model what an action requires. These tests read what
// the SDK actually puts on the wire, and compare it with the strict union the
// server enforces, so the published schemas cannot drift from validation.

type WireTool = {
  name: string;
  inputSchema: { properties?: Record<string, { enum?: string[] }> };
  _meta?: Record<string, unknown>;
};

type Captured = { name: string; strict?: z.ZodDiscriminatedUnion };

async function catalog(): Promise<{ wire: WireTool[]; captured: Captured[] }> {
  for (const k of ["GROUPED_TOOLS", "ENABLE_ADMIN_TOOLS", "ENABLE_WEBHOOK_SIMULATORS", "ENABLE_PURCHASE_TOOLS"]) {
    delete process.env[k];
  }
  const server = new McpServer({ name: "meta-probe", version: "0" }, { capabilities: { tools: {} } });
  const captured: Captured[] = [];
  const adapter: OurMcpServer = {
    registerTool(name, config, handler) {
      captured.push({
        name,
        strict: (config as { _strictInputSchema?: z.ZodDiscriminatedUnion })._strictInputSchema,
      });
      (server as unknown as OurMcpServer).registerTool(name, config, handler);
    },
  };
  registerWorkspaceProfileTools(adapter);
  registerPilotMcpTools(adapter);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "meta-probe", version: "0" }, { capabilities: {} });
  await client.connect(clientTransport);
  const { tools } = await client.listTools();
  await client.close();
  await server.close();
  return { wire: tools as unknown as WireTool[], captured };
}

const opsOf = (t: WireTool) =>
  t._meta?.[OPERATIONS_META_KEY] as PublishedOperation[] | undefined;

describe("per-operation schemas in grouped tools' _meta", () => {
  it("every grouped tool publishes exactly its action enum, in order", async () => {
    const { wire } = await catalog();
    const grouped = wire.filter((t) => t.inputSchema.properties?.action?.enum);
    expect(grouped.length).toBeGreaterThan(30);
    for (const t of grouped) {
      expect(opsOf(t)?.map((o) => o.action), t.name).toEqual(
        t.inputSchema.properties?.action?.enum,
      );
    }
  });

  it("covers all 508 default operations", async () => {
    const { wire } = await catalog();
    const total = wire.reduce((n, t) => n + (opsOf(t)?.length ?? 1), 0);
    expect(total).toBe(508);
  });

  it("each published schema requires exactly what the server's strict union requires", async () => {
    const { wire, captured } = await catalog();
    let checked = 0;
    for (const t of wire) {
      const strict = captured.find((c) => c.name === t.name)?.strict;
      const ops = opsOf(t);
      if (!strict || !ops) continue;
      for (const op of ops) {
        const branch = strict.options.find(
          (b) => (b as z.ZodObject).shape.action.value === op.action,
        ) as z.ZodObject;
        const enforced = Object.entries(branch.shape)
          .filter(([k, v]) => k !== "action" && k !== "bearer_token" && !(v as z.ZodType).safeParse(undefined).success)
          .map(([k]) => k)
          .sort();
        const published = [...((op.inputSchema.required as string[] | undefined) ?? [])].sort();
        expect(published, `${t.name}.${op.action}`).toEqual(enforced);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(400);
  });

  it("never asks the model for the transport credential", async () => {
    const { wire } = await catalog();
    for (const t of wire) {
      for (const op of opsOf(t) ?? []) {
        expect(op.inputSchema.properties, `${t.name}.${op.action}`).not.toHaveProperty("bearer_token");
      }
    }
  });

  it("keeps _meta out of the tool definition a client sends its model", async () => {
    const { wire } = await catalog();
    const crm = wire.find((t) => t.name === "crm");
    expect(crm?.inputSchema).not.toHaveProperty(OPERATIONS_META_KEY);
    expect(JSON.stringify(crm?.inputSchema)).not.toContain(OPERATIONS_META_KEY);
  });
});
