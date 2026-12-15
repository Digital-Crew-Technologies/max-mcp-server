import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { registerPipelineReviewTools } from "@/features/pilot-tools/deals/pipeline-review";
import { registerDealTools } from "@/features/pilot-tools/deals/tools";
import { registerAsGroup } from "@/features/pilot-tools/mcp/group-adapter";
import { COMPOSITE_CHAR_BUDGET } from "@/features/pilot-tools/composite";
import {
  calledMethods,
  calledUrls,
  capture,
  fail,
  isReadName,
  routeFetch,
} from "@/test/helpers/composite";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const PIPE = "33333333-3333-4333-8333-333333333333";
const S_NEW = "22222222-2222-4222-8222-000000000001";
const S_NEGO = "22222222-2222-4222-8222-000000000002";
const S_WON = "22222222-2222-4222-8222-000000000003";
const S_LOST = "22222222-2222-4222-8222-000000000004";
const OWNER = "55555555-5555-4555-8555-555555555555";
const P1 = "66666666-6666-4666-8666-000000000001";
const P2 = "66666666-6666-4666-8666-000000000002";
const D_STALE = "11111111-1111-4111-8111-000000000001";
const D_OK = "11111111-1111-4111-8111-000000000002";

const pipelines = {
  data: [
    {
      id: PIPE,
      name: "Sales pipeline",
      is_default: true,
      is_archived: false,
      stages: [
        { id: S_WON, label: "Won", type: "won", position: 2, win_probability: 100 },
        { id: S_NEW, label: "New", type: "open", position: 0, win_probability: 10 },
        { id: S_NEGO, label: "Negotiation", type: "open", position: 1, win_probability: 60 },
        { id: S_LOST, label: "Lost", type: "lost", position: 3, win_probability: 0 },
      ],
    },
    { id: "archived", name: "Old", is_archived: true, stages: [] },
  ],
};

const totals = {
  data: {
    [S_NEW]: { count: 6, sums: [{ currency: "EUR", amount: 60000, weighted: 6000 }] },
    [S_NEGO]: { count: 2, sums: [{ currency: "EUR", amount: 40000, weighted: 24000 }] },
    [S_WON]: { count: 3, sums: [{ currency: "EUR", amount: 30000, weighted: 30000 }] },
    [S_LOST]: { count: 1, sums: [{ currency: "EUR", amount: 5000, weighted: 0 }] },
  },
};

const deals = {
  count: 2,
  page: 1,
  pageSize: 100,
  data: [
    {
      id: D_STALE,
      name: "Acme renewal",
      pipeline_id: PIPE,
      stage_id: S_NEGO,
      amount: 40000,
      currency: "EUR",
      close_date: "2026-11-30",
      owner_id: null,
      updated_at: daysAgo(40),
      organization: { id: "o1", name: "Acme", primary_domain: "acme.com" },
      prospects: [
        { prospect_id: P1, is_primary: true, prospect: { id: P1, full_name: "Marie Dupont" } },
      ],
    },
    {
      id: D_OK,
      name: "Globex pilot",
      pipeline_id: PIPE,
      stage_id: S_NEW,
      amount: 10000,
      currency: "EUR",
      close_date: "2027-02-01",
      owner_id: OWNER,
      updated_at: daysAgo(2),
      organization: null,
      prospects: [{ prospect_id: P2, is_primary: true, prospect: { id: P2, full_name: "Bob Lee" } }],
    },
  ],
};

const tasks = {
  data: [
    // Overdue, tied to the healthy deal through its contact.
    { id: "t-overdue", title: "Send proposal", status: "approved", priority: "high", dueAt: daysAgo(3), prospectId: P2, assigneeUserId: OWNER },
    // Due today, tied directly through dealId.
    { id: "t-today", title: "Call back", status: "in_progress", priority: "medium", dueAt: "2026-12-15T16:00:00Z", dealId: D_OK, assigneeUserId: null, assigneeAgent: "max" },
    // Future: gives the deal a next step but is not due.
    { id: "t-later", title: "Follow up", status: "approved", dueAt: "2026-12-20T09:00:00Z", dealId: D_OK },
    // Not tied to any open deal.
    { id: "t-other", title: "Unrelated", status: "approved", dueAt: daysAgo(9), prospectId: "someone-else" },
  ],
  nextCursor: null,
};

