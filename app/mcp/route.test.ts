import { describe, expect, it } from "vitest";

// mcp-handler parses the body inside a promise it never awaits, so a malformed
// JSON body used to leave the request open (an unhandled rejection, no
// response) until the platform killed it. The route answers it with a JSON-RPC
// parse error instead.

process.env.DIGITALCREW_API_BASE_URL = "https://max-agent.example.com";
const { POST } = await import("./route");

const post = (body: string) =>
  new Request("https://mcp.example/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body,
  });

const within = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms))]);

describe("POST /mcp", () => {
  it.each(["{not json", ""])("answers a malformed body (%j) with a JSON-RPC parse error", async (body) => {
    const res = await within(Promise.resolve(POST(post(body))), 2000);
    expect(res).not.toBe("timeout");
    const response = res as Response;
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      error: { code: -32700, message: "Parse error: the request body is not valid JSON" },
      id: null,
    });
  });

  it("still serves a valid initialize", async () => {
    const res = await POST(
      post(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } },
        }),
      ),
    );
    expect(res.status).toBe(200);
  });
});

// The catalog profile is chosen per request (ADR-008): `?catalog=light|full`
// or `X-MCP-Catalog`, default `full`.
describe("POST /mcp catalog profile", () => {
  const list = async (url: string, headers: Record<string, string> = {}) => {
    const res = await POST(
      new Request(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    const text = await res.text();
    const json = text.startsWith("{")
      ? text
      : (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5);
    return { status: res.status, payload: JSON.parse(json) };
  };
  const names = (payload: { result: { tools: Array<{ name: string }> } }) =>
    payload.result.tools.map((t) => t.name);

  const LIGHT = [
    "search_operations",
    "get_operation_schemas",
    "get_data",
    "run_operation",
    "get_workspace_profile",
    "get_pipeline_review",
    "get_campaign_report",
    "lookup_contact",
    "search_workspace",
    "list_campaigns",
  ];

  it("serves the full catalog by default", async () => {
    const { status, payload } = await list("https://mcp.example/mcp");
    expect(status).toBe(200);
    expect(names(payload)).toContain("deals");
    expect(names(payload)).not.toContain("search_operations");
    expect(names(payload).length).toBeGreaterThan(40);
  }, 20_000);

  it("serves the light catalog for ?catalog=light", async () => {
    const { status, payload } = await list("https://mcp.example/mcp?catalog=light");
    expect(status).toBe(200);
    expect(names(payload)).toEqual(LIGHT);
  }, 20_000);

  it("serves the light catalog for the X-MCP-Catalog header", async () => {
    const { payload } = await list("https://mcp.example/mcp", { "X-MCP-Catalog": "light" });
    expect(names(payload)).toEqual(LIGHT);
  }, 20_000);

  it("serves the full catalog for ?catalog=full", async () => {
    const { payload } = await list("https://mcp.example/mcp?catalog=full", { "X-MCP-Catalog": "light" });
    expect(names(payload)).toContain("deals");
  }, 20_000);

  it("answers an unknown catalog with a 400 that names the valid ones", async () => {
    const { status, payload } = await list("https://mcp.example/mcp?catalog=lite");
    expect(status).toBe(400);
    expect(payload.error.code).toBe(-32602);
    expect(payload.error.message).toContain("catalog=light");
  });
});
