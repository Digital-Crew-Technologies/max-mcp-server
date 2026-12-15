import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerClassificationTools } from "@/features/pilot-tools/classification/tools";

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
  registerClassificationTools(server);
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

describe("classification and ranking tools", () => {
  it("registers the fifteen tools, none of them admin-only", () => {
    expect(capture().map((t) => t.name).sort()).toEqual(
      [
        "classify_prospects",
        "decide_placement_suggestions",
        "get_classification_summary",
        "get_placement_settings",
        "list_deal_suggestions",
        "list_own_domains",
        "list_placement_suggestions",
        "list_prospect_rankings",
        "list_ranking_checks",
        "rank_prospects",
        "reject_deal_suggestions",
        "set_organizations_account_type",
        "set_prospects_relationship",
        "undo_placement_suggestions",
        "validate_deal_suggestion",
      ].sort(),
    );
  });

  it.each([
    ["get_classification_summary", "/api/v1/contact-classification/summary"],
    ["list_own_domains", "/api/v1/contact-classification/own-domains"],
    ["get_placement_settings", "/api/v1/contact-classification/placement"],
    ["list_ranking_checks", "/api/v1/prospect-ranking/checks"],
  ])("%s is a read-only GET of %s", async (name, path) => {
    expect(tool(name).config.annotations).toEqual({ readOnlyHint: true });
    const f = mockFetch({ data: [] });
    await tool(name).handler({ bearer_token: "t" });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe(path);
  });

  it("classify_prospects queues once: a retry could bill the same people twice", async () => {
    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("classify_prospects").handler({ bearer_token: "t", prospect_ids: [A] });
    expect(f).toHaveBeenCalledTimes(1);
    expect(url(f).pathname).toBe("/api/v1/contact-classification/classify");
    expect(body(f)).toEqual({ prospect_ids: [A] });
  });

  it("set_prospects_relationship sends ids and label, and never a group", async () => {
    const s = schema("set_prospects_relationship");
    expect(s.safeParse({ prospect_ids: [A], relationship: "client" }).success).toBe(true);
    expect(s.safeParse({ prospect_ids: [A], relationship: null }).success).toBe(true);
    expect(s.safeParse({ prospect_ids: [A] }).success).toBe(false);
    expect(s.safeParse({ prospect_ids: [A], relationship: "enemy" }).success).toBe(false);

    const f = mockFetch({ data: { updated: 1 } });
    await tool("set_prospects_relationship").handler({ bearer_token: "t", prospect_ids: [A], relationship: null });
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/contact-classification/relabel");
    expect(body(f)).toEqual({ prospect_ids: [A], relationship: null });
  });

  it("set_organizations_account_type POSTs to account-types", async () => {
    const f = mockFetch({ data: { updated: 2 } });
    await tool("set_organizations_account_type").handler({
      bearer_token: "t",
      organization_ids: [A, B],
      account_type: "customer",
    });
    expect(url(f).pathname).toBe("/api/v1/contact-classification/account-types");
    expect(body(f)).toEqual({ organization_ids: [A, B], account_type: "customer" });
  });

  it("list_placement_suggestions passes its filters as query params", async () => {
    const f = mockFetch({ data: [] });
    await tool("list_placement_suggestions").handler({ bearer_token: "t", status: "auto_applied", limit: 20 });
    expect(url(f).pathname).toBe("/api/v1/contact-classification/suggestions");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ status: "auto_applied", limit: "20" });
  });

  it("decide_placement_suggestions POSTs ids and the decision", async () => {
    const f = mockFetch({ data: { updated: 1, placed: 1 } });
    await tool("decide_placement_suggestions").handler({ bearer_token: "t", suggestion_ids: [A], decision: "accept" });
    expect(url(f).pathname).toBe("/api/v1/contact-classification/suggestions/decide");
    expect(body(f)).toEqual({ suggestion_ids: [A], decision: "accept" });
  });

  it("undo_placement_suggestions needs exactly one of suggestion_ids / since", async () => {
    const f = mockFetch({ data: { undone: 1, leftInPlace: 0 } });
    const none = await tool("undo_placement_suggestions").handler({ bearer_token: "t" });
    const both = await tool("undo_placement_suggestions").handler({
      bearer_token: "t",
      suggestion_ids: [A],
      since: "2026-12-01T00:00:00Z",
    });
    expect(none.isError).toBe(true);
    expect(both.isError).toBe(true);
    expect(f).not.toHaveBeenCalled();

    await tool("undo_placement_suggestions").handler({ bearer_token: "t", since: "2026-12-01T00:00:00Z" });
    expect(url(f).pathname).toBe("/api/v1/contact-classification/suggestions/undo");
    expect(body(f)).toEqual({ since: "2026-12-01T00:00:00Z" });
  });

  it("list_deal_suggestions is a read-only GET with its limit", async () => {
    expect(tool("list_deal_suggestions").config.annotations).toEqual({ readOnlyHint: true });
    expect(schema("list_deal_suggestions").safeParse({ limit: 201 }).success).toBe(false);
    const f = mockFetch({ data: [] });
    await tool("list_deal_suggestions").handler({ bearer_token: "t", limit: 10 });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe("/api/v1/contact-classification/deal-suggestions");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ limit: "10" });
  });

  it("validate_deal_suggestion POSTs one suggestion with the edits, and never retries", async () => {
    const t = tool("validate_deal_suggestion");
    expect(t.config.annotations).toEqual({ destructiveHint: true });
    expect(t.config.description).toContain("Accept only what the user asked to validate");
    const f = mockFetch({ error: "boom" }, { status: 503 });
    await t.handler({ bearer_token: "t", suggestion_id: A, edits: { amount: 1200, currency: "EUR" } });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/contact-classification/deal-suggestions/validate");
    expect(body(f)).toEqual({ suggestion_id: A, edits: { amount: 1200, currency: "EUR" } });
  });

  it("validate_deal_suggestion mirrors the upstream edit rules", () => {
    const s = schema("validate_deal_suggestion");
    expect(s.safeParse({ suggestion_id: A }).success).toBe(true);
    expect(s.safeParse({ suggestion_id: A, edits: { amount: null, close_date: "2027-01-31" } }).success).toBe(true);
    expect(s.safeParse({ suggestion_ids: [A] }).success).toBe(false);
    expect(s.safeParse({ suggestion_id: A, edits: { amount: 0 } }).success).toBe(false);
    expect(s.safeParse({ suggestion_id: A, edits: { currency: "euro" } }).success).toBe(false);
    expect(s.safeParse({ suggestion_id: A, edits: { close_date: "31/01/2027" } }).success).toBe(false);
    expect(s.safeParse({ suggestion_id: A, edits: { stage_id: "won" } }).success).toBe(false);
  });

  it("reject_deal_suggestions POSTs the ids", async () => {
    expect(tool("reject_deal_suggestions").config.annotations).toEqual({ destructiveHint: true });
    expect(schema("reject_deal_suggestions").safeParse({ suggestion_ids: [] }).success).toBe(false);
    const f = mockFetch({ data: { updated: 2 } });
    await tool("reject_deal_suggestions").handler({ bearer_token: "t", suggestion_ids: [A, B] });
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe("/api/v1/contact-classification/deal-suggestions/reject");
    expect(body(f)).toEqual({ suggestion_ids: [A, B] });
  });

  it("rank_prospects cannot ask for the admin-only scope 'all'", () => {
    const s = schema("rank_prospects");
    expect(s.safeParse({ scope: "all" }).success).toBe(false);
    expect(s.safeParse({ scope: "replied", limit: 100 }).success).toBe(true);
  });

  it("rank_prospects sends one body shape and never retries", async () => {
    const f = mockFetch({ data: { queued: 1 } }, { status: 202 });
    const none = await tool("rank_prospects").handler({ bearer_token: "t" });
    expect(none.isError).toBe(true);
    expect(f).not.toHaveBeenCalled();

    await tool("rank_prospects").handler({ bearer_token: "t", prospect_ids: [A], limit: 10 });
    expect(url(f).pathname).toBe("/api/v1/prospect-ranking/rank");
    expect(body(f)).toEqual({ prospect_ids: [A] });

    const g = mockFetch({ error: "boom" }, { status: 503 });
    await tool("rank_prospects").handler({ bearer_token: "t", scope: "replied", limit: 10 });
    expect(g).toHaveBeenCalledTimes(1);
    expect(body(g)).toEqual({ scope: "replied", limit: 10 });
  });

  it("list_prospect_rankings filters by tier or one prospect", async () => {
    const f = mockFetch({ data: [] });
    await tool("list_prospect_rankings").handler({ bearer_token: "t", tier: "hot", pageSize: 5 });
    expect(url(f).pathname).toBe("/api/v1/prospect-ranking/rankings");
    expect(Object.fromEntries(url(f).searchParams)).toEqual({ tier: "hot", pageSize: "5" });
  });
});