const canvas = {
  data: {
    pipelines: [
      {
        id: "pp1",
        name: "Outbound",
        is_default: true,
        is_archived: false,
        prospect_count: 50,
        stages: [
          { id: "ps2", label: "Replied", type: "replied", position: 1, prospect_count: 10 },
          { id: "ps1", label: "Contacted", type: "contacted", position: 0, prospect_count: 40 },
        ],
      },
    ],
  },
};

const members = { data: [{ id: "m1", user_id: OWNER, name: "Dana Owner", email: "dana@x.test" }] };

function happyRoutes(overrides: Record<string, unknown> = {}) {
  const r: Record<string, unknown> = {
    "/api/v1/deals/pipelines": pipelines,
    "/api/v1/deals/board-totals": totals,
    "/api/v1/deals": deals,
    "/api/v1/tasks": tasks,
    "/api/v1/pipeline/canvas": canvas,
    "/api/v1/workspace/members": members,
    ...overrides,
  };
  return routeFetch(Object.entries(r).map(([k, v]) => [k, v] as [string, unknown]));
}

function review() {
  return capture(registerPipelineReviewTools)[0]!;
}

async function run(input: Record<string, unknown> = {}) {
  const res = await review().handler({ bearer_token: "t", ...input });
  return { res, body: res.isError ? null : JSON.parse(res.content[0]!.text) };
}

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("get_pipeline_review registration", () => {
  it("is one read-only operation whose name the Max chat policy reads as a read", () => {
    const tools = capture(registerPipelineReviewTools);
    expect(tools.map((t) => t.name)).toEqual(["get_pipeline_review"]);
    expect(isReadName("get_pipeline_review")).toBe(true);
    expect((tools[0]!.config.annotations as Record<string, boolean>).readOnlyHint).toBe(true);
    expect(String(tools[0]!.config.description)).toMatch(/instead of calling list_deal_pipelines/);
  });

  it("joins the deals group as an action, without adding a tool", async () => {
    const grouped = capture((s) =>
      registerAsGroup(s, "deals", "blurb", (r) => {
        registerPipelineReviewTools(r);
        registerDealTools(r);
      }),
    );
    expect(grouped).toHaveLength(1);
    happyRoutes();
    const res = await grouped[0]!.handler({ action: "get_pipeline_review", bearer_token: "t" });
    expect(res.isError).toBeUndefined();
    const bad = await grouped[0]!.handler({
      action: "get_pipeline_review",
      bearer_token: "t",
      stale_days: 0,
    });
    expect(bad.isError).toBe(true);
  });
});

