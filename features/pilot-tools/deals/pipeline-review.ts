// Composite read: get_pipeline_review.
//
// One call that answers "review my pipeline": every deal pipeline stage by
// stage (counts, amounts, weighted amounts), the open deals that need
// attention, the tasks that are overdue or due today on open deals, and the
// prospect pipelines with their per-stage people counts.
//
// It COMPOSES reads that already exist as their own operations — nothing here
// calls a route the repositories did not already call:
//   • deals.listDealPipelines        GET /api/v1/deals/pipelines
//   • deals.getDealBoardTotals       GET /api/v1/deals/board-totals   (per pipeline)
//   • deals.listDeals                GET /api/v1/deals                (open, stalest first)
//   • tasks.listTasks                GET /api/v1/tasks                (approved + in_progress)
//   • pipeline.getCanvas             GET /api/v1/pipeline/canvas      (prospect stage counts)
//   • workspace-admin.listMembers    GET /api/v1/workspace/members    (owner names)
//
// Each read is a section: a failure is reported in `errors` and the rest of
// the review is still returned.
//
// ── WHAT THE DATA CAN AND CANNOT SAY ───────────────────────────────────────
// A native Max deal has no "last activity" and no "next step" column, so:
//   • stale        = `updated_at` older than `stale_days`;
//   • no_next_step = no open task (approved / in_progress) on the deal or on
//                    any of its linked contacts.
// Stage-to-stage conversion needs the stage history of every deal, and the API
// only serves that one deal at a time (list_deal_stage_events). What IS
// available without N calls is the win rate over closed deals and a snapshot
// funnel (how many deals sit at or beyond each open stage right now).
// ⚠️ Server-only.

import { toolHints, type McpServer } from "../shared";
import {
  MS_PER_DAY,
  asArray,
  asNumber,
  asRecord,
  asString,
  clip,
  errorEnvelope,
  localDate,
  pct,
  readSection,
  resolveToken,
  toBoundedEnvelope,
  type McpEnvelope,
  type Section,
  type Shrink,
} from "../composite";
import * as dealsRepo from "./repository";
import * as tasksRepo from "../tasks/repository";
import * as pipelineRepo from "../pipeline/repository";
import * as workspaceRepo from "../workspace-admin/repository";
import * as S from "./schema";

const DEFAULT_STALE_DAYS = 14;
const DEFAULT_MAX_ROWS = 10;
/** Open deals are read 100 at a time (the route's max), stalest first. */
const DEAL_PAGE_SIZE = 100;
const MAX_DEAL_PAGES = 3;
/** Board totals are read for at most this many pipelines (workspace max is 10). */
const MAX_DEAL_PIPELINES = 10;
/** One page of open tasks (the route's max). */
const TASK_PAGE_SIZE = 200;
const OPEN_TASK_STATUSES = ["approved", "in_progress"] as const;
const MAX_PROSPECT_PIPELINES = 8;

type Money = { currency: string; amount: number; weighted: number };

type StageRow = {
  stage_id: string;
  label: string | null;
  type: string;
  count: number;
  amounts: Money[];
  /** Deals at or beyond this open stage right now (later open stages + won). */
  at_or_beyond?: number;
  /** `at_or_beyond` as a share of the first open stage's. */
  snapshot_conversion_pct?: number | null;
};

type DealPipelineRow = {
  pipeline_id: string;
  name: string | null;
  is_default: boolean;
  open: { count: number; amounts: Money[] };
  won: { count: number; amounts: Money[] };
  lost: { count: number; amounts: Money[] };
  /** won / (won + lost), all time. Null when nothing is closed yet. */
  win_rate_pct: number | null;
  stages: StageRow[];
  error?: string;
};

type DealRow = {
  deal_id: string;
  name: string | null;
  pipeline_id: string | null;
  stage_id: string | null;
  stage: string | null;
  amount: number | null;
  currency: string | null;
  close_date: string | null;
  owner_id: string | null;
  owner: string | null;
  organization: string | null;
  primary_prospect_id: string | null;
  primary_contact: string | null;
  days_since_update: number | null;
  flags: string[];
};

