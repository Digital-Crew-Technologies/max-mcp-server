// Composite read: get_campaign_report.
//
// One call that answers "give me a full campaign report": per campaign over a
// period — sent, opened, clicked, replied, bounced, LinkedIn / WhatsApp /
// Instagram activity, meetings booked and rates — plus workspace totals, the best and
// worst campaign, and the best and worst message of each A/B-tested step.
//
// It COMPOSES reads that already exist as their own operations:
//   • email-analytics.getAnalyticsOverview  GET /api/v1/analytics/overview
//       per-campaign rows + workspace totals, honouring from / to
//   • campaigns.listCampaigns               GET /api/v1/campaigns
//       launch date, enrolment, status
//   • campaigns.getCampaignAbTests          GET /api/v1/campaigns/:id/ab-tests
//       per-variant metrics of A/B-tested email steps (busiest campaigns only)
//   • campaigns.getCampaignStats            GET /api/v1/campaigns/:id/stats
//       FALLBACK only, when the overview cannot be read (it needs
//       dashboard:read and an unrestricted key); all-time figures
//
// ── WHAT THE API DOES NOT SERVE (so this report leaves it out) ─────────────
//   • "delivered" emails — no endpoint counts them. `delivered_est` is
//     sent − bounced and is labelled as an estimate.
//   • positive / interested replies — a reply outcome can be SET
//     (unibox set_reply_outcome) but no endpoint aggregates it.
//   • per-step metrics for steps that are not A/B tested — only
//     node run counts exist, which are executions, not engagement.
// ⚠️ Server-only.

import { toolHints, type McpServer } from "../shared";
import {
  asArray,
  asNumber,
  asRecord,
  asString,
  clip,
  errorEnvelope,
  pct,
  readSection,
  resolveToken,
  toBoundedEnvelope,
  type McpEnvelope,
  type Shrink,
} from "../composite";
import * as repo from "./repository";
import * as analyticsRepo from "../email-analytics/repository";
import * as S from "./schema";

const DEFAULT_MAX_CAMPAIGNS = 12;
/** A/B tests are read for at most this many campaigns (the busiest ones). */
const MAX_AB_TEST_CAMPAIGNS = 8;
const MAX_TESTS_PER_CAMPAIGN = 2;
/** Below this many sends a rate is noise, so it does not compete for best/worst. */
const MIN_SENT_FOR_RANKING = 20;
const CAMPAIGN_PAGE_SIZE = 100;

type Rec = Record<string, unknown>;

type VariantRow = {
  variant_id: string | null;
  name: string | null;
  subject: string | null;
  sent: number;
  open_rate_pct: number | null;
  reply_rate_pct: number | null;
};

type StepTest = {
  node_id: string | null;
  step: string | null;
  verdict: string | null;
  best: VariantRow;
  worst: VariantRow | null;
};

type CampaignRow = {
  campaign_id: string;
  name: string | null;
  status: string | null;
  started_at: string | null;
  enrolled: number | null;
  /** Everything sent on every channel — what the ranking uses. */
  volume: number;
  email?: Rec;
  linkedin?: Rec;
  whatsapp?: Rec;
  instagram?: Rec;
  meetings_booked?: number | null;
  ab_tested_steps?: StepTest[];
};

type Report = {
  generated_at: string;
  period: { from: string | null; to: string | null; basis: string };
  totals: Rec | null;
  best_campaign: Rec | null;
  worst_campaign: Rec | null;
  campaigns_total: number;
  campaigns_with_activity: number;
  campaigns_shown: number;
  campaigns: CampaignRow[];
  not_available: string[];
  errors: Array<{ section: string; error: string }>;
  notes: string[];
};

const n = (v: unknown): number => asNumber(v) ?? 0;

/** Email block with the two derived fields every reader asks for. */
function emailBlock(e: Rec): Rec | undefined {
  const sent = n(e.sent);
  if (sent === 0) return undefined;
  return {
    sent,
    delivered_est: Math.max(sent - n(e.bounced), 0),
    opened: n(e.opened),
    clicked: n(e.clicked),
    replied: n(e.replied),
    bounced: n(e.bounced),
    open_rate_pct: pct(n(e.opened), sent),
    reply_rate_pct: pct(n(e.replied), sent),
    bounce_rate_pct: pct(n(e.bounced), sent),
  };
}

