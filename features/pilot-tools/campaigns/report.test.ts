import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { registerCampaignReportTools } from "@/features/pilot-tools/campaigns/report";
import { registerCampaignTools } from "@/features/pilot-tools/campaigns/tools";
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

const C1 = "11111111-1111-4111-8111-000000000001";
const C2 = "11111111-1111-4111-8111-000000000002";
const C3 = "11111111-1111-4111-8111-000000000003";

const zeroLinkedin = { invitations_sent: 0, invitations_connected: 0, messages_sent: 0, messages_replied: 0, inmail_sent: 0, inmail_replied: 0 };

const overview = {
  period: { from: null, to: null },
  totals: {
    execution: { total: 500, completed: 300, failed: 10 },
    email: { sent: 1200, opened: 600, clicked: 60, replied: 90, bounced: 24 },
    linkedin: { ...zeroLinkedin, invitations_sent: 200, invitations_connected: 80, messages_sent: 100, messages_replied: 25 },
    whatsapp: { messages_sent: 0, messages_replied: 0, messages_read: 0 },
    meetings: { booked: 12, upcoming: 3, completed: 8, cancelled: 1, no_show: 0 },
  },
  by_campaign: [
    {
      campaign_id: C1, name: "Q4 CFO outreach", status: "active",
      email: { sent: 1000, opened: 550, clicked: 50, replied: 80, bounced: 20 },
      linkedin: zeroLinkedin, whatsapp: { messages_sent: 0 }, meetings_booked: 10,
    },
    {
      campaign_id: C2, name: "LinkedIn founders", status: "paused",
      email: { sent: 200, opened: 50, clicked: 10, replied: 10, bounced: 4 },
      linkedin: { ...zeroLinkedin, invitations_sent: 200, invitations_connected: 80, messages_sent: 100, messages_replied: 25 },
      whatsapp: { messages_sent: 0 }, meetings_booked: 2,
    },
    {
      campaign_id: C3, name: "Draft never launched", status: "draft",
      email: { sent: 0, opened: 0, clicked: 0, replied: 0, bounced: 0 },
      linkedin: zeroLinkedin, whatsapp: { messages_sent: 0 }, meetings_booked: 0,
    },
  ],
};

const list = {
  count: 3, page: 1, pageSize: 100,
  data: [
    { id: C1, name: "Q4 CFO outreach", status: "active", started_at: "2026-10-01T08:00:00Z", enrolled: 400 },
    { id: C2, name: "LinkedIn founders", status: "paused", started_at: "2026-11-01T08:00:00Z", enrolled: 150 },
    { id: C3, name: "Draft never launched", status: "draft", started_at: null, enrolled: 0 },
  ],
};

const abTests = {
  campaign_id: C1,
  tests: [
    {
      node_id: "node-1", step_label: "Intro email", verdict: { state: "winner" },
      variants: [
        { variant_id: "a", name: "A", subject: "Quick question", counts: { sent: 500 }, open_rate: 60, reply_rate: 10 },
        { variant_id: "b", name: "B", subject: "Your Q4 close", counts: { sent: 500 }, open_rate: 50, reply_rate: 6 },
        { variant_id: "c", name: "C", subject: "Unsent", counts: { sent: 0 }, open_rate: 0, reply_rate: 0 },
      ],
    },
  ],
};

function routes(overrides: Record<string, unknown> = {}) {
  const r: Record<string, unknown> = {
    "/api/v1/analytics/overview": overview,
    "/api/v1/campaigns": list,
    [`/api/v1/campaigns/${C1}/ab-tests`]: abTests,
    [`/api/v1/campaigns/${C2}/ab-tests`]: { campaign_id: C2, tests: [] },
    ...overrides,
  };
  return routeFetch(Object.entries(r).map(([k, v]) => [k, v] as [string, unknown]));
}

const report = () => capture(registerCampaignReportTools)[0]!;