type TaskRow = {
  task_id: string;
  title: string | null;
  status: string | null;
  priority: string | null;
  due_at: string | null;
  days_overdue: number;
  assignee_user_id: string | null;
  assignee: string | null;
  deal_id: string | null;
  deal: string | null;
  prospect_id: string | null;
};

type ProspectPipelineRow = {
  pipeline_id: string;
  name: string | null;
  is_default: boolean;
  prospect_count: number;
  stages: Array<{ stage_id: string; label: string | null; type: string | null; count: number }>;
};

type Review = {
  generated_at: string;
  filters: Record<string, unknown>;
  totals: Record<string, unknown>;
  deal_pipelines: DealPipelineRow[];
  deals_needing_attention: {
    definition: string;
    total: number;
    shown: number;
    deals: DealRow[];
  } | null;
  tasks_on_open_deals: {
    overdue: number;
    due_today: number;
    shown: number;
    tasks: TaskRow[];
  } | null;
  prospect_pipelines: ProspectPipelineRow[] | null;
  errors: Array<{ section: string; error: string }>;
  notes: string[];
};

function addMoney(into: Map<string, Money>, sums: unknown): void {
  for (const raw of asArray(sums)) {
    const s = asRecord(raw);
    const currency = asString(s.currency) ?? "EUR";
    const cur = into.get(currency) ?? { currency, amount: 0, weighted: 0 };
    cur.amount += asNumber(s.amount) ?? 0;
    cur.weighted += asNumber(s.weighted) ?? 0;
    into.set(currency, cur);
  }
}

function moneyList(m: Map<string, Money>): Money[] {
  return Array.from(m.values())
    .map((s) => ({
      currency: s.currency,
      amount: Math.round(s.amount * 100) / 100,
      weighted: Math.round(s.weighted * 100) / 100,
    }))
    .sort((a, b) => b.amount - a.amount);
}

/** Build one pipeline's stage table from its stages and its board totals. */
function buildDealPipeline(
  pipeline: Record<string, unknown>,
  totals: Section<unknown>,
): DealPipelineRow {
  const byStage = totals.ok ? asRecord(asRecord(totals.data).data) : {};
  const stages = asArray(pipeline.stages)
    .map(asRecord)
    .sort((a, b) => (asNumber(a.position) ?? 0) - (asNumber(b.position) ?? 0));

  const buckets = {
    open: { count: 0, sums: new Map<string, Money>() },
    won: { count: 0, sums: new Map<string, Money>() },
    lost: { count: 0, sums: new Map<string, Money>() },
  };

  const rows: StageRow[] = stages.map((stage) => {
    const id = asString(stage.id) ?? "";
    const type = asString(stage.type) ?? "open";
    const t = asRecord(byStage[id]);
    const count = asNumber(t.count) ?? 0;
    const sums = new Map<string, Money>();
    addMoney(sums, t.sums);
    const bucket = type === "won" ? buckets.won : type === "lost" ? buckets.lost : buckets.open;
    bucket.count += count;
    addMoney(bucket.sums, t.sums);
    return { stage_id: id, label: clip(stage.label, 40), type, count, amounts: moneyList(sums) };
  });

  // Snapshot funnel over the open stages, in board order: the deals sitting at
  // or beyond each stage right now. Lost deals are excluded because the stage
  // they were lost from is not part of the totals.
  if (totals.ok) {
    const openRows = rows.filter((r) => r.type === "open");
    let running = buckets.won.count;
    for (let i = openRows.length - 1; i >= 0; i--) {
      running += openRows[i]!.count;
      openRows[i]!.at_or_beyond = running;
    }
    const first = openRows[0]?.at_or_beyond ?? 0;
    for (const r of openRows) r.snapshot_conversion_pct = pct(r.at_or_beyond ?? 0, first);
  }

  return {
    pipeline_id: asString(pipeline.id) ?? "",
    name: clip(pipeline.name, 60),
    is_default: pipeline.is_default === true,
    open: { count: buckets.open.count, amounts: moneyList(buckets.open.sums) },
    won: { count: buckets.won.count, amounts: moneyList(buckets.won.sums) },
    lost: { count: buckets.lost.count, amounts: moneyList(buckets.lost.sums) },
    win_rate_pct: pct(buckets.won.count, buckets.won.count + buckets.lost.count),
    stages: rows,
    ...(totals.ok ? {} : { error: totals.error }),
  };
}