function linkedinBlock(l: Rec): Rec | undefined {
  const invitations = n(l.invitations_sent);
  const messages = n(l.messages_sent) + n(l.inmail_sent);
  if (invitations + messages === 0) return undefined;
  const replied = n(l.messages_replied) + n(l.inmail_replied);
  return {
    invitations_sent: invitations,
    connected: n(l.invitations_connected),
    messages_sent: messages,
    replied,
    connection_rate_pct: pct(n(l.invitations_connected), invitations),
    reply_rate_pct: pct(replied, messages),
  };
}

function whatsappBlock(w: Rec): Rec | undefined {
  const sent = n(w.messages_sent);
  if (sent === 0) return undefined;
  return {
    sent,
    read: n(w.messages_read),
    replied: n(w.messages_replied),
    reply_rate_pct: pct(n(w.messages_replied), sent),
  };
}

function instagramBlock(i: Rec): Rec | undefined {
  const sent = n(i.messages_sent);
  if (sent === 0) return undefined;
  return {
    sent,
    read: n(i.messages_read),
    replied: n(i.messages_replied),
    reply_rate_pct: pct(n(i.messages_replied), sent),
  };
}

function volumeOf(stats: Rec): number {
  const l = asRecord(stats.linkedin);
  return (
    n(asRecord(stats.email).sent) +
    n(l.invitations_sent) +
    n(l.messages_sent) +
    n(l.inmail_sent) +
    n(asRecord(stats.whatsapp).messages_sent) +
    n(asRecord(stats.instagram).messages_sent) +
    n(asRecord(stats.physical_mail).sent)
  );
}

/** One campaign's row from a stats-shaped object (overview row or /stats). */
function campaignRow(id: string, stats: Rec, meta: Rec | undefined): CampaignRow {
  const email = emailBlock(asRecord(stats.email));
  const linkedin = linkedinBlock(asRecord(stats.linkedin));
  const whatsapp = whatsappBlock(asRecord(stats.whatsapp));
  const instagram = instagramBlock(asRecord(stats.instagram));
  return {
    campaign_id: id,
    name: clip(stats.name ?? meta?.name, 70),
    status: asString(stats.status ?? meta?.status),
    started_at: asString(meta?.started_at),
    enrolled: meta ? asNumber(meta.enrolled) : null,
    volume: volumeOf(stats),
    ...(email ? { email } : {}),
    ...(linkedin ? { linkedin } : {}),
    ...(whatsapp ? { whatsapp } : {}),
    ...(instagram ? { instagram } : {}),
    ...("meetings_booked" in stats ? { meetings_booked: asNumber(stats.meetings_booked) } : {}),
  };
}

function variantRow(v: Rec): VariantRow {
  return {
    variant_id: asString(v.variant_id),
    name: clip(v.name, 40),
    subject: clip(v.subject, 80),
    sent: n(asRecord(v.counts).sent),
    open_rate_pct: asNumber(v.open_rate),
    reply_rate_pct: asNumber(v.reply_rate),
  };
}

/** Best and worst variant of each A/B-tested email step, by reply then open rate. */
function stepTests(abTests: Rec): StepTest[] {
  const out: StepTest[] = [];
  for (const raw of asArray(abTests.tests)) {
    const test = asRecord(raw);
    const variants = asArray(test.variants)
      .map((v) => variantRow(asRecord(v)))
      .filter((v) => v.sent > 0)
      .sort(
        (a, b) =>
          (b.reply_rate_pct ?? 0) - (a.reply_rate_pct ?? 0) ||
          (b.open_rate_pct ?? 0) - (a.open_rate_pct ?? 0),
      );
    if (variants.length === 0) continue;
    out.push({
      node_id: asString(test.node_id),
      step: clip(test.step_label, 50),
      verdict: asString(asRecord(test.verdict).state),
      best: variants[0]!,
      worst: variants.length > 1 ? variants[variants.length - 1]! : null,
    });
    if (out.length >= MAX_TESTS_PER_CAMPAIGN) break;
  }
  return out;
}

