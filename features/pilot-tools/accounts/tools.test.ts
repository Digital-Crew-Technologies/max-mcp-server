import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerAccountTools } from "@/features/pilot-tools/accounts/tools";

type Captured = {
  name: string;
  config: Record<string, unknown>;
  handler: (input: Record<string, unknown>) => Promise<{
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
  }>;
};

function capture(): Captured[] {
  const tools: Captured[] = [];
  const server: McpServer = {
    registerTool(name, config, handler) {
      tools.push({ name, config, handler });
    },
  };
  registerAccountTools(server);
  return tools;
}

function tool(name: string): Captured {
  const found = capture().find((t) => t.name === name);
  if (!found) throw new Error(`tool "${name}" was not registered`);
  return found;
}

function mockFetch(body: unknown, init: { status?: number } = {}) {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function calledUrl(fetchMock: ReturnType<typeof mockFetch>): URL {
  return new URL(fetchMock.mock.calls[0][0]);
}

function calledMethod(fetchMock: ReturnType<typeof mockFetch>): string {
  return fetchMock.mock.calls[0][1]?.method ?? "GET";
}

const ACCOUNT = "66666666-6666-6666-6666-666666666666";

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("account tool registration", () => {
  it("registers the sync and share-listing tools, and no share mutation", () => {
    const names = capture().map((t) => t.name);
    expect(names).toContain("sync_accounts");
    expect(names).toContain("list_account_shares");
    expect(new Set(names).size).toBe(names.length);
    // POST/DELETE /workspace/account-shares 403 API keys (owner-only).
    for (const n of names) expect(n).not.toMatch(/^(share|unshare)_account/);
  });
});

describe("account handlers", () => {
  it("sync_accounts → POST /accounts/sync", async () => {
    const fetchMock = mockFetch({ success: true });
    const res = await tool("sync_accounts").handler({ bearer_token: "t" });
    expect(res.isError).toBeUndefined();
    expect(calledMethod(fetchMock)).toBe("POST");
    expect(calledUrl(fetchMock).pathname).toBe("/api/v1/accounts/sync");
  });

  it("list_account_shares → GET /workspace/account-shares?account_id=", async () => {
    const fetchMock = mockFetch({ data: [] });
    await tool("list_account_shares").handler({ bearer_token: "t", account_id: ACCOUNT });
    expect(calledMethod(fetchMock)).toBe("GET");
    expect(calledUrl(fetchMock).pathname).toBe("/api/v1/workspace/account-shares");
    expect(calledUrl(fetchMock).searchParams.get("account_id")).toBe(ACCOUNT);
  });
});

describe("hosted_auth_link providers", () => {
  it("accepts WhatsApp and Instagram, as max-agent's hosted-auth endpoint does", async () => {
    const { hostedAuthLinkSchema } = await import("@/features/pilot-tools/accounts/schema");
    expect(hostedAuthLinkSchema.safeParse({ type: "create", providers: ["INSTAGRAM"] }).success).toBe(true);
    expect(hostedAuthLinkSchema.safeParse({ type: "create", providers: ["WHATSAPP", "LINKEDIN"] }).success).toBe(true);
    expect(hostedAuthLinkSchema.safeParse({ type: "create", providers: ["TIKTOK"] }).success).toBe(false);
  });

  it("takes the provider_account_id (not a UUID) as reconnect_account_id, as max-agent looks it up", async () => {
    const { hostedAuthLinkSchema } = await import("@/features/pilot-tools/accounts/schema");
    expect(hostedAuthLinkSchema.safeParse({ type: "reconnect", reconnect_account_id: "aBc123_XyZ" }).success).toBe(true);
    expect(hostedAuthLinkSchema.safeParse({ type: "reconnect", reconnect_account_id: "" }).success).toBe(false);
  });

  it("says that link generation needs a signed-in user, and disconnect does not point to it", () => {
    expect(String(tool("hosted_auth_link").config.description)).toMatch(/signed-in/);
    expect(String(tool("disconnect_account").config.description)).not.toMatch(/Use hosted_auth_link to reconnect/);
  });
});

describe("update_account Instagram account type", () => {
  it("sends instagram_account_type in the config PATCH", async () => {
    const fetchMock = mockFetch({ data: { id: ACCOUNT } });
    const res = await tool("update_account").handler({
      bearer_token: "t", id: ACCOUNT, config: { instagram_account_type: "creator" },
    });
    expect(res.isError).toBeUndefined();
    expect(calledMethod(fetchMock)).toBe("PATCH");
    expect(calledUrl(fetchMock).pathname).toBe(`/api/v1/accounts/${ACCOUNT}`);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      config: { instagram_account_type: "creator" },
    });
  });

  it("accepts the three types and null, and rejects anything else", async () => {
    const { updateAccountSchema } = await import("@/features/pilot-tools/accounts/schema");
    for (const v of ["personal", "business", "creator", null]) {
      const parsed = updateAccountSchema.safeParse({ id: ACCOUNT, config: { instagram_account_type: v } });
      expect(parsed.success, String(v)).toBe(true);
      if (parsed.success) expect(parsed.data.config.instagram_account_type).toBe(v);
    }
    expect(updateAccountSchema.safeParse({ id: ACCOUNT, config: { instagram_account_type: "pro" } }).success).toBe(false);
  });
});
