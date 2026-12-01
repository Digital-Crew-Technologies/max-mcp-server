// V2M: hierarchical discovery exactly as max-agent implements it.
//
// V2 measured a benchmark-only discovery interface. V2M measures the one Max
// ships behind MAX_TOOL_TIERING, by importing max-agent's own discovery module
// (src/features/agent/services/mcp-tool-tiering.ts and mcp-tool-schema.ts) and
// rendering the same domain index, operation lists, exact schemas and tool
// descriptions the chat runtime sends. Exact schemas come from the grouped
// tools' `_meta` (ADR-007), read the way max-agent reads them.
//
// Not measured here: max-agent's chat handler around these tools (persona,
// write-approval cards, step prepayment). The harness executes writes against
// the simulator, exactly as it does for V0/V1/V2, so every architecture is
// judged on the same task outcomes.

import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { z } from 'zod';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';

type WireTool = { name: string; description?: string; inputSchema: Record<string, unknown>; _meta?: Record<string, unknown> };
type OpenAiTool = { type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } };
type ToolResult = { content: Array<{ type: 'text'; text: string }>; isError?: boolean };

/** max-agent checkout to import from. */
export function maxAgentDir(): string {
  return process.env.MAX_AGENT_DIR || join(process.cwd(), '..', 'max-agent');
}

export async function loadMaxTiering(dir = maxAgentDir()) {
  const tiering: any = await import(pathToFileURL(join(dir, 'src/features/agent/services/mcp-tool-tiering.ts')).href);
  const schema: any = await import(pathToFileURL(join(dir, 'src/features/agent/services/mcp-tool-schema.ts')).href);
  return { tiering, schema };
}

export async function registerMaxTieredTools(
  server: Registrar,
  wire: readonly WireTool[],
  invoke: (domain: string, args: Record<string, unknown>) => Promise<ToolResult>,
) {
  const { tiering, schema } = await loadMaxTiering();
  // The same conversion max-agent's MCP client applies (mcp-client.service.ts).
  const tools: OpenAiTool[] = wire.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description ?? '', parameters: schema.stripBearerToken(t.inputSchema) },
  }));
  const published = new Map(
    wire.map((t) => [t.name, schema.readPublishedOperations(t._meta)] as const).filter(([, ops]) => ops.length > 0),
  );
  const catalog = tiering.buildDomainCatalog(tools);
  const index = tiering.buildOperationIndex(tools, published);
  const exact = index.some((o: any) => o.action !== undefined && o.schema !== null);
  if (!exact) throw Error('V2M needs per-operation schemas in _meta (ADR-007)');
  const deferredIndex: string = tiering.renderDeferredIndex(catalog, new Set());
  const names = new Set(tools.map((t) => t.function.name));
  const text = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });

  server.registerTool('request_tools', {
    description: tiering.requestToolsDescription(true, deferredIndex),
    inputSchema: { domains: z.array(z.string()).min(1).max(4).describe('Domain names to look up, e.g. ["crm"].') },
    annotations: { readOnlyHint: true },
  }, async ({ domains }: { domains: string[] }) => {
    if (!domains.some((d) => names.has(d))) return { isError: true, ...text({ error: true, message: `No such domain(s): ${domains.join(', ')}. Available:\n${deferredIndex}` }) };
    const listed = tiering.renderOperationList(index, domains);
    return text({
      operations: listed.operations,
      ...(listed.unknown.length > 0 ? { unknown_domains: listed.unknown } : {}),
      _note: 'Next: get_operation_schema({ operations: [...ids you will run] }), then invoke({ domain, action, args }) — the id is domain.action.',
    });
  });

  server.registerTool('get_operation_schema', {
    description: tiering.GET_OPERATION_SCHEMA_DESCRIPTION,
    inputSchema: { operations: z.array(z.string()).min(1).max(20).describe('Operation ids, e.g. ["crm.crm_list_deals"].') },
    annotations: { readOnlyHint: true },
  }, async ({ operations }: { operations: string[] }) => {
    const out = tiering.renderOperationSchemas(index, operations);
    return text({
      schemas: out.schemas,
      ...(out.unknown.length > 0 ? { unknown_operations: out.unknown, _note: 'Unknown ids: use only ids `request_tools` returned.' } : {}),
      ...(out.unavailable.length > 0 ? { schema_unavailable: out.unavailable } : {}),
    });
  });

  server.registerTool('invoke', {
    description: tiering.invokeDescription(true),
    inputSchema: {
      domain: z.string().describe('Domain name, e.g. "crm".'),
      action: z.string().optional().describe('Action within the domain. Omit for a domain with no actions.'),
      args: z.record(z.string(), z.unknown()).optional().describe("The action's arguments, exactly as its schema lists them."),
    },
  }, async ({ domain, action, args }: { domain: string; action?: string; args?: Record<string, unknown> }) => {
    if (!names.has(domain)) return { isError: true, ...text({ error: true, message: `Unknown or unavailable domain "${domain}".` }) };
    return invoke(domain, { ...(args ?? {}), ...(action ? { action } : {}) });
  });

  return {
    instructions: tiering.discoveryInstructions({ exactSchemas: true }) as string,
    operationCount: index.length as number,
    operationId: (tool: string, action?: string) => (action ? `${tool}.${action}` : tool),
  };
}