/** The reply rate a campaign is ranked on: email when it emails, else LinkedIn. */
function rankingRate(c: CampaignRow): { rate: number; channel: string; sent: number } | null {
  const emailSent = n(c.email?.sent);
  if (emailSent >= MIN_SENT_FOR_RANKING) {
    return { rate: n(c.email?.reply_rate_pct), channel: "email", sent: emailSent };
  }
  const liSent = n(c.linkedin?.messages_sent);
  if (liSent >= MIN_SENT_FOR_RANKING) {
    return { rate: n(c.linkedin?.reply_rate_pct), channel: "linkedin", sent: liSent };
  }
  return null;
}

function rankedSummary(c: CampaignRow): Rec {
  const r = rankingRate(c)!;
  return {
    campaign_id: c.campaign_id,
    name: c.name,
    channel: r.channel,
    sent: r.sent,
    reply_rate_pct: r.rate,
  };
}

async function campaignReport(input: Record<string, unknown>): Promise<McpEnvelope> {
  const resolved = resolveToken(input.bearer_token as string | undefined);
  if ("error" in resolved) return resolved.error;
  const token = resolved.token;

  const from = asString(input.from);
  const to = asString(input.to);
  const campaignIds = (input.campaign_ids as string[] | undefined) ?? [];
  const maxCampaigns = (input.max_campaigns as number | undefined) ?? DEFAULT_MAX_CAMPAIGNS;
  const includeMessages = input.include_messages !== false;
  const wanted = campaignIds.length > 0 ? new Set(campaignIds) : null;

  const errors: Report["errors"] = [];
  const notes: string[] = [];

  // ── Fan-out, round 1 ─────────────────────────────────────────────────────
  const [overviewRes, listRes] = await Promise.all([
    readSection(() =>
      analyticsRepo.getAnalyticsOverview(token, {
        from: from ?? undefined,
        to: to ?? undefined,
        campaign_ids: campaignIds.length > 0 ? campaignIds : undefined,
      }),
    ),
    readSection(() =>
      repo.listCampaigns(token, {
        pageSize: CAMPAIGN_PAGE_SIZE,
        sortBy: "last_activity_at",
        sortOrder: "desc",
      }),
    ),
  ]);

  const metaById = new Map<string, Rec>();
  let listedTotal = 0;
  if (listRes.ok) {
    const body = asRecord(listRes.data);
    const rows = asArray(body.data).map(asRecord);
    listedTotal = asNumber(body.count) ?? rows.length;
    for (const c of rows) {
      const id = asString(c.id);
      if (id) metaById.set(id, c);
    }
    if (listedTotal > rows.length) {
      notes.push(
        `Launch date and enrolment are known for the ${rows.length} most recently active of ${listedTotal} campaigns.`,
      );
    }
  } else {
    errors.push({ section: "campaign_list", error: listRes.error });
    notes.push("started_at and enrolled are unavailable (the campaign list could not be read).");
  }

  let rows: CampaignRow[] = [];
  let totals: Rec | null = null;
  let basis: string;
  let campaignsTotal = 0;

  if (overviewRes.ok) {
    // ── Main path: one overview read carries every campaign and the totals ──
    const overview = asRecord(overviewRes.data);
    const byCampaign = asArray(overview.by_campaign).map(asRecord);
    campaignsTotal = byCampaign.length;
    rows = byCampaign
      .map((c) => campaignRow(asString(c.campaign_id) ?? "", c, metaById.get(asString(c.campaign_id) ?? "")))
      .filter((c) => c.campaign_id !== "");
    const t = asRecord(overview.totals);
    totals = {
      ...(emailBlock(asRecord(t.email)) ? { email: emailBlock(asRecord(t.email)) } : {}),
      ...(linkedinBlock(asRecord(t.linkedin)) ? { linkedin: linkedinBlock(asRecord(t.linkedin)) } : {}),
      ...(whatsappBlock(asRecord(t.whatsapp)) ? { whatsapp: whatsappBlock(asRecord(t.whatsapp)) } : {}),
      ...(instagramBlock(asRecord(t.instagram)) ? { instagram: instagramBlock(asRecord(t.instagram)) } : {}),
      meetings: asRecord(t.meetings),
      leads: {
        total: n(asRecord(t.execution).total),
        completed: n(asRecord(t.execution).completed),
        failed: n(asRecord(t.execution).failed),
      },
    };
    basis =
      from || to
        ? "Activity created inside the period (a reply counts on the date its outbound message was sent)."
        : "Since each campaign's launch (all time).";
  } else {
    // ── Fallback: per-campaign stats, all time, for the campaigns we can list ─
    errors.push({ section: "analytics_overview", error: overviewRes.error });
    if (!listRes.ok) {
      return errorEnvelope(
        `Campaign report failed — neither the analytics overview nor the campaign list could be read. ` +
          errors.map((e) => `${e.section}: ${e.error}`).join(" | "),
      );
    }
    const candidates = Array.from(metaById.entries())
      .filter(([id]) => !wanted || wanted.has(id))
      .slice(0, maxCampaigns);
    campaignsTotal = wanted ? candidates.length : listedTotal;
    const stats = await Promise.all(
      candidates.map(([id]) => readSection(() => repo.getCampaignStats(token, id))),
    );
    const sum = { email: {} as Rec, linkedin: {} as Rec, whatsapp: {} as Rec, instagram: {} as Rec };
    candidates.forEach(([id, meta], i) => {
      const s = stats[i]!;
      if (!s.ok) {
        errors.push({ section: `campaign_stats.${id}`, error: s.error });
        return;
      }
      const data = asRecord(s.data);
      rows.push(campaignRow(id, data, meta));
      for (const channel of ["email", "linkedin", "whatsapp", "instagram"] as const) {
        for (const [k, v] of Object.entries(asRecord(data[channel]))) {
          sum[channel][k] = n(sum[channel][k]) + n(v);
        }
      }
    });
    totals = {
      scope: `Sum of the ${rows.length} campaigns detailed below, not the whole workspace.`,
      ...(emailBlock(sum.email) ? { email: emailBlock(sum.email) } : {}),
      ...(linkedinBlock(sum.linkedin) ? { linkedin: linkedinBlock(sum.linkedin) } : {}),
      ...(whatsappBlock(sum.whatsapp) ? { whatsapp: whatsappBlock(sum.whatsapp) } : {}),
      ...(instagramBlock(sum.instagram) ? { instagram: instagramBlock(sum.instagram) } : {}),
    };
    basis = "Since each campaign's launch (all time).";
    notes.push(
      "The workspace analytics overview could not be read, so figures come from per-campaign stats: all time only" +
        (from || to ? " — the requested period was NOT applied" : "") +
        ", meetings booked are missing, and only the most recently active campaigns are covered.",
    );
  }

  // ── Rank: busiest first; campaigns that never sent anything are counted ──
  const active = rows.filter((c) => c.volume > 0).sort((a, b) => b.volume - a.volume);
  const idle = rows.length - active.length;
  if (idle > 0) {
    notes.push(`${idle} campaign(s) with no activity in the period are counted but not listed.`);
  }
  const shown = active.slice(0, maxCampaigns);
  if (active.length > shown.length) {
    notes.push(
      `campaigns lists the ${shown.length} busiest of ${active.length} with activity; raise max_campaigns (max 30) or pass campaign_ids for the rest. Totals cover all of them.`,
    );
  }

  const rankable = active.filter((c) => rankingRate(c) !== null);
  rankable.sort((a, b) => rankingRate(b)!.rate - rankingRate(a)!.rate);
  const best = rankable[0] ?? null;
  const worst = rankable.length > 1 ? rankable[rankable.length - 1]! : null;
  if (rankable.length === 0 && active.length > 0) {
    notes.push(
      `No campaign has ${MIN_SENT_FOR_RANKING}+ sends on one channel yet, so best and worst are not ranked.`,
    );
  }

  // ── Fan-out, round 2: A/B-tested steps of the busiest campaigns ──────────
  if (includeMessages && shown.length > 0) {
    const targets = shown.filter((c) => c.email).slice(0, MAX_AB_TEST_CAMPAIGNS);
    const tests = await Promise.all(
      targets.map((c) => readSection(() => repo.getCampaignAbTests(token, c.campaign_id))),
    );
    let failed = 0;
    targets.forEach((c, i) => {
      const t = tests[i]!;
      if (!t.ok) {
        failed += 1;
        if (failed === 1) errors.push({ section: `ab_tests.${c.campaign_id}`, error: t.error });
        return;
      }
      const steps = stepTests(asRecord(t.data));
      if (steps.length > 0) c.ab_tested_steps = steps;
    });
    if (failed > 1) notes.push(`A/B tests could not be read for ${failed} campaigns.`);
  }

  const report: Report = {
    generated_at: new Date().toISOString(),
    period: { from, to, basis },
    totals,
    best_campaign: best ? rankedSummary(best) : null,
    worst_campaign: worst ? rankedSummary(worst) : null,
    campaigns_total: campaignsTotal,
    campaigns_with_activity: active.length,
    campaigns_shown: shown.length,
    campaigns: shown,
    not_available: [
      "delivered: no endpoint counts delivered emails; delivered_est = sent − bounced.",
      "positive / interested replies: not aggregated by any endpoint.",
      "best / worst step: only A/B-tested email steps have per-message metrics (ab_tested_steps); other steps have none.",
    ],
    errors,
    notes,
  };

  return toBoundedEnvelope(report, SHRINKS);
}

