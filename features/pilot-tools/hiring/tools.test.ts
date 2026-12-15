import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { z } from "zod";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerHiringTools } from "@/features/pilot-tools/hiring/tools";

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
  registerHiringTools(server);
  return tools;
}

function tool(name: string): Captured {
  const found = capture().find((t) => t.name === name);
  if (!found) throw new Error(`tool "${name}" was not registered`);
  return found;
}

const schema = (name: string) => tool(name).config.inputSchema as z.ZodTypeAny;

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

const MONITOR = "11111111-1111-4111-8111-111111111111";
const SIGNAL = "22222222-2222-4222-8222-222222222222";
const REQUEST = "33333333-3333-4333-8333-333333333333";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INTENT = { company_name: "Acme", company_domain: "acme.com", job_titles: ["Data Engineer"] };

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("hiring tools", () => {
  it("registers the ten hiring tools", () => {
    expect(capture().map((t) => t.name).sort()).toEqual(
      [
        "create_hiring_monitor",
        "get_hiring_connection",
        "get_hiring_evaluation",
        "get_hiring_monitor",
        "list_hiring_monitors",
        "list_hiring_signal_events",
        "list_hiring_signal_jobs",
        "prepare_hiring_monitor",
        "scan_hiring_monitor",
        "update_hiring_monitor",
      ].sort(),
    );
  });

  it("marks reads read-only and update destructive; paid writes carry no read-only hint", () => {
    for (const name of [
      "get_hiring_connection",
      "list_hiring_monitors",
      "get_hiring_monitor",
      "get_hiring_evaluation",
      "list_hiring_signal_jobs",
      "list_hiring_signal_events",
    ]) {
      expect(tool(name).config.annotations).toEqual({ readOnlyHint: true });
    }
    expect(tool("update_hiring_monitor").config.annotations).toEqual({ destructiveHint: true });
    for (const name of ["prepare_hiring_monitor", "create_hiring_monitor", "scan_hiring_monitor"]) {
      expect(tool(name).config.annotations).toBeUndefined();
    }
  });

  it("get_hiring_connection GETs /hiring/connection without a query", async () => {
    const f = mockFetch({ data: { configured: true, connection_mode: "collection_only" } });
    await tool("get_hiring_connection").handler({ bearer_token: "t" });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/hiring/connection");
    expect(url(f).search).toBe("");
  });

  it("list_hiring_monitors GETs /hiring without a query (upstream rejects selectors)", async () => {
    const f = mockFetch({ data: { monitors: [], signals: [] } });
    await tool("list_hiring_monitors").handler({ bearer_token: "t" });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/hiring");
    expect(url(f).search).toBe("");
  });

  it("get_hiring_monitor GETs /hiring/:id and requires a UUID", async () => {
    expect(schema("get_hiring_monitor").safeParse({ monitor_id: "abc" }).success).toBe(false);
    const f = mockFetch({ data: { monitor: { id: MONITOR } } });
    await tool("get_hiring_monitor").handler({ bearer_token: "t", monitor_id: MONITOR });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe(`/api/v1/hiring/${MONITOR}`);
    expect(url(f).search).toBe("");
  });

  it("prepare_hiring_monitor POSTs intent with a generated request_id, once", async () => {
    const f = mockFetch({ error: "Claire is unavailable." }, { status: 503 });
    const res = await tool("prepare_hiring_monitor").handler({ bearer_token: "t", intent: INTENT });
    expect(f).toHaveBeenCalledTimes(1);
    expect(res.isError).toBe(true);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/hiring/prepare");
    const sent = body(f);
    expect(Object.keys(sent).sort()).toEqual(["intent", "request_id"]);
    expect(sent.intent).toEqual(INTENT);
    expect(sent.request_id).toMatch(UUID);
  });

  it("create_hiring_monitor POSTs name, intent, interval and the caller's request_id, once", async () => {
    const f = mockFetch({ error: "Claire is unavailable." }, { status: 503 });
    const res = await tool("create_hiring_monitor").handler({
      bearer_token: "t",
      name: "Acme data hires",
      intent: INTENT,
      interval_seconds: 86400,
      request_id: REQUEST,
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(res.isError).toBe(true);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/hiring");
    expect(body(f)).toEqual({
      name: "Acme data hires",
      intent: INTENT,
      interval_seconds: 86400,
      request_id: REQUEST,
    });
  });

  it("create_hiring_monitor generates a request_id when omitted", async () => {
    const f = mockFetch({ data: { monitor: { id: MONITOR }, run: {} } }, { status: 201 });
    await tool("create_hiring_monitor").handler({ bearer_token: "t", name: "Acme", intent: INTENT });
    expect(body(f).request_id).toMatch(UUID);
    expect(body(f)).not.toHaveProperty("bearer_token");
  });

  it("create_hiring_monitor mirrors the upstream intent constraints", () => {
    const s = schema("create_hiring_monitor");
    const ok = { name: "Acme", intent: INTENT };
    expect(s.safeParse(ok).success).toBe(true);
    expect(s.safeParse({ intent: INTENT }).success).toBe(false);
    expect(s.safeParse({ ...ok, interval_seconds: 299 }).success).toBe(false);
    expect(s.safeParse({ ...ok, request_id: "not-a-uuid" }).success).toBe(false);
    const withIntent = (extra: Record<string, unknown>) => s.safeParse({ ...ok, intent: { ...INTENT, ...extra } }).success;
    expect(withIntent({ countries: ["USA"] })).toBe(false);
    expect(withIntent({ countries: ["US", "nl"] })).toBe(true);
    expect(withIntent({ careers_url: "not a url" })).toBe(false);
    expect(withIntent({ careers_url: "" })).toBe(true);
    expect(withIntent({ mode: "relevance" })).toBe(false);
    expect(withIntent({ mode: "relevance", purpose: "Find data teams that are growing" })).toBe(true);
    expect(withIntent({ mode: "service_overlap", represented_business: { name: "Us" } })).toBe(false);
    expect(withIntent({ mode: "service_overlap", represented_business: { name: "Us", offer: "Data consulting" } })).toBe(true);
    expect(withIntent({ source_policy: { linkedin: true } })).toBe(false);
    expect(withIntent({ source_policy: { unipile: true } })).toBe(true);
    expect(withIntent({ buyer_titles: ["CTO"] })).toBe(false);
    expect(withIntent({ job_titles: Array.from({ length: 31 }, (_, i) => `t${i}`) })).toBe(false);
  });

  it("update_hiring_monitor PATCHes /hiring/:id without the id in the body", async () => {
    const f = mockFetch({ data: { id: MONITOR, status: "paused" } });
    await tool("update_hiring_monitor").handler({ bearer_token: "t", monitor_id: MONITOR, operation: "pause" });
    expect(method(f)).toBe("PATCH");
    expect(url(f).pathname).toBe(`/api/v1/hiring/${MONITOR}`);
    expect(body(f)).toEqual({ operation: "pause" });
  });

  it("update_hiring_monitor keeps lifecycle and edits apart and needs a change", () => {
    const s = schema("update_hiring_monitor");
    expect(s.safeParse({ monitor_id: MONITOR }).success).toBe(false);
    expect(s.safeParse({ monitor_id: MONITOR, operation: "archive", name: "x" }).success).toBe(false);
    expect(s.safeParse({ monitor_id: MONITOR, operation: "delete" }).success).toBe(false);
    expect(s.safeParse({ monitor_id: MONITOR, interval_seconds: 3600, name: "x" }).success).toBe(true);
    expect(s.safeParse({ monitor_id: MONITOR, intent: INTENT }).success).toBe(true);
  });

  it("scan_hiring_monitor POSTs /hiring/:id/scan with only a request_id, once", async () => {
    const f = mockFetch({ error: "Claire is unavailable." }, { status: 503 });
    await tool("scan_hiring_monitor").handler({ bearer_token: "t", monitor_id: MONITOR, request_id: REQUEST });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe(`/api/v1/hiring/${MONITOR}/scan`);
    expect(body(f)).toEqual({ request_id: REQUEST });

    const g = mockFetch({ data: { id: "run" } }, { status: 202 });
    await tool("scan_hiring_monitor").handler({ bearer_token: "t", monitor_id: MONITOR });
    expect(body(g).request_id).toMatch(UUID);
  });

  it("get_hiring_evaluation GETs /hiring/:id/evaluation with offset and limit only", async () => {
    expect(schema("get_hiring_evaluation").safeParse({ monitor_id: MONITOR, limit: 201 }).success).toBe(false);
    const f = mockFetch({ data: { status: "pending", results: [], total: 0 } });
    await tool("get_hiring_evaluation").handler({ bearer_token: "t", monitor_id: MONITOR, offset: 50, limit: 25 });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe(`/api/v1/hiring/${MONITOR}/evaluation`);
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ offset: "50", limit: "25" });
  });

  it("list_hiring_signal_jobs GETs /hiring/signals/:id/jobs with view, offset and limit", async () => {
    const s = schema("list_hiring_signal_jobs");
    expect(s.safeParse({ signal_id: SIGNAL, view: "closed" }).success).toBe(false);
    expect(s.safeParse({ signal_id: SIGNAL, limit: 0 }).success).toBe(false);
    const f = mockFetch({ data: { items: [], total: 0 } });
    await tool("list_hiring_signal_jobs").handler({ bearer_token: "t", signal_id: SIGNAL, view: "matched", limit: 10 });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe(`/api/v1/hiring/signals/${SIGNAL}/jobs`);
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ view: "matched", limit: "10" });
  });

  it("list_hiring_signal_events GETs /hiring/signals/:id/events with no query by default", async () => {
    const f = mockFetch({ data: { items: [], total: 0 } });
    await tool("list_hiring_signal_events").handler({ bearer_token: "t", signal_id: SIGNAL });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe(`/api/v1/hiring/signals/${SIGNAL}/events`);
    expect(url(f).search).toBe("");
  });

  it("surfaces the upstream 403 for a key whose creator has restricted access", async () => {
    mockFetch({ error: "Hiring monitors require full workspace access." }, { status: 403 });
    const res = await tool("list_hiring_monitors").handler({ bearer_token: "t" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("403");
  });
});
