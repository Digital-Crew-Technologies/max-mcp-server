// Test helpers for the light catalog: a small fake catalog built with the real
// grouped registrar, and the real index for the current flags.

import { z } from "zod";
import { registerGroupedTool, toolHints, type McpServer } from "../../shared";
import { registerWorkspaceProfileTools } from "../../../workspace-profile/mcp/register";
import { registerPilotMcpTools } from "../register";
import { buildOperationIndex, type OperationIndex, type ToolResult } from "./operations";
import { buildSearchIndex, type SearchIndex } from "./search";
import { lightIndex } from "./tools";

export type Call = { action: string; input: Record<string, unknown> };

const text = (body: unknown): ToolResult => ({
  content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body, null, 2) }],
});

/**
 * A two-domain catalog whose handlers answer from `respond` and record what
 * they were called with.
 */
export function fakeCatalog(respond: (call: Call) => unknown = () => ({ ok: true })): {
  index: OperationIndex;
  search: SearchIndex;
  calls: Call[];
  register: (server: McpServer) => void;
} {
  const calls: Call[] = [];
  const handler = (action: string) => async (input: Record<string, unknown>) => {
    const call = { action, input };
    calls.push(call);
    return text(respond(call));
  };

  const register = (server: McpServer) => {
    registerGroupedTool(server, "deals", "Sales pipeline: deals and their stages.", [
      {
        action: "list_deals",
        title: "List deals",
        description: "List deals in the pipeline. Paginated with limit and offset.",
        inputShape: {
          bearer_token: z.string().optional(),
          status: z.enum(["open", "won", "lost"]).optional(),
          limit: z.number().int().min(1).max(100).optional(),
          offset: z.number().int().min(0).optional(),
        },
        ...toolHints.readOnly,
        handler: handler("list_deals"),
      },
      {
        action: "list_deal_events",
        title: "List deal events",
        description: "List the stage events of one deal. Cursor paginated.",
        inputShape: {
          deal_id: z.uuid(),
          limit: z.number().int().min(1).max(100).optional(),
          cursor: z.string().optional(),
        },
        ...toolHints.readOnly,
        handler: handler("list_deal_events"),
      },
      {
        action: "list_deal_pages",
        title: "List deal pages",
        description: "List deals by page number.",
        inputShape: {
          page: z.number().int().min(1).optional(),
          pageSize: z.number().int().min(1).max(100).optional(),
        },
        ...toolHints.readOnly,
        handler: handler("list_deal_pages"),
      },
      {
        action: "get_deal_board",
        title: "Deal board",
        description: "Every deal of the board in one response. Not paginated.",
        inputShape: {},
        ...toolHints.readOnly,
        handler: handler("get_deal_board"),
      },
      {
        action: "create_deal",
        title: "Create deal",
        description: "Create a deal in the pipeline.",
        inputShape: {
          name: z.string().min(1),
          amount: z.number().optional(),
          tags: z.array(z.string()).optional(),
          won: z.boolean().optional(),
          stage: z.enum(["new", "qualified"]).optional(),
        },
        handler: handler("create_deal"),
      },
      {
        action: "bulk_import_deals",
        title: "Import deals",
        description: "Import many deals. `limit` is how many to import.",
        inputShape: { limit: z.number().int().optional(), offset: z.number().int().optional() },
        handler: handler("bulk_import_deals"),
      },
    ]);
    registerGroupedTool(server, "unibox", "Unified inbox: conversations and messages.", [
      {
        action: "list_chats",
        title: "List chats",
        description: "List inbox conversations, newest first.",
        inputShape: {},
        ...toolHints.readOnly,
        handler: handler("list_chats"),
      },
      {
        action: "send_chat_message",
        title: "Send message",
        description: "Send a message in a conversation.",
        inputShape: { chat_id: z.string(), text: z.string().min(1) },
        handler: handler("send_chat_message"),
      },
    ]);
    server.registerTool(
      "get_workspace_profile",
      {
        title: "Get workspace profile",
        description: "Fetch the workspace profile.",
        inputSchema: z.object({ bearer_token: z.string().optional() }),
        annotations: { readOnlyHint: true },
      },
      handler("get_workspace_profile"),
    );
  };

  const index = buildOperationIndex(() => undefined, register);
  return { index, search: buildSearchIndex(index), calls, register };
}

/** The real index for the current ENABLE_* flags. */
export const registerRealPilot = (server: McpServer): void => registerPilotMcpTools(server);

export function realIndex(): { index: OperationIndex; search: SearchIndex } {
  return lightIndex(registerWorkspaceProfileTools, registerRealPilot);
}

/** Parse a tool result's JSON text. */
export function body(result: ToolResult): Record<string, unknown> {
  return JSON.parse(result.content[0].text) as Record<string, unknown>;
}