const SHRINKS: ReadonlyArray<Shrink<Report>> = [
  {
    note: "A/B-tested step detail was left out of the least busy campaigns to fit the response; get_campaign_ab_tests has it.",
    apply: (r) => {
      for (let i = r.campaigns.length - 1; i >= 0; i--) {
        if (r.campaigns[i]!.ab_tested_steps) {
          delete r.campaigns[i]!.ab_tested_steps;
          return true;
        }
      }
      return false;
    },
  },
  {
    note: "The least busy campaigns were left out to fit the response; totals still cover them.",
    apply: (r) => {
      if (r.campaigns.length <= 3) return false;
      r.campaigns.pop();
      r.campaigns_shown = r.campaigns.length;
      return true;
    },
  },
];

export function registerCampaignReportTools(server: McpServer): void {
  server.registerTool(
    "get_campaign_report",
    {
      title: "Get campaign report",
      description:
        "ONE call for a campaign performance report: \"how are my campaigns doing\", \"full campaign report\", \"which campaign works best\", weekly or monthly outreach numbers. Use this instead of calling list_campaigns, then get_campaign_stats / get_campaign_engagement_summary / get_campaign_ab_tests per campaign, then get_analytics_overview. Read-only. " +
        "Returns: workspace totals (email sent / delivered_est / opened / clicked / replied / bounced with rates, LinkedIn invitations / connections / messages / replies, WhatsApp, Instagram, meetings booked, leads); best_campaign and worst_campaign by reply rate; campaigns[] busiest first, each with campaign_id, status, started_at, enrolled, the same per-channel numbers, meetings_booked and ab_tested_steps (best and worst message variant of each A/B-tested email step, with node_id and variant_id). " +
        "Period: from / to (ISO); default is since launch. Filter with campaign_ids; max_campaigns defaults to 12. Rates are percentages (0-100). " +
        "not_available lists what the API cannot serve (delivered, positive replies, metrics for steps that are not A/B tested) — do not invent those. A section that failed is in errors; anything shortened is in notes. " +
        "For one campaign's per-lead detail use get_campaign_lead_analytics; for who replied use get_funnel_stage_leads (analytics).",
      inputSchema: S.getCampaignReportSchema,
      ...toolHints.readOnly,
    },
    async (input) => campaignReport(input as Record<string, unknown>),
  );
}