async function run(input: Record<string, unknown> = {}) {
  const res = await report().handler({ bearer_token: "t", ...input });
  return { res, body: res.isError ? null : JSON.parse(res.content[0]!.text) };
}

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("get_campaign_report registration", () => {
  it("is one read-only operation whose name the Max chat policy reads as a read", () => {
    const tools = capture(registerCampaignReportTools);
    expect(tools.map((t) => t.name)).toEqual(["get_campaign_report"]);
    expect(isReadName("get_campaign_report")).toBe(true);
    expect((tools[0]!.config.annotations as Record<string, boolean>).readOnlyHint).toBe(true);
    expect(String(tools[0]!.config.description)).toMatch(/instead of calling list_campaigns/);
  });

  it("joins the campaigns group as an action, without adding a tool", async () => {
    const grouped = capture((s) =>
      registerAsGroup(s, "campaigns", "blurb", (r) => {
        registerCampaignReportTools(r);
        registerCampaignTools(r);
      }),
    );
    expect(grouped).toHaveLength(1);
    routes();
    const ok = await grouped[0]!.handler({ action: "get_campaign_report", bearer_token: "t" });
    expect(ok.isError).toBeUndefined();
    const bad = await grouped[0]!.handler({
      action: "get_campaign_report",
      bearer_token: "t",
      max_campaigns: 99,
    });
    expect(bad.isError).toBe(true);
  });
});

