import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerSillageTools } from "@/features/pilot-tools/sillage/tools";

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
  registerSillageTools(server);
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
const rawBody = (m: ReturnType<typeof mockFetch>) => m.mock.calls[0][1]?.body;
const body = (m: ReturnType<typeof mockFetch>) =>
  JSON.parse(rawBody(m) as string) as Record<string, unknown>;
const schema = (name: string) =>
  tool(name).config.inputSchema as { safeParse: (v: unknown) => { success: boolean } };

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sillage buying-signal tools", () => {
  it("registers the thirteen tools, all named *_sillage_*, none admin-only", () => {
    const names = capture().map((t) => t.name);
    expect([...names].sort()).toEqual(
      [
        "create_sillage_persona",
        "create_sillage_setup",
        "delete_sillage_setup",
        "get_sillage_run",
        "get_sillage_status",
        "list_sillage_personas",
        "list_sillage_runs",
        "list_sillage_setups",
        "list_sillage_templates",
        "run_sillage_setup",
        "search_sillage_leads",
        "search_sillage_signals",
        "update_sillage_setup",
      ].sort(),
    );
    // Cannot be mistaken for the intent tools (list_intent_signals...).
    expect(names.every((n) => n.includes("_sillage_"))).toBe(true);
  });

  it.each([
    ["get_sillage_status", "/api/v1/sillage/status"],
    ["list_sillage_setups", "/api/v1/sillage/setups"],
    ["list_sillage_runs", "/api/v1/sillage/runs"],
    ["list_sillage_personas", "/api/v1/sillage/personas"],
  ])("%s is a read-only GET of %s", async (name, path) => {
    expect(tool(name).config.annotations).toEqual({ readOnlyHint: true });
    const f = mockFetch({ data: [] });
    await tool(name).handler({ bearer_token: "t" });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe(path);
    expect(url(f).search).toBe("");
    expect(rawBody(f)).toBeUndefined();
  });

  it("list_sillage_templates passes persona_id as a query param", async () => {
    expect(schema("list_sillage_templates").safeParse({ persona_id: 0 }).success).toBe(false);
    expect(schema("list_sillage_templates").safeParse({ persona_id: "7" }).success).toBe(false);

    const f = mockFetch({ data: [] });
    await tool("list_sillage_templates").handler({ bearer_token: "t", persona_id: 7 });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/sillage/templates");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ persona_id: "7" });
  });

  it("create_sillage_setup POSTs the setup once, without the token", async () => {
    const s = schema("create_sillage_setup");
    expect(s.safeParse({ signal_template_id: 3, parameters: {} }).success).toBe(true);
    expect(s.safeParse({ signal_template_id: 3 }).success).toBe(false);
    expect(s.safeParse({ parameters: {} }).success).toBe(false);
    expect(s.safeParse({ signal_template_id: 1.5, parameters: {} }).success).toBe(false);
    expect(s.safeParse({ signal_template_id: 3, parameters: {}, name: "x".repeat(101) }).success).toBe(false);
    const tooMany = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`k${i}`, i]));
    expect(s.safeParse({ signal_template_id: 3, parameters: tooMany }).success).toBe(false);

    const f = mockFetch({ error: "boom" }, { status: 503 });
    const input = {
      signal_template_id: 3,
      name: "Hiring SDRs",
      parameters: { keywords: ["sdr"] },
      is_auto_run: true,
      persona_id: 9,
    };
    const res = await tool("create_sillage_setup").handler({ bearer_token: "t", ...input });
    expect(res.isError).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/sillage/setups");
    expect(body(f)).toEqual(input);
  });

  it("update_sillage_setup PATCHes /setups/:id without the id in the body", async () => {
    const s = schema("update_sillage_setup");
    expect(s.safeParse({ setup_id: 12, status: "archived" }).success).toBe(false);
    expect(s.safeParse({ status: "disabled" }).success).toBe(false);
    expect(tool("update_sillage_setup").config.annotations).toEqual({ idempotentHint: true });

    const f = mockFetch({ data: { id: 12 } });
    await tool("update_sillage_setup").handler({ bearer_token: "t", setup_id: 12, status: "disabled" });
    expect(method(f)).toBe("PATCH");
    expect(url(f).pathname).toBe("/api/v1/sillage/setups/12");
    expect(body(f)).toEqual({ status: "disabled" });
  });

  it("update_sillage_setup refuses an empty change before calling upstream", async () => {
    const f = mockFetch({ data: {} });
    const res = await tool("update_sillage_setup").handler({ bearer_token: "t", setup_id: 12 });
    expect(res.isError).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it("delete_sillage_setup DELETEs /setups/:id and is marked destructive", async () => {
    expect(tool("delete_sillage_setup").config.annotations).toEqual({ destructiveHint: true });
    expect(schema("delete_sillage_setup").safeParse({ setup_id: -1 }).success).toBe(false);
    expect(schema("delete_sillage_setup").safeParse({ setup_id: 1e15 }).success).toBe(false);

    const f = mockFetch({ data: { id: 12, deleted: true } });
    await tool("delete_sillage_setup").handler({ bearer_token: "t", setup_id: 12 });
    expect(method(f)).toBe("DELETE");
    expect(url(f).pathname).toBe("/api/v1/sillage/setups/12");
    expect(rawBody(f)).toBeUndefined();
  });

  it("run_sillage_setup launches once, says it is billed and capped, and always sends a JSON object", async () => {
    const t = tool("run_sillage_setup");
    expect(t.config.annotations).toEqual({ destructiveHint: true });
    expect(String(t.config.description)).toMatch(/bills/);
    expect(String(t.config.description)).toMatch(/30 runs a day/);
    const s = schema("run_sillage_setup");
    expect(s.safeParse({ setup_id: 12, lookback_days: 0 }).success).toBe(false);
    expect(s.safeParse({ setup_id: 12, lookback_days: 91 }).success).toBe(false);
    expect(s.safeParse({ setup_id: 12, lookback_days: 90 }).success).toBe(true);

    // Upstream refuses an empty body (422): `{}` must be sent.
    const f = mockFetch({ data: [{ id: 5, status: "pending" }] }, { status: 201 });
    await t.handler({ bearer_token: "t", setup_id: 12 });
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/sillage/setups/12/run");
    expect(body(f)).toEqual({});

    const g = mockFetch({ error: "SILLAGE_UNAVAILABLE", code: "SILLAGE_UNAVAILABLE" }, { status: 502 });
    const res = await t.handler({ bearer_token: "t", setup_id: 12, lookback_days: 30 });
    expect(g).toHaveBeenCalledTimes(1);
    expect(body(g)).toEqual({ lookback_days: 30 });
    expect(res.isError).toBe(true);
  });

  it("get_sillage_run GETs /runs/:id", async () => {
    expect(tool("get_sillage_run").config.annotations).toEqual({ readOnlyHint: true });
    const f = mockFetch({ data: { id: 5, status: "completed" } });
    await tool("get_sillage_run").handler({ bearer_token: "t", run_id: 5 });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/sillage/runs/5");
  });

  it("search_sillage_signals POSTs its filters in the body and is read-only", async () => {
    expect(tool("search_sillage_signals").config.annotations).toEqual({ readOnlyHint: true });
    const s = schema("search_sillage_signals");
    expect(s.safeParse({}).success).toBe(true);
    expect(s.safeParse({ limit: 51 }).success).toBe(false);
    expect(s.safeParse({ detected_at_from: "2026-12-01" }).success).toBe(false);
    expect(s.safeParse({ detected_at_from: "2026-12-01T00:00:00+01:00" }).success).toBe(true);
    expect(s.safeParse({ signal_types: [] }).success).toBe(false);
    expect(s.safeParse({ company_domains: Array(101).fill("a.com") }).success).toBe(false);

    const f = mockFetch({ data: [], meta: { cursor: { next: null, has_more: false } } });
    const filters = {
      limit: 20,
      signal_setup_id: 12,
      detected_at_from: "2026-12-01T00:00:00Z",
      company_domains: ["acme.com"],
    };
    await tool("search_sillage_signals").handler({ bearer_token: "t", ...filters });
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/sillage/signals");
    expect(body(f)).toEqual(filters);
  });

  it("search_sillage_signals with no filter still sends a JSON object", async () => {
    const f = mockFetch({ data: [], meta: {} });
    await tool("search_sillage_signals").handler({ bearer_token: "t" });
    expect(body(f)).toEqual({});
  });

  it("search_sillage_leads needs companies and POSTs them", async () => {
    expect(tool("search_sillage_leads").config.annotations).toEqual({ readOnlyHint: true });
    const s = schema("search_sillage_leads");
    expect(s.safeParse({ company_ids: Array(21).fill(1) }).success).toBe(false);
    expect(s.safeParse({ company_domains: [] }).success).toBe(false);

    const f = mockFetch({ data: [], meta: {} });
    const none = await tool("search_sillage_leads").handler({ bearer_token: "t", limit: 10 });
    expect(none.isError).toBe(true);
    expect(f).not.toHaveBeenCalled();

    await tool("search_sillage_leads").handler({ bearer_token: "t", company_ids: [4], limit: 10 });
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/sillage/leads");
    expect(body(f)).toEqual({ company_ids: [4], limit: 10 });
  });

  it("create_sillage_persona POSTs titles and locations once", async () => {
    const s = schema("create_sillage_persona");
    expect(s.safeParse({ job_titles: ["CTO"] }).success).toBe(false);
    expect(s.safeParse({ job_titles: [], locations: ["France"] }).success).toBe(false);
    expect(s.safeParse({ job_titles: Array(51).fill("CTO"), locations: ["France"] }).success).toBe(false);

    const f = mockFetch({ error: "boom" }, { status: 503 });
    const input = { name: "Tech leads", job_titles: ["CTO"], locations: ["France"] };
    await tool("create_sillage_persona").handler({ bearer_token: "t", ...input });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/sillage/personas");
    expect(body(f)).toEqual(input);
  });

  it("surfaces 503 SILLAGE_NOT_CONFIGURED from a deployment without a Sillage key", async () => {
    mockFetch({ error: "SILLAGE_NOT_CONFIGURED", code: "SILLAGE_NOT_CONFIGURED" }, { status: 503 });
    const res = await tool("list_sillage_setups").handler({ bearer_token: "t" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("503");
    expect(res.content[0].text).toContain("SILLAGE_NOT_CONFIGURED");
  }, 30_000);
});