function contactName(p: Record<string, unknown>): string | null {
  return (
    clip(p.full_name, 60) ??
    clip([asString(p.first_name), asString(p.last_name)].filter(Boolean).join(" "), 60) ??
    clip(p.email, 60)
  );
}

async function pipelineReview(input: Record<string, unknown>): Promise<McpEnvelope> {
  const resolved = resolveToken(input.bearer_token as string | undefined);
  if ("error" in resolved) return resolved.error;
  const token = resolved.token;

  const now = Date.now();
  const staleDays = (input.stale_days as number | undefined) ?? DEFAULT_STALE_DAYS;
  const maxRows = (input.max_deals as number | undefined) ?? DEFAULT_MAX_ROWS;
  const pipelineId = input.pipeline_id as string | undefined;
  const ownerId = input.owner_id as string | undefined;
  const timezone = (input.timezone as string | undefined) || "UTC";
  const withProspectPipelines = input.include_prospect_pipelines !== false;

  const dealFilters = {
    status: "open",
    pipeline_id: pipelineId,
    owner_id: ownerId,
    sortBy: "updated_at",
    sortOrder: "asc",
    pageSize: DEAL_PAGE_SIZE,
  };

  // ── Fan-out, round 1 ─────────────────────────────────────────────────────
  const [pipelinesRes, dealsPage1, tasksRes, canvasRes, membersRes] = await Promise.all([
    readSection(() => dealsRepo.listDealPipelines(token, {})),
    readSection(() => dealsRepo.listDeals(token, { ...dealFilters, page: 1 })),
    readSection(() =>
      tasksRepo.listTasks(token, { status: OPEN_TASK_STATUSES, limit: TASK_PAGE_SIZE }),
    ),
    withProspectPipelines
      ? readSection(() => pipelineRepo.getCanvas(token, {}))
      : Promise.resolve(null),
    readSection(() => workspaceRepo.listMembers(token)),
  ]);

  const errors: Review["errors"] = [];
  const notes: string[] = [];

  // ── Fan-out, round 2: board totals per pipeline + the remaining deal pages ─
  let pipelines = pipelinesRes.ok ? asArray(asRecord(pipelinesRes.data).data).map(asRecord) : [];
  if (!pipelinesRes.ok) errors.push({ section: "deal_pipelines", error: pipelinesRes.error });
  pipelines = pipelines.filter((p) => p.is_archived !== true);
  if (pipelineId) pipelines = pipelines.filter((p) => p.id === pipelineId);
  if (pipelines.length > MAX_DEAL_PIPELINES) {
    notes.push(
      `Only the first ${MAX_DEAL_PIPELINES} of ${pipelines.length} deal pipelines are shown; pass pipeline_id for another.`,
    );
    pipelines = pipelines.slice(0, MAX_DEAL_PIPELINES);
  }

  const openDealsTotal = dealsPage1.ok ? (asNumber(asRecord(dealsPage1.data).count) ?? 0) : 0;
  const extraPages = dealsPage1.ok
    ? Math.min(Math.ceil(openDealsTotal / DEAL_PAGE_SIZE), MAX_DEAL_PAGES) - 1
    : 0;

  const [totalsPerPipeline, morePages] = await Promise.all([
    Promise.all(
      pipelines.map((p) =>
        readSection(() =>
          dealsRepo.getDealBoardTotals(token, { pipeline_id: asString(p.id), owner_id: ownerId }),
        ),
      ),
    ),
    Promise.all(
      Array.from({ length: Math.max(extraPages, 0) }, (_, i) =>
        readSection(() => dealsRepo.listDeals(token, { ...dealFilters, page: i + 2 })),
      ),
    ),
  ]);

  // ── Deal pipelines, stage by stage ───────────────────────────────────────
  const dealPipelines = pipelines.map((p, i) => buildDealPipeline(p, totalsPerPipeline[i]!));
  for (const p of dealPipelines) {
    if (p.error) errors.push({ section: `deal_pipelines.${p.pipeline_id}.totals`, error: p.error });
  }
  const stageLabel = new Map<string, string | null>();
  for (const p of dealPipelines) for (const s of p.stages) stageLabel.set(s.stage_id, s.label);

  // ── Owner names ──────────────────────────────────────────────────────────
  const memberName = new Map<string, string>();
  if (membersRes.ok) {
    for (const raw of asArray(asRecord(membersRes.data).data)) {
      const m = asRecord(raw);
      const id = asString(m.user_id);
      const name = clip(m.name, 50) ?? clip(m.email, 50);
      if (id && name) memberName.set(id, name);
    }
  } else {
    errors.push({ section: "members", error: membersRes.error });
    notes.push("Owner and assignee names are unavailable; ids are still returned.");
  }

  // ── Open tasks, indexed by deal and by contact ───────────────────────────
  const tasks = tasksRes.ok ? asArray(asRecord(tasksRes.data).data).map(asRecord) : [];
  const tasksComplete =
    tasksRes.ok &&
    tasks.length < TASK_PAGE_SIZE &&
    !asString(asRecord(tasksRes.data).nextCursor);
  if (!tasksRes.ok) errors.push({ section: "tasks", error: tasksRes.error });
  else if (!tasksComplete) {
    notes.push(
      `Only the ${TASK_PAGE_SIZE} newest open tasks were scanned; task counts and no_next_step may be incomplete.`,
    );
  }
  const tasksByDeal = new Map<string, Record<string, unknown>[]>();
  const tasksByProspect = new Map<string, Record<string, unknown>[]>();
  for (const t of tasks) {
    const dealId = asString(t.dealId);
    const prospectId = asString(t.prospectId);
    if (dealId) tasksByDeal.set(dealId, [...(tasksByDeal.get(dealId) ?? []), t]);
    if (prospectId) {
      tasksByProspect.set(prospectId, [...(tasksByProspect.get(prospectId) ?? []), t]);
    }
  }

  // ── Open deals: flag the ones that need attention ────────────────────────
  let attention: Review["deals_needing_attention"] = null;
  let taskSection: Review["tasks_on_open_deals"] = null;
  const flagCounts = { stale: 0, no_next_step: 0, past_close_date: 0, no_owner: 0 };
  let openDealsScanned = 0;

  if (!dealsPage1.ok) {
    errors.push({ section: "open_deals", error: dealsPage1.error });
  } else {
    const deals = [dealsPage1, ...morePages].flatMap((page) => {
      if (!page.ok) {
        errors.push({ section: "open_deals.page", error: page.error });
        return [];
      }
      return asArray(asRecord(page.data).data).map(asRecord);
    });
    openDealsScanned = deals.length;
    if (openDealsScanned < openDealsTotal) {
      notes.push(
        `${openDealsScanned} of ${openDealsTotal} open deals were scanned (least recently updated first); attention counts cover those. Narrow with pipeline_id or owner_id.`,
      );
    }

    const today = localDate(now, timezone);
    const flagged: DealRow[] = [];
    const dueTasks = new Map<string, TaskRow>();

    for (const d of deals) {
      const dealId = asString(d.id);
      if (!dealId) continue;
      const links = asArray(d.prospects).map(asRecord);
      const prospectIds = links.map((l) => asString(l.prospect_id)).filter((x): x is string => !!x);
      const primary = links.find((l) => l.is_primary === true) ?? links[0];

      const dealTasks = [
        ...(tasksByDeal.get(dealId) ?? []),
        ...prospectIds.flatMap((id) => tasksByProspect.get(id) ?? []),
      ];

      const updatedMs = Date.parse(asString(d.updated_at) ?? "");
      const daysSinceUpdate = Number.isNaN(updatedMs)
        ? null
        : Math.floor((now - updatedMs) / MS_PER_DAY);
      const closeDate = asString(d.close_date);

      const flags: string[] = [];
      if (daysSinceUpdate !== null && daysSinceUpdate >= staleDays) flags.push("stale");
      if (tasksRes.ok && dealTasks.length === 0) flags.push("no_next_step");
      if (closeDate && closeDate.slice(0, 10) < today) flags.push("past_close_date");
      if (!asString(d.owner_id)) flags.push("no_owner");
      for (const f of flags) flagCounts[f as keyof typeof flagCounts] += 1;

      const ownerUserId = asString(d.owner_id);
      if (flags.length > 0) {
        flagged.push({
          deal_id: dealId,
          name: clip(d.name, 70),
          pipeline_id: asString(d.pipeline_id),
          stage_id: asString(d.stage_id),
          stage: stageLabel.get(asString(d.stage_id) ?? "") ?? null,
          amount: asNumber(d.amount),
          currency: asString(d.currency),
          close_date: closeDate,
          owner_id: ownerUserId,
          owner: ownerUserId ? (memberName.get(ownerUserId) ?? null) : null,
          organization: clip(asRecord(d.organization).name, 50),
          primary_prospect_id: primary ? asString(primary.prospect_id) : null,
          primary_contact: primary ? contactName(asRecord(primary.prospect)) : null,
          days_since_update: daysSinceUpdate,
          flags,
        });
      }

      // Tasks on this deal that are overdue or due today.
      for (const t of dealTasks) {
        const taskId = asString(t.id);
        const dueAt = asString(t.dueAt);
        if (!taskId || !dueAt || dueTasks.has(taskId)) continue;
        const dueMs = Date.parse(dueAt);
        if (Number.isNaN(dueMs)) continue;
        const dueDay = localDate(dueMs, timezone);
        if (dueDay > today) continue;
        const assigneeUserId = asString(t.assigneeUserId);
        dueTasks.set(taskId, {
          task_id: taskId,
          title: clip(t.title, 80),
          status: asString(t.status),
          priority: asString(t.priority),
          due_at: dueAt,
          days_overdue:
            dueDay < today ? Math.max(1, Math.floor((now - dueMs) / MS_PER_DAY)) : 0,
          assignee_user_id: assigneeUserId,
          assignee: assigneeUserId
            ? (memberName.get(assigneeUserId) ?? null)
            : asString(t.assigneeAgent),
          deal_id: dealId,
          deal: clip(d.name, 60),
          prospect_id: asString(t.prospectId),
        });
      }
    }

    // Most flags first, then the biggest deal, then the stalest.
    flagged.sort(
      (a, b) =>
        b.flags.length - a.flags.length ||
        (b.amount ?? 0) - (a.amount ?? 0) ||
        (b.days_since_update ?? 0) - (a.days_since_update ?? 0),
    );
    attention = {
      definition:
        `stale = not updated for ${staleDays}+ days; no_next_step = no open task on the deal or its contacts; ` +
        `past_close_date = expected close date before today; no_owner = unassigned.`,
      total: flagged.length,
      shown: Math.min(flagged.length, maxRows),
      deals: flagged.slice(0, maxRows),
    };
    if (flagged.length > maxRows) {
      notes.push(
        `deals_needing_attention lists ${maxRows} of ${flagged.length} flagged deals (most flags, then largest amount). Raise max_deals (max 25) or filter list_deals for the rest.`,
      );
    }

    if (tasksRes.ok) {
      const due = Array.from(dueTasks.values()).sort(
        (a, b) => Date.parse(a.due_at ?? "") - Date.parse(b.due_at ?? ""),
      );
      const overdue = due.filter((t) => t.days_overdue > 0).length;
      taskSection = {
        overdue,
        due_today: due.length - overdue,
        shown: Math.min(due.length, maxRows),
        tasks: due.slice(0, maxRows),
      };
      if (due.length > maxRows) {
        notes.push(
          `tasks_on_open_deals lists ${maxRows} of ${due.length} tasks (most overdue first).`,
        );
      }
    }
  }

  // ── Prospect pipelines (people, not deals) ───────────────────────────────
  let prospectPipelines: ProspectPipelineRow[] | null = null;
  if (canvasRes) {
    if (!canvasRes.ok) {
      errors.push({ section: "prospect_pipelines", error: canvasRes.error });
    } else {
      const all = asArray(asRecord(asRecord(canvasRes.data).data).pipelines)
        .map(asRecord)
        .filter((p) => p.is_archived !== true)
        .map((p) => ({
          pipeline_id: asString(p.id) ?? "",
          name: clip(p.name, 60),
          is_default: p.is_default === true,
          prospect_count: asNumber(p.prospect_count) ?? 0,
          stages: asArray(p.stages)
            .map(asRecord)
            .filter((s) => s.is_archived !== true)
            .sort((a, b) => (asNumber(a.position) ?? 0) - (asNumber(b.position) ?? 0))
            .map((s) => ({
              stage_id: asString(s.id) ?? "",
              label: clip(s.label, 40),
              type: asString(s.type),
              count: asNumber(s.prospect_count) ?? 0,
            })),
        }))
        .sort((a, b) => b.prospect_count - a.prospect_count);
      if (all.length > MAX_PROSPECT_PIPELINES) {
        notes.push(
          `prospect_pipelines shows the ${MAX_PROSPECT_PIPELINES} largest of ${all.length}; pipeline(action: "pipeline_get_canvas") has the rest.`,
        );
      }
      prospectPipelines = all.slice(0, MAX_PROSPECT_PIPELINES);
    }
  }

  // Every read failed: this is an error, not an empty pipeline.
  if (!pipelinesRes.ok && !dealsPage1.ok && (!canvasRes || !canvasRes.ok)) {
    return errorEnvelope(
      `Pipeline review failed — no section could be read. ${errors
        .map((e) => `${e.section}: ${e.error}`)
        .join(" | ")}`,
    );
  }

  notes.push(
    "Stage-to-stage conversion over time is not available: win_rate_pct is won / (won + lost), and snapshot_conversion_pct is the share of deals at or beyond each open stage right now (lost deals excluded).",
  );

  const openAll = new Map<string, Money>();
  for (const p of dealPipelines) addMoney(openAll, p.open.amounts);
  const won = dealPipelines.reduce((n, p) => n + p.won.count, 0);
  const lost = dealPipelines.reduce((n, p) => n + p.lost.count, 0);

  const review: Review = {
    generated_at: new Date(now).toISOString(),
    filters: {
      pipeline_id: pipelineId ?? null,
      owner_id: ownerId ?? null,
      stale_days: staleDays,
      timezone,
    },
    totals: {
      deal_pipelines: dealPipelines.length,
      open_deals: dealsPage1.ok ? openDealsTotal : null,
      open_deals_scanned: openDealsScanned,
      open_amounts: moneyList(openAll),
      won_deals: won,
      lost_deals: lost,
      win_rate_pct: pct(won, won + lost),
      flagged: dealsPage1.ok ? flagCounts : null,
      prospects_in_pipelines: prospectPipelines
        ? prospectPipelines.reduce((n, p) => n + p.prospect_count, 0)
        : null,
    },
    deal_pipelines: dealPipelines,
    deals_needing_attention: attention,
    tasks_on_open_deals: taskSection,
    prospect_pipelines: prospectPipelines,
    errors,
    notes,
  };

  return toBoundedEnvelope(review, SHRINKS);
}