describe("get_campaign_report", () => {
  it("only issues GET requests and forwards the period and campaign filter", async () => {
    const f = routes();
    await run({ from: "2026-11-01", to: "2026-11-30", campaign_ids: [C1, C2] });
    expect(new Set(calledMethods(f))).toEqual(new Set(["GET"]));
    const o = calledUrls(f).find((u) => u.pathname === "/api/v1/analytics/overview")!;
    expect(o.searchParams.get("from")).toBe("2026-11-01");
    expect(o.searchParams.get("to")).toBe("2026-11-30");
    expect(o.searchParams.getAll("campaign_ids")).toEqual([C1, C2]);
  });

  it("returns workspace totals with derived rates and a labelled delivered estimate", async () => {
    routes();
    const { body } = await run();
    expect(body.totals.email).toEqual({
      sent: 1200, delivered_est: 1176, opened: 600, clicked: 60, replied: 90, bounced: 24,
      open_rate_pct: 50, reply_rate_pct: 7.5, bounce_rate_pct: 2,
    });
    expect(body.totals.linkedin).toMatchObject({
      invitations_sent: 200, connected: 80, messages_sent: 100, replied: 25,
      connection_rate_pct: 40, reply_rate_pct: 25,
    });
    expect(body.totals.whatsapp).toBeUndefined();
    expect(body.totals.meetings.booked).toBe(12);
    expect(body.period.basis).toMatch(/Since each campaign's launch/);
  });

  it("lists campaigns busiest first, with launch date, meetings and only the channels they use", async () => {
    routes();
    const { body } = await run();
    expect(body).toMatchObject({ campaigns_total: 3, campaigns_with_activity: 2, campaigns_shown: 2 });
    expect(body.campaigns.map((c: { campaign_id: string }) => c.campaign_id)).toEqual([C1, C2]);
    expect(body.campaigns[0]).toMatchObject({
      name: "Q4 CFO outreach", status: "active", started_at: "2026-10-01T08:00:00Z",
      enrolled: 400, meetings_booked: 10,
    });
    expect(body.campaigns[0].email.reply_rate_pct).toBe(8);
    expect(body.campaigns[0].linkedin).toBeUndefined();
    expect(body.campaigns[1].linkedin.reply_rate_pct).toBe(25);
    expect(body.notes.join(" ")).toMatch(/1 campaign\(s\) with no activity/);
  });

  it("names the best and worst campaign by reply rate", async () => {
    routes();
    const { body } = await run();
    expect(body.best_campaign).toMatchObject({ campaign_id: C1, channel: "email", reply_rate_pct: 8 });
    expect(body.worst_campaign).toMatchObject({ campaign_id: C2, channel: "email", reply_rate_pct: 5 });
  });

  it("gives the best and worst message of each A/B-tested step", async () => {
    routes();
    const { body } = await run();
    expect(body.campaigns[0].ab_tested_steps).toEqual([
      {
        node_id: "node-1", step: "Intro email", verdict: "winner",
        best: { variant_id: "a", name: "A", subject: "Quick question", sent: 500, open_rate_pct: 60, reply_rate_pct: 10 },
        worst: { variant_id: "b", name: "B", subject: "Your Q4 close", sent: 500, open_rate_pct: 50, reply_rate_pct: 6 },
      },
    ]);
    expect(body.campaigns[1].ab_tested_steps).toBeUndefined();
  });

  it("skips the A/B reads when include_messages is false", async () => {
    const f = routes();
    const { body } = await run({ include_messages: false });
    expect(calledUrls(f).some((u) => u.pathname.endsWith("/ab-tests"))).toBe(false);
    expect(body.campaigns[0].ab_tested_steps).toBeUndefined();
  });

  it("states what the API cannot serve instead of inventing it", async () => {
    routes();
    const { body } = await run();
    const text = body.not_available.join(" ");
    expect(text).toMatch(/delivered/);
    expect(text).toMatch(/positive \/ interested replies/);
    expect(JSON.stringify(body.campaigns)).not.toMatch(/positive|interested/);
  });

  it("says the period basis when a period is requested", async () => {
    routes();
    const { body } = await run({ from: "2026-11-01" });
    expect(body.period).toMatchObject({ from: "2026-11-01", to: null });
    expect(body.period.basis).toMatch(/inside the period/);
  });

  it("falls back to per-campaign stats when the overview cannot be read", async () => {
    const stats = (sent: number, replied: number) => ({
      execution: { total: 10 },
      email: { sent, opened: sent / 2, clicked: 0, replied, bounced: 0 },
      linkedin: { invitations_sent: 0, messages_sent: 0 },
      whatsapp: { messages_sent: 0 },
    });
    const f = routes({
      "/api/v1/analytics/overview": fail(403, { error: "Forbidden" }),
      [`/api/v1/campaigns/${C1}/stats`]: stats(100, 10),
      [`/api/v1/campaigns/${C2}/stats`]: stats(50, 1),
      [`/api/v1/campaigns/${C3}/stats`]: fail(403, { error: "Forbidden" }),
    });
    const { res, body } = await run({ from: "2026-11-01" });
    expect(res.isError).toBeUndefined();
    expect(calledUrls(f).filter((u) => u.pathname.endsWith("/stats"))).toHaveLength(3);
    expect(body.errors.map((e: { section: string }) => e.section)).toEqual([
      "analytics_overview",
      `campaign_stats.${C3}`,
    ]);
    expect(body.totals.email).toMatchObject({ sent: 150, replied: 11 });
    expect(body.totals.scope).toMatch(/not the whole workspace/);
    expect(body.campaigns[0].meetings_booked).toBeUndefined();
    expect(body.notes.join(" ")).toMatch(/requested period was NOT applied/);
  });

  it("reports Instagram DM volume per campaign and in the totals", async () => {
    const C4 = "11111111-1111-4111-8111-000000000004";
    routes({
      "/api/v1/analytics/overview": {
        ...overview,
        totals: { ...overview.totals, instagram: { messages_sent: 40, messages_read: 30, messages_replied: 8 } },
        by_campaign: [
          ...overview.by_campaign,
          {
            campaign_id: C4, name: "Instagram creators", status: "active",
            email: { sent: 0 }, linkedin: zeroLinkedin, whatsapp: { messages_sent: 0 },
            instagram: { messages_sent: 40, messages_read: 30, messages_replied: 8 }, meetings_booked: 1,
          },
        ],
      },
    });
    const { body } = await run();
    expect(body.totals.instagram).toEqual({ sent: 40, read: 30, replied: 8, reply_rate_pct: 20 });
    const row = body.campaigns.find((c: { campaign_id: string }) => c.campaign_id === C4);
    expect(row).toMatchObject({ volume: 40, instagram: { sent: 40, read: 30, replied: 8, reply_rate_pct: 20 } });
    expect(body.campaigns_with_activity).toBe(3);
    // A campaign that sends no Instagram DM carries no instagram block.
    expect(body.campaigns.find((c: { campaign_id: string }) => c.campaign_id === C1).instagram).toBeUndefined();
  });

  it("sums Instagram in the per-campaign stats fallback", async () => {
    const stats = (ig: number) => ({
      email: { sent: 0 },
      linkedin: { invitations_sent: 0, messages_sent: 0 },
      whatsapp: { messages_sent: 0 },
      instagram: { messages_sent: ig, messages_read: ig / 2, messages_replied: ig / 10 },
    });
    routes({
      "/api/v1/analytics/overview": fail(403, { error: "Forbidden" }),
      [`/api/v1/campaigns/${C1}/stats`]: stats(20),
      [`/api/v1/campaigns/${C2}/stats`]: stats(10),
      [`/api/v1/campaigns/${C3}/stats`]: stats(0),
    });
    const { body } = await run();
    expect(body.totals.instagram).toEqual({ sent: 30, read: 15, replied: 3, reply_rate_pct: 10 });
    expect(body.campaigns.map((c: { volume: number }) => c.volume)).toEqual([20, 10]);
  });

  it("still reports when the campaign list fails, without launch dates", async () => {
    routes({ "/api/v1/campaigns": fail(403, { error: "Forbidden" }) });
    const { res, body } = await run();
    expect(res.isError).toBeUndefined();
    expect(body.errors[0].section).toBe("campaign_list");
    expect(body.campaigns[0]).toMatchObject({ campaign_id: C1, started_at: null, enrolled: null });
  });

  it("is an error only when neither source could be read", async () => {
    routeFetch([[() => true, fail(403, { error: "Forbidden" })]]);
    const { res } = await run();
    expect(res.isError).toBe(true);
  });

  it("caps the campaign list, keeps totals, and stays inside the response budget", async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      campaign_id: `c-${i}`,
      name: `Campaign number ${i} with a deliberately long descriptive name`,
      status: "active",
      email: { sent: 1000 - i, opened: 400, clicked: 30, replied: 40, bounced: 5 },
      linkedin: { ...zeroLinkedin, invitations_sent: 50, invitations_connected: 20, messages_sent: 40, messages_replied: 5 },
      whatsapp: { messages_sent: 30, messages_read: 20, messages_replied: 3 },
      meetings_booked: 1,
    }));
    const variants = Array.from({ length: 4 }, (_, v) => ({
      variant_id: `v${v}`, name: `Variant ${v}`, subject: "A fairly long subject line used in this variant of the email step",
      counts: { sent: 100 }, open_rate: 40 + v, reply_rate: 5 + v,
    }));
    routeFetch([
      ["/api/v1/analytics/overview", { ...overview, by_campaign: many }],
      ["/api/v1/campaigns", { count: 0, data: [] }],
      [
        (u: URL) => u.pathname.endsWith("/ab-tests"),
        { tests: [0, 1, 2].map((n) => ({ node_id: `n${n}`, step_label: `Step ${n}`, verdict: { state: "collecting" }, variants })) },
      ],
    ]);
    const { res, body } = await run({ max_campaigns: 30 });
    expect(res.content[0]!.text.length).toBeLessThanOrEqual(COMPOSITE_CHAR_BUDGET);
    expect(body.campaigns_with_activity).toBe(60);
    expect(body.campaigns.length).toBeLessThanOrEqual(30);
    expect(body.campaigns_shown).toBe(body.campaigns.length);
    expect(body.campaigns[0].campaign_id).toBe("c-0");
    expect(body.totals.email.sent).toBe(1200);
    expect(body.notes.join(" ")).toMatch(/busiest of 60/);
  });
});
