import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerActivityTools } from "@/features/pilot-tools/activities/tools";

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
  registerActivityTools(server);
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

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("activity tools", () => {
  it("registers the five tools", () => {
    expect(capture().map((t) => t.name).sort()).toEqual(
      ["create_activity_note", "delete_activity", "list_activities", "log_activity_call", "update_activity"].sort(),
    );
  });

  it("list_activities is a read-only GET with its filters as query params", async () => {
    expect(tool("list_activities").config.annotations).toEqual({ readOnlyHint: true });
    const f = mockFetch({ data: [] });
    await tool("list_activities").handler({ bearer_token: "t", deal_id: A, type: "note", pageSize: 10 });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/activities");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ deal_id: A, type: "note", pageSize: "10" });
  });

  it("list_activities mirrors the upstream limits", () => {
    const s = schema("list_activities");
    expect(s.safeParse({ prospect_id: A }).success).toBe(true);
    expect(s.safeParse({ prospect_id: "nope" }).success).toBe(false);
    expect(s.safeParse({ prospect_id: A, type: "sms" }).success).toBe(false);
    expect(s.safeParse({ prospect_id: A, pageSize: 101 }).success).toBe(false);
  });

  it.each(["list_activities", "create_activity_note", "log_activity_call"])(
    "%s refuses a call that names no parent record",
    async (name) => {
      const f = mockFetch({ data: [] });
      const res = await tool(name).handler({ bearer_token: "t", body: "x", outcome: "connected" });
      expect(res.isError).toBe(true);
      expect(f).not.toHaveBeenCalled();
    },
  );

  it("create_activity_note POSTs once to /notes, without the token", async () => {
    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("create_activity_note").handler({ bearer_token: "t", prospect_id: A, body: "<p>Hi</p>", subject: "Intro" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/activities/notes");
    expect(body(f)).toEqual({ prospect_id: A, body: "<p>Hi</p>", subject: "Intro" });
  });

  it("create_activity_note needs a non-empty body of at most 50000 characters", () => {
    const s = schema("create_activity_note");
    expect(s.safeParse({ deal_id: A, body: "ok" }).success).toBe(true);
    expect(s.safeParse({ deal_id: A }).success).toBe(false);
    expect(s.safeParse({ deal_id: A, body: "   " }).success).toBe(false);
    expect(s.safeParse({ deal_id: A, body: "x".repeat(50001) }).success).toBe(false);
    expect(s.safeParse({ deal_id: A, body: "ok", subject: "x".repeat(201) }).success).toBe(false);
  });

  it("log_activity_call POSTs once to /calls", async () => {
    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("log_activity_call").handler({
      bearer_token: "t",
      prospect_id: A,
      organization_id: B,
      outcome: "voicemail",
      direction: "inbound",
      duration_seconds: 42,
      occurred_at: "2026-12-01T09:30:00Z",
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/activities/calls");
    expect(body(f)).toEqual({
      prospect_id: A,
      organization_id: B,
      outcome: "voicemail",
      direction: "inbound",
      duration_seconds: 42,
      occurred_at: "2026-12-01T09:30:00Z",
    });
  });

  it("log_activity_call needs a known outcome and a sane duration", () => {
    const s = schema("log_activity_call");
    expect(s.safeParse({ prospect_id: A, outcome: "connected" }).success).toBe(true);
    expect(s.safeParse({ prospect_id: A }).success).toBe(false);
    expect(s.safeParse({ prospect_id: A, outcome: "busy" }).success).toBe(false);
    expect(s.safeParse({ prospect_id: A, outcome: "connected", direction: "sideways" }).success).toBe(false);
    expect(s.safeParse({ prospect_id: A, outcome: "connected", duration_seconds: 86401 }).success).toBe(false);
  });

  it("update_activity PATCHes the activity with only the changed fields", async () => {
    expect(tool("update_activity").config.annotations).toEqual({ idempotentHint: true });
    const f = mockFetch({ data: {} });
    await tool("update_activity").handler({ bearer_token: "t", activity_id: A, subject: null, is_pinned: true });
    expect(method(f)).toBe("PATCH");
    expect(url(f).pathname).toBe(`/api/v1/activities/${A}`);
    expect(body(f)).toEqual({ subject: null, is_pinned: true });
  });

  it("update_activity needs something to change", async () => {
    const f = mockFetch({ data: {} });
    const res = await tool("update_activity").handler({ bearer_token: "t", activity_id: A });
    expect(res.isError).toBe(true);
    expect(f).not.toHaveBeenCalled();
    expect(schema("update_activity").safeParse({ activity_id: "x", is_pinned: true }).success).toBe(false);
    expect(schema("update_activity").safeParse({ activity_id: A, body: "" }).success).toBe(false);
  });

  it("delete_activity is a destructive DELETE", async () => {
    expect(tool("delete_activity").config.annotations).toEqual({ destructiveHint: true });
    const f = mockFetch({ success: true });
    await tool("delete_activity").handler({ bearer_token: "t", activity_id: A });
    expect(method(f)).toBe("DELETE");
    expect(url(f).pathname).toBe(`/api/v1/activities/${A}`);
  });
});