/** What to cut, in order, when a large workspace overflows the budget. */
const SHRINKS: ReadonlyArray<Shrink<Review>> = [
  {
    note: "Empty stages were left out to fit the response; list_deal_pipelines and pipeline_list_stages have every stage id.",
    apply: (r) => {
      let cut = false;
      for (const p of r.deal_pipelines) {
        const kept = p.stages.filter((s) => s.count > 0);
        if (kept.length < p.stages.length) {
          p.stages = kept;
          cut = true;
        }
      }
      for (const p of r.prospect_pipelines ?? []) {
        const kept = p.stages.filter((s) => s.count > 0);
        if (kept.length < p.stages.length) {
          p.stages = kept;
          cut = true;
        }
      }
      return cut;
    },
  },
  {
    note: "The smallest prospect pipelines were left out to fit the response; totals still count them.",
    apply: (r) => {
      if (!r.prospect_pipelines || r.prospect_pipelines.length <= 1) return false;
      r.prospect_pipelines.pop();
      return true;
    },
  },
  {
    note: "The deal and task lists were shortened to fit the response; `total`, `overdue` and `due_today` still count everything.",
    apply: (r) => {
      const deals = r.deals_needing_attention;
      const tasks = r.tasks_on_open_deals;
      const canCutDeals = !!deals && deals.deals.length > 3;
      const canCutTasks = !!tasks && tasks.tasks.length > 3;
      if (!canCutDeals && !canCutTasks) return false;
      if (canCutDeals && deals) {
        deals.deals.pop();
        deals.shown = deals.deals.length;
      }
      if (canCutTasks && tasks) {
        tasks.tasks.pop();
        tasks.shown = tasks.tasks.length;
      }
      return true;
    },
  },
  {
    note: "Per-stage rows of the smallest deal pipelines were left out to fit the response; their open / won / lost totals remain.",
    apply: (r) => {
      const withStages = r.deal_pipelines
        .filter((p) => p.stages.length > 0)
        .sort((a, b) => a.open.count - b.open.count);
      // Down to none if it must: a response over budget is cut blind by the
      // client, which is worse than a pipeline shown by its totals only.
      if (withStages.length === 0) return false;
      withStages[0]!.stages = [];
      return true;
    },
  },
];

