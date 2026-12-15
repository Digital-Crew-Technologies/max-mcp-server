import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerOrganizationTools } from "@/features/pilot-tools/organizations/tools";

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
  registerOrganizationTools(server);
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

const ORG = "44444444-4444-4444-4444-444444444444";

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("organization tool registration", () => {
  it("registers the new organization tools", () => {
    const names = capture().map((t) => t.name);
    for (const name of [
      "get_organization_geo_stats",
      "get_organization_geo_points",
      "get_organization_share_link",
      "create_organization_share_link",
      "revoke_organization_share_link",
    ]) {
      expect(names).toContain(name);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it("marks revoke destructive and the geo reads read-only", () => {
    const hints = (name: string) =>
      (tool(name).config.annotations ?? {}) as Record<string, boolean>;
    expect(hints("revoke_organization_share_link").destructiveHint).toBe(true);
    expect(hints("get_organization_geo_stats").readOnlyHint).toBe(true);
    expect(hints("get_organization_geo_points").readOnlyHint).toBe(true);
    expect(String(tool("create_organization_share_link").config.description)).toMatch(/PUBLISHES/);
  });
});

describe("organization handlers", () => {
  it("get_organization_geo_stats → GET /organizations/geo-stats", async () => {
    const fetchMock = mockFetch({ total: 0 });
    const res = await tool("get_organization_geo_stats").handler({ bearer_token: "t" });
    expect(res.isError).toBeUndefined();
    expect(calledMethod(fetchMock)).toBe("GET");
    expect(calledUrl(fetchMock).pathname).toBe("/api/v1/organizations/geo-stats");
    expect(calledUrl(fetchMock).search).toBe("");
  });

  it("get_organization_geo_points → GET /organizations/geo-points", async () => {
    const fetchMock = mockFetch({ points: [], capped: false });
    await tool("get_organization_geo_points").handler({ bearer_token: "t" });
    expect(calledUrl(fetchMock).pathname).toBe("/api/v1/organizations/geo-points");
  });

  it("share link tools hit GET/POST/DELETE /organizations/{id}/share-link", async () => {
    for (const [name, method] of [
      ["get_organization_share_link", "GET"],
      ["create_organization_share_link", "POST"],
      ["revoke_organization_share_link", "DELETE"],
    ] as const) {
      const fetchMock = mockFetch({ data: null });
      await tool(name).handler({ bearer_token: "t", id: ORG });
      expect(calledMethod(fetchMock)).toBe(method);
      expect(calledUrl(fetchMock).pathname).toBe(`/api/v1/organizations/${ORG}/share-link`);
      vi.unstubAllGlobals();
    }
  });
});

describe("company selections", () => {
  const sentBody = (f: ReturnType<typeof mockFetch>) =>
    JSON.parse(f.mock.calls[0][1]?.body as string) as Record<string, unknown>;

  it("add_organizations_to_list refuses both or neither of list_id / list_name", async () => {
    const f = mockFetch({ data: {} });
    const none = await tool("add_organizations_to_list").handler({ bearer_token: "t", organization_ids: [ORG] });
    const both = await tool("add_organizations_to_list").handler({
      bearer_token: "t",
      organization_ids: [ORG],
      list_id: ORG,
      list_name: "x",
    });
    expect(none.isError).toBe(true);
    expect(both.isError).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it("add_organizations_to_list POSTs once: a retry would create a second list", async () => {
    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("add_organizations_to_list").handler({
      bearer_token: "t",
      organization_ids: [ORG],
      list_name: "Target accounts",
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(calledMethod(f)).toBe("POST");
    expect(calledUrl(f).pathname).toBe("/api/v1/organizations/add-to-list");
    expect(sentBody(f)).toEqual({ organization_ids: [ORG], list_name: "Target accounts" });
  });

  it("find_people_at_organizations requires an idempotency key and never retries", async () => {
    const schema = tool("find_people_at_organizations").config.inputSchema as {
      safeParse: (v: unknown) => { success: boolean };
    };
    expect(schema.safeParse({ organization_ids: [ORG], list_name: "CFOs" }).success).toBe(false);
    expect(String(tool("find_people_at_organizations").config.description)).toContain("CHARGES CREDITS");

    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("find_people_at_organizations").handler({
      bearer_token: "t",
      organization_ids: [ORG],
      list_name: "CFOs",
      idempotency_key: "k1",
      job_titles: ["CFO"],
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(calledUrl(f).pathname).toBe("/api/v1/organizations/find-people");
    expect(sentBody(f)).toEqual({
      organization_ids: [ORG],
      list_name: "CFOs",
      idempotency_key: "k1",
      job_titles: ["CFO"],
    });
  });

  it("list_organization_people_ids POSTs the id list to a read-only route", async () => {
    expect(tool("list_organization_people_ids").config.annotations).toEqual({ readOnlyHint: true });
    const f = mockFetch({ ids: [] });
    await tool("list_organization_people_ids").handler({ bearer_token: "t", organization_ids: [ORG], limit: 5 });
    expect(calledUrl(f).pathname).toBe("/api/v1/organizations/people-ids");
    expect(sentBody(f)).toEqual({ organization_ids: [ORG], limit: 5 });
  });
});

describe("list_organization_ids", () => {
  it("GETs /organizations/ids with repeated array params and booleans", async () => {
    expect(tool("list_organization_ids").config.annotations).toEqual({ readOnlyHint: true });
    const f = mockFetch({ ids: [ORG], count: 1, truncated: false });
    await tool("list_organization_ids").handler({
      bearer_token: "t",
      search: "acme",
      industries: ["Software", "SaaS"],
      list_ids: [ORG],
      has_people: false,
      founded_from: 2015,
      limit: 200,
    });
    const url = calledUrl(f);
    expect(calledMethod(f)).toBe("GET");
    expect(url.pathname).toBe("/api/v1/organizations/ids");
    expect(url.searchParams.get("search")).toBe("acme");
    expect(url.searchParams.getAll("industries")).toEqual(["Software", "SaaS"]);
    expect(url.searchParams.getAll("list_ids")).toEqual([ORG]);
    expect(url.searchParams.get("has_people")).toBe("false");
    expect(url.searchParams.get("founded_from")).toBe("2015");
    expect(url.searchParams.get("limit")).toBe("200");
    expect(url.searchParams.has("bearer_token")).toBe(false);
  });

  it("mirrors max-agent's limits", () => {
    const schema = tool("list_organization_ids").config.inputSchema as {
      safeParse: (v: unknown) => { success: boolean };
    };
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ limit: 10001 }).success).toBe(false);
    expect(schema.safeParse({ ids: ["not-a-uuid"] }).success).toBe(false);
    expect(schema.safeParse({ account_types: ["friend"] }).success).toBe(false);
    expect(schema.safeParse({ enrichment_status: ["done"] }).success).toBe(false);
    expect(schema.safeParse({ created_from: "yesterday" }).success).toBe(false);
    expect(schema.safeParse({ created_from: "2026-01-01T00:00:00Z" }).success).toBe(true);
  });
});
