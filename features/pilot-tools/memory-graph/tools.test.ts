import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerMemoryGraphTools } from "@/features/pilot-tools/memory-graph/tools";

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
  registerMemoryGraphTools(server);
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

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const ORG = `organization:${A}`;
const PERSON = `person:${B}`;

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("memory graph tools", () => {
  it("registers the eleven tools: no relation-type write, no saved view", () => {
    const names = capture().map((t) => t.name);
    expect([...names].sort()).toEqual(
      [
        "create_memory_graph_note",
        "create_memory_graph_relation",
        "delete_memory_graph_note",
        "delete_memory_graph_relation",
        "get_memory_graph",
        "get_memory_graph_record",
        "list_memory_graph_history",
        "list_memory_graph_relation_types",
        "search_memory_graph",
        "undo_memory_graph_change",
        "update_memory_graph_note",
      ].sort(),
    );
    expect(names.every((n) => n.includes("memory_graph"))).toBe(true);
  });

  it.each([
    "get_memory_graph",
    "search_memory_graph",
    "get_memory_graph_record",
    "list_memory_graph_history",
    "list_memory_graph_relation_types",
  ])("%s is read-only", (name) => {
    expect(tool(name).config.annotations).toEqual({ readOnlyHint: true });
  });

  it("get_memory_graph GETs /memory-graph with its filters and never the token", async () => {
    const f = mockFetch({ nodes: [], edges: [] });
    await tool("get_memory_graph").handler({ bearer_token: "t", focus: ORG, depth: 2, limit: 60 });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/memory-graph");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ focus: ORG, depth: "2", limit: "60" });
  });

  it("get_memory_graph mirrors the upstream limits", () => {
    const s = schema("get_memory_graph");
    expect(s.safeParse({}).success).toBe(true);
    expect(s.safeParse({ account_type: "supplier" }).success).toBe(true);
    expect(s.safeParse({ limit: 101 }).success).toBe(false);
    expect(s.safeParse({ focus: ORG, depth: 4 }).success).toBe(false);
    expect(s.safeParse({ focus: `deal:${A}` }).success).toBe(false);
    expect(s.safeParse({ focus: A }).success).toBe(false);
    expect(s.safeParse({ account_type: "enemy" }).success).toBe(false);
  });

  it("search_memory_graph sends ?q= and wants 2 to 80 characters", async () => {
    const s = schema("search_memory_graph");
    expect(s.safeParse({ q: "a" }).success).toBe(false);
    expect(s.safeParse({ q: "x".repeat(81) }).success).toBe(false);

    const f = mockFetch({ results: [] });
    await tool("search_memory_graph").handler({ bearer_token: "t", q: "acme" });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/memory-graph/search");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ q: "acme" });
  });

  it("get_memory_graph_record sends ?record= for a company or a person only", async () => {
    const s = schema("get_memory_graph_record");
    expect(s.safeParse({}).success).toBe(false);
    expect(s.safeParse({ record: `campaign:${A}` }).success).toBe(false);

    const f = mockFetch({ notes: [], history: [] });
    await tool("get_memory_graph_record").handler({ bearer_token: "t", record: PERSON });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/memory-graph/records");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ record: PERSON });
  });

  it("list_memory_graph_history passes actor and dates as query params", async () => {
    const s = schema("list_memory_graph_history");
    expect(s.safeParse({ actor: "me" }).success).toBe(false);
    expect(s.safeParse({ from: "yesterday" }).success).toBe(false);

    const f = mockFetch({ entries: [], next: null });
    await tool("list_memory_graph_history").handler({
      bearer_token: "t",
      actor: A,
      before: "2026-12-01T00:00:00Z",
    });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/memory-graph/history");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ actor: A, before: "2026-12-01T00:00:00Z" });
  });

  it("list_memory_graph_relation_types GETs /relation-types", async () => {
    const f = mockFetch({ types: [], canManage: false });
    await tool("list_memory_graph_relation_types").handler({ bearer_token: "t" });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/memory-graph/relation-types");
    expect(url(f).search).toBe("");
  });

  it("undo_memory_graph_change POSTs /history/:id/undo once, without a body", async () => {
    expect(schema("undo_memory_graph_change").safeParse({ change_id: "x" }).success).toBe(false);
    const f = mockFetch({ error: "boom" }, { status: 503 });
    const res = await tool("undo_memory_graph_change").handler({ bearer_token: "t", change_id: A });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe(`/api/v1/memory-graph/history/${A}/undo`);
    expect(f.mock.calls[0][1]?.body).toBeUndefined();
    expect(res.isError).toBe(true);
  });

  it("create_memory_graph_note POSTs record and body once", async () => {
    const s = schema("create_memory_graph_note");
    expect(s.safeParse({ record: ORG }).success).toBe(false);
    expect(s.safeParse({ record: ORG, body: "  " }).success).toBe(false);
    expect(s.safeParse({ record: ORG, body: "x".repeat(10_001) }).success).toBe(false);
    expect(s.safeParse({ record: "acme", body: "hello" }).success).toBe(false);

    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("create_memory_graph_note").handler({ bearer_token: "t", record: ORG, body: "Met at the fair" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/memory-graph/notes");
    expect(body(f)).toEqual({ record: ORG, body: "Met at the fair" });
  });

  it("update_memory_graph_note PATCHes /notes/:id with the body only", async () => {
    expect(tool("update_memory_graph_note").config.annotations).toEqual({ idempotentHint: true });
    expect(schema("update_memory_graph_note").safeParse({ note_id: A }).success).toBe(false);
    const f = mockFetch({ note: { id: A } });
    await tool("update_memory_graph_note").handler({ bearer_token: "t", note_id: A, body: "New text" });
    expect(method(f)).toBe("PATCH");
    expect(url(f).pathname).toBe(`/api/v1/memory-graph/notes/${A}`);
    expect(body(f)).toEqual({ body: "New text" });
  });

  it("delete_memory_graph_note DELETEs /notes/:id and is marked destructive", async () => {
    expect(tool("delete_memory_graph_note").config.annotations).toEqual({ destructiveHint: true });
    const f = mockFetch({ success: true });
    await tool("delete_memory_graph_note").handler({ bearer_token: "t", note_id: A });
    expect(method(f)).toBe("DELETE");
    expect(url(f).pathname).toBe(`/api/v1/memory-graph/notes/${A}`);
  });

  it("create_memory_graph_relation POSTs the upstream typeId, once", async () => {
    const s = schema("create_memory_graph_relation");
    expect(s.safeParse({ type_id: A, source: ORG }).success).toBe(false);
    expect(s.safeParse({ type_id: "supplier", source: ORG, target: PERSON }).success).toBe(false);
    expect(s.safeParse({ type_id: A, source: ORG, target: PERSON, note: "x".repeat(501) }).success).toBe(false);

    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("create_memory_graph_relation").handler({
      bearer_token: "t",
      type_id: A,
      source: ORG,
      target: PERSON,
      note: "Since 2024",
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/memory-graph/relations");
    expect(body(f)).toEqual({ typeId: A, source: ORG, target: PERSON, note: "Since 2024" });
  });

  it("create_memory_graph_relation leaves note out when it is not given", async () => {
    const f = mockFetch({ relation: { id: B } }, { status: 201 });
    await tool("create_memory_graph_relation").handler({ bearer_token: "t", type_id: A, source: ORG, target: PERSON });
    expect(body(f)).toEqual({ typeId: A, source: ORG, target: PERSON });
  });

  it("delete_memory_graph_relation DELETEs /relations/:id and is marked destructive", async () => {
    expect(tool("delete_memory_graph_relation").config.annotations).toEqual({ destructiveHint: true });
    const f = mockFetch({ success: true });
    await tool("delete_memory_graph_relation").handler({ bearer_token: "t", relation_id: B });
    expect(method(f)).toBe("DELETE");
    expect(url(f).pathname).toBe(`/api/v1/memory-graph/relations/${B}`);
  });

  it("surfaces the upstream 403 a key without an owner gets", async () => {
    mockFetch({ error: "Forbidden" }, { status: 403 });
    const res = await tool("get_memory_graph").handler({ bearer_token: "t" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("403");
  });
});