describe("get_pipeline_review", () => {
  it("only issues GET requests, against routes the repositories already use", async () => {
    const f = happyRoutes();
    await run();
    expect(new Set(calledMethods(f))).toEqual(new Set(["GET"]));
    expect(new Set(calledUrls(f).map((u) => u.pathname))).toEqual(
      new Set([
        "/api/v1/deals/pipelines",
        "/api/v1/deals/board-totals",
        "/api/v1/deals",
        "/api/v1/tasks",
        "/api/v1/pipeline/canvas",
        "/api/v1/workspace/members",
      ]),
    );
    const dealsUrl = calledUrls(f).find((u) => u.pathname === "/api/v1/deals")!;
    expect(dealsUrl.searchParams.get("status")).toBe("open");
    expect(dealsUrl.searchParams.get("sortBy")).toBe("updated_at");
    expect(dealsUrl.searchParams.get("sortOrder")).toBe("asc");
    const tasksUrl = calledUrls(f).find((u) => u.pathname === "/api/v1/tasks")!;
    expect(tasksUrl.searchParams.getAll("status")).toEqual(["approved", "in_progress"]);
  });

  it("returns stage-by-stage counts and amounts, in board order, skipping archived pipelines", async () => {
    happyRoutes();
    const { body } = await run();
    expect(body.deal_pipelines).toHaveLength(1);
    const p = body.deal_pipelines[0];
    expect(p.pipeline_id).toBe(PIPE);
    expect(p.stages.map((s: { label: string }) => s.label)).toEqual(["New", "Negotiation", "Won", "Lost"]);
    expect(p.stages[1]).toMatchObject({
      stage_id: S_NEGO,
      count: 2,
      amounts: [{ currency: "EUR", amount: 40000, weighted: 24000 }],
    });
    expect(p.open).toEqual({ count: 8, amounts: [{ currency: "EUR", amount: 100000, weighted: 30000 }] });
    expect(p.won.count).toBe(3);
    expect(p.lost.count).toBe(1);
    expect(p.win_rate_pct).toBe(75);
    // Snapshot funnel: New = 6 + 2 + 3 won, Negotiation = 2 + 3 won.
    expect(p.stages[0].at_or_beyond).toBe(11);
    expect(p.stages[1].at_or_beyond).toBe(5);
    expect(p.stages[1].snapshot_conversion_pct).toBe(45.5);
    expect(body.totals).toMatchObject({ open_deals: 2, won_deals: 3, lost_deals: 1, win_rate_pct: 75 });
  });

  it("flags stale, no-next-step, past-close-date and unowned deals with the ids to act on", async () => {
    happyRoutes();
    const { body } = await run();
    expect(body.totals.flagged).toEqual({ stale: 1, no_next_step: 1, past_close_date: 1, no_owner: 1 });
    expect(body.deals_needing_attention.total).toBe(1);
    expect(body.deals_needing_attention.deals[0]).toMatchObject({
      deal_id: D_STALE,
      stage_id: S_NEGO,
      stage: "Negotiation",
      pipeline_id: PIPE,
      amount: 40000,
      days_since_update: 40,
      primary_prospect_id: P1,
      primary_contact: "Marie Dupont",
      organization: "Acme",
      flags: ["stale", "no_next_step", "past_close_date", "no_owner"],
    });
  });

  it("lists overdue and due-today tasks tied to open deals, by deal id or by contact", async () => {
    happyRoutes();
    const { body } = await run();
    const t = body.tasks_on_open_deals;
    expect(t).toMatchObject({ overdue: 1, due_today: 1, shown: 2 });
    expect(t.tasks.map((x: { task_id: string }) => x.task_id)).toEqual(["t-overdue", "t-today"]);
    expect(t.tasks[0]).toMatchObject({ deal_id: D_OK, days_overdue: 3, assignee: "Dana Owner", prospect_id: P2 });
    expect(t.tasks[1]).toMatchObject({ days_overdue: 0, assignee: "max" });
  });

  it("uses the caller's time zone to decide what is due today", async () => {
    happyRoutes({
      "/api/v1/tasks": {
        data: [{ id: "t-edge", title: "x", status: "approved", dueAt: "2026-12-15T23:30:00Z", dealId: D_OK }],
      },
    });
    // 23:30 UTC on the 15th is already the 16th in Paris — not due "today" there
    // … but "today" in Paris at 12:00 UTC is still the 15th, so it is tomorrow.
    const paris = await run({ timezone: "Europe/Paris" });
    expect(paris.body.tasks_on_open_deals).toMatchObject({ overdue: 0, due_today: 0 });
    const utc = await run();
    expect(utc.body.tasks_on_open_deals).toMatchObject({ overdue: 0, due_today: 1 });
  });

  it("returns prospect pipelines with people per stage, in board order", async () => {
    happyRoutes();
    const { body } = await run();
    expect(body.prospect_pipelines).toEqual([
      {
        pipeline_id: "pp1",
        name: "Outbound",
        is_default: true,
        prospect_count: 50,
        stages: [
          { stage_id: "ps1", label: "Contacted", type: "contacted", count: 40 },
          { stage_id: "ps2", label: "Replied", type: "replied", count: 10 },
        ],
      },
    ]);
    const skipped = await run({ include_prospect_pipelines: false });
    expect(skipped.body.prospect_pipelines).toBeNull();
  });

  it("passes pipeline_id and owner_id through to the reads", async () => {
    const f = happyRoutes();
    await run({ pipeline_id: PIPE, owner_id: OWNER });
    const urls = calledUrls(f);
    const dealsUrl = urls.find((u) => u.pathname === "/api/v1/deals")!;
    expect(dealsUrl.searchParams.get("pipeline_id")).toBe(PIPE);
    expect(dealsUrl.searchParams.get("owner_id")).toBe(OWNER);
    const totalsUrl = urls.find((u) => u.pathname === "/api/v1/deals/board-totals")!;
    expect(totalsUrl.searchParams.get("pipeline_id")).toBe(PIPE);
    expect(totalsUrl.searchParams.get("owner_id")).toBe(OWNER);
  });

  it("keeps going when a section fails, and reports the section", async () => {
    happyRoutes({
      "/api/v1/tasks": fail(403, { error: "Forbidden" }),
      "/api/v1/pipeline/canvas": fail(403, { error: "Forbidden" }),
      "/api/v1/workspace/members": fail(403, { error: "Forbidden" }),
    });
    const { res, body } = await run();
    expect(res.isError).toBeUndefined();
    expect(body.errors.map((e: { section: string }) => e.section).sort()).toEqual([
      "members",
      "prospect_pipelines",
      "tasks",
    ]);
    expect(body.deal_pipelines).toHaveLength(1);
    expect(body.tasks_on_open_deals).toBeNull();
    expect(body.prospect_pipelines).toBeNull();
    // Without tasks, "no next step" cannot be known — it must not be claimed.
    expect(body.deals_needing_attention.deals[0].flags).not.toContain("no_next_step");
    expect(body.deals_needing_attention.deals[0].owner).toBeNull();
  });

  it("is an error only when nothing at all could be read", async () => {
    routeFetch([[() => true, fail(403, { error: "Forbidden" })]]);
    const { res } = await run();
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toMatch(/no section could be read/);
  });

  it("reads further pages of open deals and says when it stopped early", async () => {
    const page = (n: number) => ({
      count: 450,
      data: Array.from({ length: 100 }, (_, i) => ({
        id: `d-${n}-${i}`,
        name: `Deal ${n}-${i}`,
        pipeline_id: PIPE,
        stage_id: S_NEW,
        amount: i,
        currency: "EUR",
        owner_id: OWNER,
        updated_at: daysAgo(30),
        prospects: [],
      })),
    });
    const g = routeFetch([
      ["/api/v1/deals/pipelines", pipelines],
      ["/api/v1/deals/board-totals", totals],
      ["/api/v1/deals", (u: URL) => page(Number(u.searchParams.get("page")))],
      ["/api/v1/tasks", tasks],
      ["/api/v1/pipeline/canvas", canvas],
      ["/api/v1/workspace/members", members],
    ]);
    const { res, body } = await run({ max_deals: 25 });
    const pages = calledUrls(g)
      .filter((u) => u.pathname === "/api/v1/deals")
      .map((u) => u.searchParams.get("page"))
      .sort();
    expect(pages).toEqual(["1", "2", "3"]);
    expect(body.totals).toMatchObject({ open_deals: 450, open_deals_scanned: 300 });
    expect(body.deals_needing_attention.total).toBe(300);
    expect(body.deals_needing_attention.deals.length).toBeLessThanOrEqual(25);
    expect(body.notes.join(" ")).toMatch(/300 of 450 open deals were scanned/);
    expect(res.content[0]!.text.length).toBeLessThanOrEqual(COMPOSITE_CHAR_BUDGET);
  });

  it("stays inside the response budget on a very large workspace", async () => {
    const manyStages = Array.from({ length: 24 }, (_, i) => ({
      id: `stage-${i}`,
      label: `Stage number ${i} with a long label`,
      type: i === 22 ? "won" : i === 23 ? "lost" : "open",
      position: i,
    }));
    const bigPipelines = {
      data: Array.from({ length: 10 }, (_, p) => ({
        id: `pipe-${p}`,
        name: `Pipeline ${p}`,
        is_default: p === 0,
        is_archived: false,
        stages: manyStages.map((s) => ({ ...s, id: `${s.id}-${p}` })),
      })),
    };
    routeFetch([
      ["/api/v1/deals/pipelines", bigPipelines],
      [
        "/api/v1/deals/board-totals",
        (u: URL) => {
          const p = u.searchParams.get("pipeline_id")!.split("-")[1];
          return {
            data: Object.fromEntries(
              manyStages.map((s, i) => [
                `${s.id}-${p}`,
                { count: i + 1, sums: [{ currency: "EUR", amount: 1000 * (i + 1), weighted: 100 }, { currency: "USD", amount: 500, weighted: 50 }] },
              ]),
            ),
          };
        },
      ],
      ["/api/v1/deals", deals],
      ["/api/v1/tasks", tasks],
      ["/api/v1/pipeline/canvas", canvas],
      ["/api/v1/workspace/members", members],
    ]);
    const { res, body } = await run();
    expect(res.content[0]!.text.length).toBeLessThanOrEqual(COMPOSITE_CHAR_BUDGET);
    // Totals survive the cut, and the cut is announced.
    expect(body.deal_pipelines).toHaveLength(10);
    expect(body.deal_pipelines[0].open.count).toBeGreaterThan(0);
    expect(body.notes.join(" ")).toMatch(/left out to fit the response/);
  });

  it("returns an error envelope when no token is available", async () => {
    delete process.env.ALLOW_ENV_TOKEN_FALLBACK;
    const res = await review().handler({});
    expect(res.isError).toBe(true);
  });
});
