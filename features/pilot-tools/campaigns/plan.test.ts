import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerCampaignPlanTools } from "@/features/pilot-tools/campaigns/plan";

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
  registerCampaignPlanTools(server);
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

const TOUCH = { move: "opener", label: "Intro", prompt: "Open with the reason we are writing now." };
const PLAN = {
  campaign_name: "Q1 CFOs",
  strategy: { audience: "CFOs at SaaS scale-ups", offer: "A 20-minute benchmark call" },
  shape: "email_only",
  email: [TOUCH],
};

describe("campaign plan, links and step tools", () => {
  it("registers the nine tools", () => {
    expect(capture().map((t) => t.name).sort()).toEqual(
      [
        "create_campaign_follow_ons",
        "create_campaign_link",
        "delete_campaign_link",
        "get_campaign_plan",
        "get_campaign_step",
        "list_campaign_links",
        "list_campaign_step_history",
        "list_campaign_step_queue",
        "save_campaign_plan",
      ].sort(),
    );
  });

  it("get_campaign_plan GETs /campaigns/:id/plan", async () => {
    const f = mockFetch({ data: { plan: null } });
    await tool("get_campaign_plan").handler({ bearer_token: "t", id: A });
    expect(method(f)).toBe("GET");
    expect(url(f).pathname).toBe(`/api/v1/campaigns/${A}/plan`);
  });

  it("save_campaign_plan PUTs the plan wrapped in {blueprint}", async () => {
    const f = mockFetch({ data: { saved_at: "now", stored: true } });
    await tool("save_campaign_plan").handler({ bearer_token: "t", id: A, blueprint: PLAN });
    expect(method(f)).toBe("PUT");
    expect(url(f).pathname).toBe(`/api/v1/campaigns/${A}/plan`);
    expect(body(f)).toEqual({ blueprint: PLAN });
  });

  it("save_campaign_plan enforces the plan limits the API enforces", () => {
    const s = schema("save_campaign_plan");
    expect(s.safeParse({ id: A, blueprint: PLAN }).success).toBe(true);
    expect(s.safeParse({ id: A, blueprint: { ...PLAN, shape: "sms_only" } }).success).toBe(false);
    expect(
      s.safeParse({ id: A, blueprint: { ...PLAN, email: [{ ...TOUCH, prompt: "too short" }] } }).success,
    ).toBe(false);
    expect(
      s.safeParse({ id: A, blueprint: { ...PLAN, email: Array(5).fill(TOUCH) } }).success,
    ).toBe(false);
  });

  it("create_campaign_follow_ons POSTs once and says it switches on automations", async () => {
    expect(String(tool("create_campaign_follow_ons").config.description)).toContain("SWITCHES ON");
    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("create_campaign_follow_ons").handler({ bearer_token: "t", id: A, scenarios: ["no_reply"] });
    expect(f).toHaveBeenCalledTimes(1);
    expect(method(f)).toBe("POST");
    expect(url(f).pathname).toBe(`/api/v1/campaigns/${A}/follow-ons`);
    expect(body(f)).toEqual({ scenarios: ["no_reply"] });
  });

  it("create_campaign_link accepts only the automated scenarios", async () => {
    const s = schema("create_campaign_link");
    const ok = { id: A, scenario: "bounced", to_campaign_id: B, after_days: 3 };
    expect(s.safeParse(ok).success).toBe(true);
    expect(s.safeParse({ ...ok, scenario: "meeting_booked" }).success).toBe(false);
    expect(s.safeParse({ ...ok, after_days: 91 }).success).toBe(false);

    const f = mockFetch({ error: "already linked" }, { status: 409 });
    const res = await tool("create_campaign_link").handler({ bearer_token: "t", ...ok });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("409");
    expect(f).toHaveBeenCalledTimes(1);
    expect(url(f).pathname).toBe(`/api/v1/campaigns/${A}/links`);
    expect(body(f)).toEqual({ scenario: "bounced", to_campaign_id: B, after_days: 3 });
  });

  it("delete_campaign_link DELETEs the link by its automation id and is destructive", async () => {
    expect(tool("delete_campaign_link").config.annotations).toEqual({ destructiveHint: true });
    const f = mockFetch({ data: { deleted: true } });
    await tool("delete_campaign_link").handler({ bearer_token: "t", id: A, link_id: B });
    expect(method(f)).toBe("DELETE");
    expect(url(f).pathname).toBe(`/api/v1/campaigns/${A}/links/${B}`);
  });

  it("step tools encode the node id and keep ids out of the query", async () => {
    const f = mockFetch({ node_id: "n/1" });
    await tool("get_campaign_step").handler({ bearer_token: "t", id: A, node_id: "n/1" });
    expect(url(f).pathname).toBe(`/api/v1/campaigns/${A}/steps/n%2F1`);

    const g = mockFetch({ data: [] });
    await tool("list_campaign_step_queue").handler({
      bearer_token: "t",
      id: A,
      node_id: "n1",
      filter: "sender_capacity",
      pageSize: 10,
    });
    expect(url(g).pathname).toBe(`/api/v1/campaigns/${A}/steps/n1/queue`);
    expect(Object.fromEntries(url(g).searchParams)).toEqual({ filter: "sender_capacity", pageSize: "10" });

    const h = mockFetch({ data: [] });
    await tool("list_campaign_step_history").handler({ bearer_token: "t", id: A, node_id: "n1", status: "failed" });
    expect(url(h).pathname).toBe(`/api/v1/campaigns/${A}/steps/n1/history`);
    expect(Object.fromEntries(url(h).searchParams)).toEqual({ status: "failed" });
  });
});
