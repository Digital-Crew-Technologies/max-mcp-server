import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerRegistryTools } from "@/features/pilot-tools/enrichment/registry";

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
  registerRegistryTools(server);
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
      new Response(JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const url = (m: ReturnType<typeof mockFetch>) => new URL(m.mock.calls[0][0]);
const method = (m: ReturnType<typeof mockFetch>) => m.mock.calls[0][1]?.method ?? "GET";
const body = (m: ReturnType<typeof mockFetch>) =>
  JSON.parse(m.mock.calls[0][1]?.body as string) as Record<string, unknown>;
const schema = (name: string) =>
  tool(name).config.inputSchema as { safeParse: (v: unknown) => { success: boolean } };

const ORG = "44444444-4444-4444-4444-444444444444";
const PATH = `/api/v1/enrichment/registry/organization/${ORG}`;

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("legal registry tools", () => {
  it("registers the five tools; only the three free reads are read-only", () => {
    const tools = capture();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        "enrich_organization_from_registry",
        "get_organization_registry",
        "get_registry_status",
        "list_registry_events",
        "search_organization_registry",
      ].sort(),
    );
    const readOnly = tools
      .filter((t) => (t.config.annotations as { readOnlyHint?: boolean } | undefined)?.readOnlyHint)
      .map((t) => t.name)
      .sort();
    expect(readOnly).toEqual(["get_organization_registry", "get_registry_status", "list_registry_events"]);
  });

  it("get_organization_registry never asks for the billed search", async () => {
    const f = mockFetch({ data: { record: null, candidates: [] } });
    await tool("get_organization_registry").handler({ bearer_token: "t", id: ORG });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe(PATH);
    expect(url(f).search).toBe("");
  });

  it("search_organization_registry sends ?search=1 once and says it charges", async () => {
    expect(String(tool("search_organization_registry").config.description)).toContain("CHARGES CREDITS");
    const f = mockFetch({ error: "REGISTRY_UNAVAILABLE" }, { status: 502 });
    const res = await tool("search_organization_registry").handler({ bearer_token: "t", id: ORG, country: "BE" });
    expect(res.isError).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    expect(url(f).pathname).toBe(PATH);
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ search: "1", country: "BE" });
  });

  it("search_organization_registry leaves the country to the API default", async () => {
    const f = mockFetch({ data: { candidates: [] } });
    await tool("search_organization_registry").handler({ bearer_token: "t", id: ORG });
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ search: "1" });
  });

  it("only accepts a covered country", () => {
    expect(schema("search_organization_registry").safeParse({ id: ORG, country: "US" }).success).toBe(false);
    expect(
      schema("enrich_organization_from_registry").safeParse({ id: ORG, company_number: "1", country_code: "GB" })
        .success,
    ).toBe(false);
    expect(
      schema("enrich_organization_from_registry").safeParse({ id: ORG, company_number: "1", country_code: "UK" })
        .success,
    ).toBe(true);
    expect(schema("enrich_organization_from_registry").safeParse({ id: ORG }).success).toBe(false);
  });

  it("enrich_organization_from_registry POSTs the number once: a retry would bill twice", async () => {
    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("enrich_organization_from_registry").handler({
      bearer_token: "t",
      id: ORG,
      company_number: "552 032 534",
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe(PATH);
    expect(body(f)).toEqual({ company_number: "552 032 534" });

    const g = mockFetch({ data: {} });
    await tool("enrich_organization_from_registry").handler({
      bearer_token: "t",
      id: ORG,
      company_number: "HRB 1234",
      country_code: "DE",
    });
    expect(body(g)).toEqual({ company_number: "HRB 1234", country_code: "DE" });
  });

  it("surfaces the registry's refusal codes", async () => {
    mockFetch({ error: "REGISTRY_INSUFFICIENT_CREDITS", code: "REGISTRY_INSUFFICIENT_CREDITS" }, { status: 402 });
    const res = await tool("enrich_organization_from_registry").handler({
      bearer_token: "t",
      id: ORG,
      company_number: "552032534",
    });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("402");
    expect(res.content[0].text).toContain("REGISTRY_INSUFFICIENT_CREDITS");
  });

  it("status and events are plain GETs", async () => {
    const f = mockFetch({ data: { configured: true } });
    await tool("get_registry_status").handler({ bearer_token: "t" });
    expect(url(f).pathname).toBe("/api/v1/enrichment/registry/status");
    const g = mockFetch({ data: [] });
    await tool("list_registry_events").handler({ bearer_token: "t" });
    expect(url(g).pathname).toBe("/api/v1/enrichment/registry/events");
  });
});
