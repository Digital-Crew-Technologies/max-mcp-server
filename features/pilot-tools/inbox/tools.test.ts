import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerInboxTools } from "@/features/pilot-tools/inbox/tools";

type Captured = {
  name: string;
  config: Record<string, unknown>;
  handler: (input: Record<string, unknown>) => Promise<{
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
  }>;
};

function tool(name: string): Captured {
  const tools: Captured[] = [];
  const server: McpServer = {
    registerTool(n, config, handler) {
      tools.push({ name: n, config, handler });
    },
  };
  registerInboxTools(server);
  const found = tools.find((t) => t.name === name);
  if (!found) throw new Error(`tool "${name}" was not registered`);
  return found;
}

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("set_inbox_autopilot", () => {
  it("says no API key can use it (max-agent: requireWorkspaceAdmin without allowApiKey)", () => {
    const text = String(tool("set_inbox_autopilot").config.description);
    expect(text).toMatch(/^NOT USABLE WITH AN API KEY/);
    expect(text).toContain("signed-in workspace admin");
    expect(text).toContain("403");
    expect(text).toContain("NEVER auto-sends");
  });

  it("still PUTs /api/v1/inbox/autopilot without the token in the body", async () => {
    const f = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify({ data: { enabled: false } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", f);
    await tool("set_inbox_autopilot").handler({ bearer_token: "t", enabled: false });
    expect(f.mock.calls[0][1]?.method).toBe("PUT");
    expect(new URL(f.mock.calls[0][0]).pathname).toBe("/api/v1/inbox/autopilot");
    expect(JSON.parse(f.mock.calls[0][1]?.body as string)).toEqual({ enabled: false });
  });
});