export function registerPipelineReviewTools(server: McpServer): void {
  server.registerTool(
    "get_pipeline_review",
    {
      title: "Get pipeline review",
      description:
        "ONE call for \"review my pipeline\", a pipeline health check, a forecast or deal-hygiene question, or \"what should I chase today\". Use this instead of calling list_deal_pipelines, get_deal_board_totals, list_deals, tasks(list) and pipeline_get_canvas separately. Read-only, Max's native pipeline (not HubSpot). " +
        "Returns: totals (open deals, open amounts per currency, won/lost, win rate, flag counts); deal_pipelines[] with every stage (stage_id, label, type, count, amounts and probability-weighted amounts per currency, snapshot funnel); deals_needing_attention (open deals flagged stale / no_next_step / past_close_date / no_owner, ranked, with deal_id, stage_id, owner_id, primary_prospect_id); tasks_on_open_deals (overdue and due-today tasks with task_id, deal_id, assignee); prospect_pipelines[] with people per stage. " +
        "Optional filters: pipeline_id, owner_id, stale_days (default 14), max_deals (default 10), timezone. A section that could not be read is listed in errors and the rest is still returned; anything shortened is listed in notes. " +
        "Act next with the returned ids: move_deal / update_deal (deals), tasks(update | complete | create_suggestion), get_deal for one deal's detail.",
      inputSchema: S.getPipelineReviewSchema,
      ...toolHints.readOnly,
    },
    async (input) => pipelineReview(input as Record<string, unknown>),
  );
}
