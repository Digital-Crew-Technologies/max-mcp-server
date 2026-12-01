/**
 * Initial production-capability benchmark: real MCP tools/list in both modes.
 * Optional tools are disabled even when enabled in the parent shell.
 * pnpm catalog:measure --output /tmp/max-mcp-baseline
 * Uses production registrars over SDK in-memory transport, without invoking
 * handlers. Bytes measure JSON results, excluding HTTP framing. Tokens are
 * estimates; this does not measure model billing or network latency.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import type { McpServer as OurMcpServer } from "../features/pilot-tools/shared";
import { registerWorkspaceProfileTools } from "../features/workspace-profile/mcp/register";
import { registerPilotMcpTools } from "../features/pilot-tools/mcp/register";
import { MCP_TOOL_BUDGET, droppedByClientCap } from "../features/pilot-tools/mcp/client-cap";

const OPTIONAL_FLAGS = {
  ENABLE_ADMIN_TOOLS: "false",
  ENABLE_WEBHOOK_SIMULATORS: "false",
  ENABLE_PURCHASE_TOOLS: "false",
} as const;

function actions(tool: Tool): string[] {
  const action = tool.inputSchema.properties?.action as { enum?: string[] } | undefined;
  return action?.enum ?? [];
}

async function capture(mode: "true" | "false") {
  const flags = { ...OPTIONAL_FLAGS, GROUPED_TOOLS: mode };
  const saved = Object.fromEntries(Object.keys(flags).map((key) => [key, process.env[key]]));
  Object.assign(process.env, flags);
  const server = new McpServer(
    { name: "catalog-baseline", version: "0" },
    { capabilities: { tools: {} } },
  );
  const client = new Client({ name: "catalog-baseline", version: "0" });
  const adapter: OurMcpServer = {
    registerTool(name, config, handler) {
      (server as unknown as OurMcpServer).registerTool(name, config, handler);
    },
  };
  try {
    registerWorkspaceProfileTools(adapter);
    registerPilotMcpTools(adapter);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const responses = [];
    const tools: Tool[] = [];
    let cursor: string | undefined;
    do {
      const response = await client.listTools(cursor ? { cursor } : undefined);
      responses.push(response);
      tools.push(...response.tools);
      cursor = response.nextCursor;
    } while (cursor);
    return {
      flags,
      toolCount: tools.length,
      operationCount: tools.reduce((n, tool) => n + (actions(tool).length || 1), 0),
      resultBytes: responses.reduce((n, result) => n + Buffer.byteLength(JSON.stringify(result)), 0),
      names: tools.map((tool) => tool.name),
      responses,
    };
  } finally {
    await client.close();
    await server.close();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const grouped = await capture("true");
const flat = await capture("false");
if (grouped.operationCount !== flat.operationCount) {
  throw new Error(`Capability mismatch: grouped=${grouped.operationCount}, flat=${flat.operationCount}`);
}

console.log("Initial baseline: all optional flags=false; actual SDK tools/list (in-memory).");
console.table([grouped, flat].map((result) => ({
  GROUPED_TOOLS: result.flags.GROUPED_TOOLS,
  tools: result.toolCount,
  operations: result.operationCount,
  resultBytes: result.resultBytes,
  "~tokens (bytes/3.7)": Math.round(result.resultBytes / 3.7),
})));
console.log(`Grouped names: ${grouped.names.join(", ")}`);
console.log(`Flat names: ${flat.names.join(", ")}`);
console.log(`\nCAP CHECK (max-agent leaves ${MCP_TOOL_BUDGET} slots for MCP tools)`);
for (const result of [grouped, flat]) {
  console.log(`  GROUPED_TOOLS=${result.flags.GROUPED_TOOLS}: ${droppedByClientCap(result.names).length} dropped by the modeled client cap`);
}

const outputIndex = process.argv.indexOf("--output");
if (outputIndex !== -1) {
  const directory = process.argv[outputIndex + 1];
  if (!directory || directory.startsWith("--")) throw new Error("--output requires a directory");
  const output = resolve(directory);
  mkdirSync(output, { recursive: true });
  for (const [name, result] of [["grouped", grouped], ["flat", flat]] as const) {
    writeFileSync(resolve(output, `${name}.json`), JSON.stringify(result, null, 2) + "\n");
  }
  const lines = [
    "# Max MCP initial benchmark inventory", "",
    "All optional flags are explicitly false: ENABLE_ADMIN_TOOLS, ENABLE_WEBHOOK_SIMULATORS, ENABLE_PURCHASE_TOOLS.", "",
    "Measured through actual SDK tools/list requests using the production registrars over in-memory transport. No deployed configuration was changed. No tool handlers were invoked. Counts include the entire server catalogue before client filtering or caps.", "",
    "| GROUPED_TOOLS | Tools | Operations | tools/list result bytes |",
    "| --- | ---: | ---: | ---: |",
    ...[grouped, flat].map((r) => `| ${r.flags.GROUPED_TOOLS} | ${r.toolCount} | ${r.operationCount} | ${r.resultBytes} |`),
    "", "Operations include action enums on tools that stay grouped in flat mode. No model cost or latency was measured.", "",
  ];
  for (const [name, result] of [["Grouped", grouped], ["Flat", flat]] as const) {
    lines.push(`## ${name}: ${result.toolCount} tools`, "");
    for (const tool of result.responses.flatMap((r) => r.tools)) {
      const toolActions = actions(tool);
      lines.push(`- \`${tool.name}\`${toolActions.length ? ` (${toolActions.length} actions): ${toolActions.map((action) => `\`${action}\``).join(", ")}` : ""}`);
    }
    lines.push("");
  }
  writeFileSync(resolve(output, "inventory.md"), lines.join("\n"));
  console.log(`\nSaved tools/list responses and every tool/action name to ${output}`);
}
