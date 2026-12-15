// The simulated Max Agent API: a deterministic, in-process router over one
// task's copy of the fixture workspace. The real tool handlers call it through
// `fetch` (see harness/server.ts), so the request a tool builds and the answer
// it relays are the ones the server would produce against the real API. There
// is no network here and no real Max API.
//
// Every request is logged with the operation it serves, so grading can assert
// on what was called without caring which catalog profile the model saw.

import { addDays, isoDay, plusMinutes } from "../core/dates";
import type { Deal, DealStage, Prospect, Task, Workspace } from "./workspace";

export interface SimRequest {
  seq: number;
  /** Canonical operation name (the flat tool name, or `group.action`). */
  op: string;
  method: string;
  path: string;
  query: Record<string, string | string[]>;
  body: unknown;
  status: number;
  /** True for a route that changes state. */
  write: boolean;
}

type Result = { status: number; json: unknown };
type Ctx = { ws: Workspace; p: Record<string, string>; q: URLSearchParams; body: Record<string, unknown> };
type Handler = (ctx: Ctx) => Result;
type Route = { op: string; method: string; parts: string[]; write: boolean; handler: Handler };

const ok = (json: unknown, status = 200): Result => ({ status, json });
const fail = (status: number, error: string, message: string, extra: Record<string, unknown> = {}): Result => ({
  status,
  json: { error, message, ...extra },
});
const notFound = (what: string, id: string): Result => fail(404, "not_found", `${what} ${id} was not found in this workspace.`);

const fold = (text: unknown): string =>
  String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Every whitespace-separated word of `search` must appear in `haystack`. */
function matches(haystack: string, search: string | null): boolean {
  if (!search) return true;
  const hay = fold(haystack);
  return fold(search).split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
}

function tick(ws: Workspace): string {
  ws.seq += 1;
  return plusMinutes(ws.now, ws.seq);
}

function newId(ws: Workspace): string {
  ws.seq += 1;
  const n = (ws.seed * 2654435761 + ws.seq * 40503) >>> 0;
  const hex = (n.toString(16).padStart(8, "0") + (ws.seq * 7919).toString(16).padStart(8, "0")).padEnd(32, "a");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function paginate<T>(items: T[], q: URLSearchParams, defaultSize = 20, maxSize = 100) {
  const page = Math.max(1, Number(q.get("page") ?? 1) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, Number(q.get("pageSize") ?? defaultSize) || defaultSize));
  const start = (page - 1) * pageSize;
  return { data: items.slice(start, start + pageSize), count: items.length, page, pageSize, totalPages: Math.max(1, Math.ceil(items.length / pageSize)) };
}

function sortBy<T>(items: T[], key: string | null, order: string | null, fallback: string, fallbackOrder: "asc" | "desc" = "desc"): T[] {
  const field = key ?? fallback;
  const dir = (order ?? (key ? "asc" : fallbackOrder)) === "desc" ? -1 : 1;
  return [...items].sort((a, b) => {
    const x = (a as Record<string, unknown>)[field];
    const y = (b as Record<string, unknown>)[field];
    if (x === y) return 0;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return (x < y ? -1 : 1) * dir;
  });
}

const pct = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

// ── projections ────────────────────────────────────────────────────────────

function prospectOut(p: Prospect) {
  const { linkedin_slug: _slug, ...rest } = p;
  void _slug;
  return rest;
}

function stageOf(ws: Workspace, stageId: string): DealStage | undefined {
  for (const pipeline of ws.dealPipelines) {
    const stage = pipeline.stages.find((s) => s.id === stageId);
    if (stage) return stage;
  }
  return undefined;
}

function dealOut(ws: Workspace, d: Deal) {
  const stage = stageOf(ws, d.stage_id);
  const pipeline = ws.dealPipelines.find((x) => x.id === d.pipeline_id);
  const org = ws.organizations.find((o) => o.id === d.organization_id);
  const owner = ws.members.find((m) => m.user_id === d.owner_id);
  const { contact_ids, ...rest } = d;
  return {
    ...rest,
    stage: stage ? { id: stage.id, label: stage.label, type: stage.type, win_probability: stage.win_probability } : null,
    pipeline: pipeline ? { id: pipeline.id, name: pipeline.name } : null,
    organization: org ? { id: org.id, name: org.name } : null,
    owner: owner ? { user_id: owner.user_id, name: owner.name } : null,
    contacts: contact_ids.map((id, i) => {
      const p = ws.prospects.find((x) => x.id === id);
      return { prospect_id: id, full_name: p?.full_name ?? null, email: p?.email ?? null, is_primary: i === 0 };
    }),
  };
}

function listOut(ws: Workspace, id: string) {
  const l = ws.lists.find((x) => x.id === id);
  if (!l) return null;
  const { member_ids, ...rest } = l;
  return { ...rest, prospect_count: member_ids.length, total_results: member_ids.length };
}

function campaignTotals(ws: Workspace, campaignIds: string[] | null, from: string | null, to: string | null) {
  const t = { sent: 0, opened: 0, clicked: 0, replied: 0, bounced: 0, li_invites: 0, li_accepted: 0, li_replied: 0 };
  for (const d of ws.daily) {
    if (campaignIds && !campaignIds.includes(d.campaign_id)) continue;
    if (from && d.date < from) continue;
    if (to && d.date > to) continue;
    t.sent += d.sent; t.opened += d.opened; t.clicked += d.clicked; t.replied += d.replied; t.bounced += d.bounced;
    t.li_invites += d.li_invites; t.li_accepted += d.li_accepted; t.li_replied += d.li_replied;
  }
  return t;
}

function channelStats(t: ReturnType<typeof campaignTotals>) {
  return {
    email: { sent: t.sent, opened: t.opened, clicked: t.clicked, replied: t.replied, bounced: t.bounced, open_rate: pct(t.opened, t.sent), click_rate: pct(t.clicked, t.sent), reply_rate: pct(t.replied, t.sent), bounce_rate: pct(t.bounced, t.sent) },
    linkedin: { invitations_sent: t.li_invites, invitations_accepted: t.li_accepted, replied: t.li_replied, acceptance_rate: pct(t.li_accepted, t.li_invites), reply_rate: pct(t.li_replied, t.li_invites) },
  };
}

function campaignOut(ws: Workspace, id: string) {
  const c = ws.campaigns.find((x) => x.id === id);
  if (!c) return null;
  const { list_ids, ...rest } = c;
  const enrolled = ws.enrollments.filter((e) => e.campaign_id === c.id);
  return {
    ...rest,
    prospect_list_ids: list_ids,
    prospect_lists: list_ids.map((lid) => ({ id: lid, name: ws.lists.find((l) => l.id === lid)?.name ?? null })),
    enrolled_count: enrolled.length,
    active_count: enrolled.filter((e) => e.enrollment_status === "active").length,
  };
}

function chatOut(ws: Workspace, id: string) {
  const c = ws.chats.find((x) => x.id === id);
  if (!c) return null;
  const p = ws.prospects.find((x) => x.id === c.prospect_id);
  const last = ws.messages.filter((m) => m.chat_id === c.id).sort((a, b) => (a.sent_at < b.sent_at ? 1 : -1))[0];
  return { ...c, prospect_name: p?.full_name ?? null, company_name: p?.company_name ?? null, last_message: last ? { direction: last.direction, text: last.text, sent_at: last.sent_at } : null };
}

function enroll(ws: Workspace, campaignId: string, prospectIds: string[], source: string) {
  let enrolled = 0;
  let already = 0;
  let reactivated = 0;
  for (const pid of prospectIds) {
    const existing = ws.enrollments.find((e) => e.campaign_id === campaignId && e.prospect_id === pid);
    if (existing) {
      if (existing.enrollment_status === "removed") { existing.enrollment_status = "active"; reactivated++; } else already++;
      continue;
    }
    ws.enrollments.push({ id: newId(ws), campaign_id: campaignId, prospect_id: pid, enrollment_status: "active", source, added_at: tick(ws) });
    enrolled++;
  }
  return { enrolled, already_enrolled: already, reactivated };
}

function moveDeal(ws: Workspace, deal: Deal, stage: DealStage): Result {
  if (stage.type === "won" && deal.contact_ids.length === 0) {
    return fail(400, "deal_contact_required", "A deal needs at least one linked contact before it can be won. Link one with add_deal_prospect, then retry.");
  }
  const from = deal.stage_id;
  deal.stage_id = stage.id;
  deal.pipeline_id = stage.pipeline_id;
  deal.status = stage.type;
  deal.updated_at = tick(ws);
  ws.dealEvents.push({ id: newId(ws), deal_id: deal.id, from_stage_id: from, to_stage_id: stage.id, amount_at_change: deal.amount, changed_by: "api_key", changed_at: deal.updated_at });
  return ok({ data: dealOut(ws, deal) });
}

function taskVersionGuard(task: Task, body: Record<string, unknown>): Result | null {
  if (body.expectedVersion !== task.updatedAt) {
    return fail(409, "version_conflict", "expectedVersion does not match the task's current updatedAt. Re-read the task and retry with its updatedAt.", { data: task });
  }
  return null;
}

function createSourcedList(ws: Workspace, body: Record<string, unknown>, provider: string): Result {
  const name = String(body.list_name ?? "").trim();
  if (!name) return fail(400, "list_name_required", "list_name is required.");
  const id = newId(ws);
  const now = tick(ws);
  ws.lists.push({ id, name, status: "processing", search_source: provider, member_ids: [], created_at: now, updated_at: now });
  return ok({ data: { id, list_id: id, name, status: "processing", provider, message: "List build started. It fills asynchronously." } }, 202);
}

// ── routes ─────────────────────────────────────────────────────────────────

const routes: Route[] = [];

function route(op: string, spec: string, handler: Handler, write = false): void {
  const [method, path] = spec.split(" ");
  routes.push({ op, method, parts: path.split("/").filter(Boolean), write, handler });
}

// Workspace profile and identity
route("get_workspace_profile", "GET /workspace-profile-settings", ({ ws }) => ok({ data: ws.profile }));
route("update_workspace_profile", "PUT /workspace-profile-settings", ({ ws, body }) => {
  ws.profile = { ...ws.profile, ...body };
  return ok({ data: ws.profile });
}, true);
route("get_current_workspace", "GET /api-keys/verify", ({ ws }) => ok({ data: ws.info }));
route("list_workspace_members", "GET /workspace/members", ({ ws }) => ok({ data: ws.members }));
route("list_workspace_roles", "GET /workspace/roles", () => ok({ data: [{ key: "owner" }, { key: "admin" }, { key: "member" }] }));
route("get_workspace_wallet", "GET /billing/workspace-wallet", ({ ws }) => ok({ data: ws.wallet, billingEnabled: true }));
route("list_custom_fields", "GET /custom-fields", ({ ws }) => ok({ data: ws.customFields }));

// Prospects
route("list_prospects", "GET /prospects", ({ ws, q }) => {
  const titles = q.getAll("titles");
  const countries = q.getAll("countries").map(fold);
  const industries = q.getAll("industries").map(fold);
  let items = ws.prospects.filter((p) =>
    matches(`${p.full_name} ${p.email} ${p.title}`, q.get("search")) &&
    (!q.get("status") || p.status === q.get("status")) &&
    (!q.get("organization_id") || p.organization_id === q.get("organization_id")) &&
    (titles.length === 0 || titles.some((t) => fold(p.title).includes(fold(t)))) &&
    (countries.length === 0 || countries.includes(fold(p.country))) &&
    (industries.length === 0 || industries.includes(fold(ws.organizations.find((o) => o.id === p.organization_id)?.industry))));
  items = sortBy(items, q.get("sortBy"), q.get("sortOrder"), "created_at");
  const page = paginate(items, q);
  return ok({ ...page, data: page.data.map(prospectOut) });
});
route("get_prospect", "GET /prospects/:id", ({ ws, p }) => {
  const x = ws.prospects.find((r) => r.id === p.id);
  return x ? ok({ data: prospectOut(x) }) : notFound("Prospect", p.id);
});
route("create_prospect", "POST /prospects", ({ ws, body }) => {
  const email = typeof body.email === "string" ? body.email.toLowerCase() : null;
  const existing = email ? ws.prospects.find((r) => r.email.toLowerCase() === email) : undefined;
  if (existing) return ok({ data: prospectOut(existing), deduplicated: true });
  const org = ws.organizations.find((o) => o.id === body.organization_id);
  if (body.organization_id && !org) return notFound("Organization", String(body.organization_id));
  const first = String(body.first_name ?? "");
  const last = String(body.last_name ?? "");
  if (!first && !last && !email) return fail(400, "validation_error", "Give at least a name or an email.");
  const now = tick(ws);
  const created: Prospect = {
    id: newId(ws), first_name: first, last_name: last, full_name: `${first} ${last}`.trim(), email: email ?? "", title: String(body.title ?? ""), seniority: String(body.seniority ?? ""),
    phone_number: typeof body.phone_number === "string" ? body.phone_number : null, linkedin_url: String(body.linkedin_url ?? ""), linkedin_slug: "", organization_id: org?.id ?? null, company_name: org?.name ?? null,
    country: String(body.country ?? org?.country ?? ""), city: String(body.city ?? org?.city ?? ""), status: (body.status as Prospect["status"]) ?? "prospect", stage_key: "new", relationship: null,
    notes: typeof body.notes === "string" ? body.notes : null, created_at: now, updated_at: now,
  };
  ws.prospects.push(created);
  return ok({ data: prospectOut(created) }, 201);
}, true);
route("update_prospect", "PATCH /prospects/:id", ({ ws, p, body }) => {
  const x = ws.prospects.find((r) => r.id === p.id);
  if (!x) return notFound("Prospect", p.id);
  if (body.organization_id && !ws.organizations.some((o) => o.id === body.organization_id)) return notFound("Organization", String(body.organization_id));
  Object.assign(x, body);
  x.full_name = `${x.first_name} ${x.last_name}`.trim();
  if (body.organization_id) x.company_name = ws.organizations.find((o) => o.id === body.organization_id)?.name ?? x.company_name;
  x.updated_at = tick(ws);
  return ok({ data: prospectOut(x) });
}, true);
route("list_prospect_campaigns", "GET /prospects/:id/campaigns", ({ ws, p }) => {
  if (!ws.prospects.some((r) => r.id === p.id)) return notFound("Prospect", p.id);
  return ok({ data: ws.enrollments.filter((e) => e.prospect_id === p.id).map((e) => {
    const c = ws.campaigns.find((x) => x.id === e.campaign_id);
    return { campaign_id: e.campaign_id, campaign_name: c?.name, campaign_status: c?.status, enrollment_status: e.enrollment_status, source: e.source, added_at: e.added_at };
  }) });
});
route("search_workspace", "GET /search", ({ ws, q }) => {
  const text = q.get("q") ?? "";
  if (text.trim().length < 2) return ok({ query: text, groups: [] });
  const limit = Math.min(20, Number(q.get("limit") ?? 5) || 5);
  const types = q.getAll("types");
  const group = (type: string, hits: { id: string; title: string; subtitle: string | null }[]) => ({ type, total: hits.length, hits: hits.slice(0, limit).map((h) => ({ ...h, meta: null, href: `/${type}s/${h.id}` })) });
  const groups = [
    group("person", ws.prospects.filter((p) => matches(`${p.full_name} ${p.email}`, text)).map((p) => ({ id: p.id, title: p.full_name, subtitle: `${p.title} · ${p.company_name}` }))),
    group("organization", ws.organizations.filter((o) => matches(`${o.name} ${o.primary_domain}`, text)).map((o) => ({ id: o.id, title: o.name, subtitle: o.industry }))),
    group("deal", ws.deals.filter((d) => matches(d.name, text)).map((d) => ({ id: d.id, title: d.name, subtitle: `${d.amount} ${d.currency}` }))),
    group("list", ws.lists.filter((l) => matches(l.name, text)).map((l) => ({ id: l.id, title: l.name, subtitle: `${l.member_ids.length} people` }))),
    group("campaign", ws.campaigns.filter((c) => matches(c.name, text)).map((c) => ({ id: c.id, title: c.name, subtitle: c.status }))),
    group("task", ws.tasks.filter((t) => matches(t.title, text)).map((t) => ({ id: t.id, title: t.title, subtitle: t.status }))),
  ].filter((g) => (types.length === 0 || types.includes(g.type)) && g.total > 0);
  return ok({ query: text, groups });
});

// Prospect lists
route("list_prospect_lists", "GET /prospect-lists", ({ ws, q }) => {
  const page = paginate(sortBy(ws.lists, null, null, "created_at"), q);
  return ok({ ...page, data: page.data.map((l) => listOut(ws, l.id)) });
});
route("search_prospect_lists", "POST /prospect-lists/search", ({ ws, body, q }) => {
  const cfg = (body.search_config ?? {}) as Record<string, unknown>;
  const titles = strings(cfg.titles);
  const countries = strings(cfg.countries).map(fold);
  const industries = strings(cfg.industries).map(fold);
  const items = ws.prospects.filter((p) =>
    (titles.length === 0 || titles.some((t) => fold(p.title).includes(fold(t)))) &&
    (countries.length === 0 || countries.includes(fold(p.country))) &&
    (industries.length === 0 || industries.includes(fold(ws.organizations.find((o) => o.id === p.organization_id)?.industry))) &&
    (!cfg.status || p.status === cfg.status) && (!cfg.organization_id || p.organization_id === cfg.organization_id));
  const paging = new URLSearchParams(q);
  if (body.page) paging.set("page", String(body.page));
  if (body.pageSize) paging.set("pageSize", String(body.pageSize));
  const page = paginate(items, paging);
  return ok({ ...page, data: page.data.map(prospectOut) });
});
route("get_prospect_list", "GET /prospect-lists/:id", ({ ws, p }) => {
  const out = listOut(ws, p.id);
  return out ? ok({ data: out }) : notFound("Prospect list", p.id);
});
route("create_prospect_list", "POST /prospect-lists", ({ ws, body }) => {
  const name = String(body.list_name ?? "").trim();
  if (!name) return fail(400, "list_name_required", "list_name is required.");
  const now = tick(ws);
  const id = newId(ws);
  ws.lists.push({ id, name, status: "completed", search_source: String(body.search_source ?? "platform"), member_ids: [], created_at: now, updated_at: now });
  return ok({ data: listOut(ws, id) }, 201);
}, true);
route("list_prospect_list_members", "GET /prospect-lists/:id/prospects", ({ ws, p, q }) => {
  const list = ws.lists.find((l) => l.id === p.id);
  if (!list) return notFound("Prospect list", p.id);
  const statuses = q.getAll("status");
  let items = list.member_ids.map((id) => ws.prospects.find((x) => x.id === id)).filter((x): x is Prospect => Boolean(x))
    .filter((x) => matches(`${x.full_name} ${x.email}`, q.get("search")) && (statuses.length === 0 || statuses.includes(x.status)));
  items = sortBy(items, q.get("sortBy"), q.get("sortOrder"), "created_at");
  const page = paginate(items, q);
  return ok({ ...page, data: page.data.map(prospectOut) });
});
route("list_prospect_list_member_ids", "GET /prospect-lists/:id/prospects/ids", ({ ws, p, q }) => {
  const list = ws.lists.find((l) => l.id === p.id);
  if (!list) return notFound("Prospect list", p.id);
  const statuses = q.getAll("status");
  const ids = list.member_ids.filter((id) => { const x = ws.prospects.find((r) => r.id === id); return x && matches(`${x.full_name} ${x.email}`, q.get("search")) && (statuses.length === 0 || statuses.includes(x.status)); });
  return ok({ ids, count: ids.length, truncated: false });
});
route("add_prospects_to_list", "POST /prospect-lists/:id/prospects", ({ ws, p, body }) => {
  const list = ws.lists.find((l) => l.id === p.id);
  if (!list) return notFound("Prospect list", p.id);
  const ids = strings(body.prospect_ids);
  const unknown = ids.filter((id) => !ws.prospects.some((x) => x.id === id));
  if (unknown.length > 0) return fail(404, "prospect_not_found", `Unknown prospect ids: ${unknown.join(", ")}`);
  const added = ids.filter((id) => !list.member_ids.includes(id));
  list.member_ids.push(...added);
  list.updated_at = tick(ws);
  return ok({ data: { added: added.length, already_in_list: ids.length - added.length, prospect_count: list.member_ids.length } });
}, true);
route("remove_prospects_from_list", "DELETE /prospect-lists/:id/prospects", ({ ws, p, body }) => {
  const list = ws.lists.find((l) => l.id === p.id);
  if (!list) return notFound("Prospect list", p.id);
  const ids = strings(body.prospect_ids);
  const before = list.member_ids.length;
  list.member_ids = list.member_ids.filter((id) => !ids.includes(id));
  list.updated_at = tick(ws);
  return ok({ data: { removed: before - list.member_ids.length, prospect_count: list.member_ids.length } });
}, true);
route("auto_create_prospect_list", "POST /prospect-lists/auto/create-list", ({ ws, body }) => createSourcedList(ws, body, String(body.provider ?? "getleads")), true);
route("getleads_create_list", "POST /getleads/people/create-list", ({ ws, body }) => createSourcedList(ws, body, "getleads"), true);
route("explorium_create_list", "POST /explorium/people/create-list", ({ ws, body }) => createSourcedList(ws, body, "explorium"), true);
route("apollo_create_list", "POST /apollo/people/create-list", ({ ws, body }) => createSourcedList(ws, body, "apollo"), true);

// Organizations
route("list_organizations", "GET /organizations", ({ ws, q }) => {
  const industries = q.getAll("industry").map(fold);
  let items = ws.organizations.filter((o) => matches(`${o.name} ${o.primary_domain}`, q.get("search")) && (industries.length === 0 || industries.includes(fold(o.industry))) && (!q.get("country") || fold(o.country) === fold(q.get("country"))));
  items = sortBy(items, q.get("sortBy"), q.get("sortOrder"), "created_at");
  return ok(paginate(items, q));
});
route("preview_organization_search", "POST /organizations/search", () => ok({ data: [], provider: "getleads", attempts: [{ provider: "getleads", count: 0 }], credits_charged: 1 }), true);
route("list_organization_people_ids", "POST /organizations/people-ids", ({ ws, body }) => {
  const orgIds = strings(body.organization_ids ?? body.ids);
  const ids = ws.prospects.filter((x) => orgIds.includes(x.organization_id ?? "")).map((x) => x.id);
  return ok({ ids, truncated: false, organizations: orgIds.map((id) => ({ id, name: ws.organizations.find((o) => o.id === id)?.name ?? null, count: ws.prospects.filter((x) => x.organization_id === id).length })) });
});
route("get_organization", "GET /organizations/:id", ({ ws, p }) => {
  const o = ws.organizations.find((x) => x.id === p.id);
  return o ? ok({ data: { ...o, people_count: ws.prospects.filter((x) => x.organization_id === o.id).length } }) : notFound("Organization", p.id);
});
route("update_organization", "PATCH /organizations/:id", ({ ws, p, body }) => {
  const o = ws.organizations.find((x) => x.id === p.id);
  if (!o) return notFound("Organization", p.id);
  Object.assign(o, body);
  o.updated_at = tick(ws);
  return ok({ data: o });
}, true);

// Campaigns
route("list_campaigns", "GET /campaigns", ({ ws, q }) => {
  let items = ws.campaigns.filter((c) => matches(c.name, q.get("search")) && (!q.get("status") || c.status === q.get("status")));
  items = sortBy(items, q.get("sortBy"), q.get("sortOrder"), "created_at");
  const page = paginate(items, q);
  return ok({ ...page, data: page.data.map((c) => campaignOut(ws, c.id)) });
});
route("get_campaign", "GET /campaigns/:id", ({ ws, p }) => {
  const out = campaignOut(ws, p.id);
  return out ? ok({ data: out }) : notFound("Campaign", p.id);
});
route("get_campaign_stats", "GET /campaigns/:id/stats", ({ ws, p }) => {
  if (!ws.campaigns.some((c) => c.id === p.id)) return notFound("Campaign", p.id);
  const enrolled = ws.enrollments.filter((e) => e.campaign_id === p.id);
  return ok({ data: { campaign_id: p.id, rates_unit: "percent", ...channelStats(campaignTotals(ws, [p.id], null, null)), executions: { total: enrolled.length, active: enrolled.filter((e) => e.enrollment_status === "active").length, finished: enrolled.filter((e) => e.enrollment_status === "finished").length } } });
});
const transition = (op: string, verb: string, from: string[], to: string): void =>
  route(op, `${verb === "launch" ? "POST" : "PATCH"} /campaigns/:id/${verb}`, ({ ws, p }) => {
    const c = ws.campaigns.find((x) => x.id === p.id);
    if (!c) return notFound("Campaign", p.id);
    if (!from.includes(c.status)) return fail(409, "invalid_transition", `Campaign is ${c.status}; ${verb} needs a campaign that is ${from.join(" or ")}.`);
    if (verb === "launch") {
      const audience = c.list_ids.flatMap((id) => ws.lists.find((l) => l.id === id)?.member_ids ?? []);
      const manual = ws.enrollments.filter((e) => e.campaign_id === c.id).length;
      if (audience.length + manual === 0) return fail(400, "no_audience", "This campaign has no audience. Attach a prospect list (attach_campaign_audience_list) or add people, then launch.");
      enroll(ws, c.id, audience, "list");
      c.started_at = tick(ws);
    }
    c.status = to;
    c.updated_at = tick(ws);
    return ok({ data: campaignOut(ws, c.id) });
  }, true);
transition("launch_campaign", "launch", ["draft"], "active");
transition("pause_campaign", "pause", ["active"], "paused");
transition("resume_campaign", "resume", ["paused"], "active");
transition("stop_campaign", "stop", ["active", "paused"], "stopped");
transition("archive_campaign", "archive", ["draft", "paused", "completed", "stopped"], "archived");
route("get_campaign_audience", "GET /campaigns/:id/audience", ({ ws, p }) => {
  const c = ws.campaigns.find((x) => x.id === p.id);
  if (!c) return notFound("Campaign", p.id);
  const enrolled = ws.enrollments.filter((e) => e.campaign_id === c.id);
  return ok({ data: {
    lists: c.list_ids.map((id) => ({ id, name: ws.lists.find((l) => l.id === id)?.name, inclusion_type: "included", member_count: ws.lists.find((l) => l.id === id)?.member_ids.length ?? 0 })),
    rollup: { in_campaign: enrolled.length, active: enrolled.filter((e) => e.enrollment_status === "active").length, finished: enrolled.filter((e) => e.enrollment_status === "finished").length, removed: enrolled.filter((e) => e.enrollment_status === "removed").length, manual: enrolled.filter((e) => e.source === "manual").length },
    editable: c.status !== "archived", enrolls_immediately: c.status === "active" || c.status === "paused",
  } });
});
route("list_campaign_audience_prospects", "GET /campaigns/:id/audience/prospects", ({ ws, p, q }) => {
  if (!ws.campaigns.some((c) => c.id === p.id)) return notFound("Campaign", p.id);
  const rows = ws.enrollments.filter((e) => e.campaign_id === p.id && (!q.get("status") || e.enrollment_status === q.get("status")) && (!q.get("source") || e.source === q.get("source")))
    .map((e) => ({ e, person: ws.prospects.find((x) => x.id === e.prospect_id) }))
    .filter((r) => r.person && matches(`${r.person.full_name} ${r.person.email}`, q.get("search")))
    .map((r) => ({ prospect_id: r.e.prospect_id, full_name: r.person?.full_name, email: r.person?.email, enrollment_status: r.e.enrollment_status, source: r.e.source, added_at: r.e.added_at }));
  return ok(paginate(rows, q));
});
route("add_campaign_audience_prospects", "POST /campaigns/:id/audience/prospects", ({ ws, p, body }) => {
  const c = ws.campaigns.find((x) => x.id === p.id);
  if (!c) return notFound("Campaign", p.id);
  if (c.status === "archived" || c.status === "completed" || c.status === "stopped") return fail(409, "audience_locked", `Campaign is ${c.status}; its audience can no longer change.`);
  const ids = [...strings(body.prospect_ids), ...ws.prospects.filter((x) => strings(body.organization_ids).includes(x.organization_id ?? "") || strings(body.stage_keys).includes(x.stage_key)).map((x) => x.id)];
  if (ids.length === 0) return fail(400, "validation_error", "Give at least one of prospect_ids, organization_ids or stage_keys.");
  const unknown = ids.filter((id) => !ws.prospects.some((x) => x.id === id));
  if (unknown.length > 0) return fail(404, "prospect_not_found", `Unknown prospect ids: ${unknown.join(", ")}`);
  return ok({ data: enroll(ws, c.id, [...new Set(ids)], "manual") });
}, true);
route("attach_campaign_audience_list", "POST /campaigns/:id/audience/lists", ({ ws, p, body }) => {
  const c = ws.campaigns.find((x) => x.id === p.id);
  const list = ws.lists.find((l) => l.id === body.prospect_list_id);
  if (!c) return notFound("Campaign", p.id);
  if (!list) return notFound("Prospect list", String(body.prospect_list_id));
  if (!c.list_ids.includes(list.id)) c.list_ids.push(list.id);
  const result = c.status !== "draft" && body.enroll_now !== false ? enroll(ws, c.id, list.member_ids, "list") : { enrolled: 0, already_enrolled: 0, reactivated: 0 };
  c.updated_at = tick(ws);
  return ok({ data: { campaign_id: c.id, prospect_list_id: list.id, inclusion_type: body.inclusion_type ?? "included", ...result } });
}, true);
route("get_campaign_launch_preflight", "GET /campaigns/:id/launch/preflight", ({ ws, p }) => {
  const c = ws.campaigns.find((x) => x.id === p.id);
  if (!c) return notFound("Campaign", p.id);
  const audience = c.list_ids.flatMap((id) => ws.lists.find((l) => l.id === id)?.member_ids ?? []).length;
  return ok({ data: { audience, reachable: audience, unreachable: 0, required_channels: [c.channel] } });
});

// Deals
route("list_deal_pipelines", "GET /deals/pipelines", ({ ws }) => ok({ data: ws.dealPipelines.map((p) => ({ ...p, stages: p.stages.map((s) => ({ ...s, rule_count: 0 })) })) }));
route("get_deal_board_totals", "GET /deals/board-totals", ({ ws, q }) => {
  const pipeline = ws.dealPipelines.find((p) => p.id === q.get("pipeline_id"));
  if (!pipeline) return notFound("Deal pipeline", String(q.get("pipeline_id")));
  const data: Record<string, unknown> = {};
  for (const stage of pipeline.stages) {
    const deals = ws.deals.filter((d) => d.stage_id === stage.id && (!q.get("status") || d.status === q.get("status")) && (!q.get("owner_id") || d.owner_id === q.get("owner_id")) && (!q.get("organization_id") || d.organization_id === q.get("organization_id")) && matches(d.name, q.get("search")));
    const amount = deals.reduce((sum, d) => sum + (d.amount ?? 0), 0);
    data[stage.id] = { count: deals.length, sums: deals.length > 0 ? [{ currency: "EUR", amount, weighted: Math.round(amount * stage.win_probability) / 100 }] : [] };
  }
  return ok({ data });
});
route("list_deals", "GET /deals", ({ ws, q }) => {
  const hasClose = q.get("has_close_date");
  let items = ws.deals.filter((d) =>
    (!q.get("pipeline_id") || d.pipeline_id === q.get("pipeline_id")) && (!q.get("stage_id") || d.stage_id === q.get("stage_id")) && (!q.get("status") || d.status === q.get("status")) &&
    (!q.get("owner_id") || d.owner_id === q.get("owner_id")) && (!q.get("organization_id") || d.organization_id === q.get("organization_id")) &&
    (!q.get("prospect_id") || d.contact_ids.includes(String(q.get("prospect_id")))) && matches(d.name, q.get("search")) &&
    (!q.get("close_date_from") || (d.close_date !== null && d.close_date >= String(q.get("close_date_from")))) &&
    (!q.get("close_date_to") || (d.close_date !== null && d.close_date <= String(q.get("close_date_to")))) &&
    (hasClose === null || (hasClose === "true") === (d.close_date !== null)));
  items = sortBy(items, q.get("sortBy"), q.get("sortOrder") ?? "desc", "created_at");
  const page = paginate(items, q);
  return ok({ ...page, data: page.data.map((d) => dealOut(ws, d)) });
});
route("create_deal", "POST /deals", ({ ws, body }) => {
  const name = String(body.name ?? "").trim();
  if (!name) return fail(400, "validation_error", "name is required.");
  if (typeof body.close_date === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(body.close_date)) return fail(422, "invalid_close_date", `close_date "${body.close_date}" is not a date. Use YYYY-MM-DD, for example 2026-12-31.`);
  const pipeline = body.pipeline_id ? ws.dealPipelines.find((p) => p.id === body.pipeline_id) : ws.dealPipelines.find((p) => p.is_default);
  if (!pipeline) return notFound("Deal pipeline", String(body.pipeline_id));
  const stage = body.stage_id ? stageOf(ws, String(body.stage_id)) : pipeline.stages[0];
  if (!stage) return notFound("Deal stage", String(body.stage_id));
  if (body.organization_id && !ws.organizations.some((o) => o.id === body.organization_id)) return notFound("Organization", String(body.organization_id));
  const contacts = strings(body.prospect_ids);
  if (contacts.some((id) => !ws.prospects.some((x) => x.id === id))) return fail(404, "prospect_not_found", "One of prospect_ids is not a prospect of this workspace.");
  const now = tick(ws);
  const deal: Deal = {
    id: newId(ws), name, amount: typeof body.amount === "number" ? body.amount : null, currency: String(body.currency ?? "EUR"), close_date: typeof body.close_date === "string" ? body.close_date : null,
    probability: typeof body.probability === "number" ? body.probability : null, pipeline_id: stage.pipeline_id, stage_id: stage.id, status: stage.type, owner_id: typeof body.owner_id === "string" ? body.owner_id : null,
    organization_id: typeof body.organization_id === "string" ? body.organization_id : null, description: typeof body.description === "string" ? body.description : null, lost_reason: null, contact_ids: contacts,
    source: String(body.source ?? "manual"), created_at: now, updated_at: now,
  };
  ws.deals.push(deal);
  return ok({ data: dealOut(ws, deal) }, 201);
}, true);
route("get_deal", "GET /deals/:id", ({ ws, p }) => {
  const d = ws.deals.find((x) => x.id === p.id);
  return d ? ok({ data: dealOut(ws, d) }) : notFound("Deal", p.id);
});
route("update_deal", "PATCH /deals/:id", ({ ws, p, body }) => {
  const d = ws.deals.find((x) => x.id === p.id);
  if (!d) return notFound("Deal", p.id);
  if (typeof body.close_date === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(body.close_date)) return fail(422, "invalid_close_date", `close_date "${body.close_date}" is not a date. Use YYYY-MM-DD.`);
  for (const key of ["name", "amount", "currency", "close_date", "probability", "owner_id", "organization_id", "description", "lost_reason"] as const) {
    if (key in body) (d as unknown as Record<string, unknown>)[key] = body[key];
  }
  d.updated_at = tick(ws);
  return ok({ data: dealOut(ws, d) });
}, true);
route("move_deal", "POST /deals/:id/move", ({ ws, p, body }) => {
  const d = ws.deals.find((x) => x.id === p.id);
  if (!d) return notFound("Deal", p.id);
  const stage = stageOf(ws, String(body.stage_id));
  if (!stage) return fail(404, "stage_not_found", `No deal stage has id ${String(body.stage_id)}. List stages with list_deal_pipelines.`);
  return moveDeal(ws, d, stage);
}, true);
const closeDeal = (op: string, verb: "win" | "lose", type: "won" | "lost"): void =>
  route(op, `POST /deals/:id/${verb}`, ({ ws, p, body }) => {
    const d = ws.deals.find((x) => x.id === p.id);
    if (!d) return notFound("Deal", p.id);
    if (d.status !== "open") return fail(409, "deal_already_closed", `This deal is already ${d.status}.`);
    const stage = ws.dealPipelines.find((x) => x.id === d.pipeline_id)?.stages.find((s) => s.type === type) as DealStage;
    const result = moveDeal(ws, d, stage);
    if (result.status === 200 && type === "lost" && typeof body.lost_reason === "string") d.lost_reason = body.lost_reason;
    return result.status === 200 ? ok({ data: dealOut(ws, d) }) : result;
  }, true);
closeDeal("win_deal", "win", "won");
closeDeal("lose_deal", "lose", "lost");
route("list_deal_stage_events", "GET /deals/:id/stage-events", ({ ws, p }) => ok({ data: ws.dealEvents.filter((e) => e.deal_id === p.id).sort((a, b) => (a.changed_at < b.changed_at ? 1 : -1)) }));
route("add_deal_prospect", "POST /deals/:id/prospects", ({ ws, p, body }) => {
  const d = ws.deals.find((x) => x.id === p.id);
  if (!d) return notFound("Deal", p.id);
  const person = ws.prospects.find((x) => x.id === body.prospect_id);
  if (!person) return notFound("Prospect", String(body.prospect_id));
  if (!d.contact_ids.includes(person.id)) {
    if (body.is_primary === true) d.contact_ids.unshift(person.id); else d.contact_ids.push(person.id);
  }
  d.updated_at = tick(ws);
  return ok({ data: dealOut(ws, d).contacts });
}, true);

// Prospect funnels
route("pipeline_list_pipelines", "GET /pipeline/pipelines", ({ ws }) => ok({ data: ws.funnels.map(({ stages: _s, ...rest }) => { void _s; return rest; }) }));
route("pipeline_get_pipeline", "GET /pipeline/pipelines/:id", ({ ws, p }) => {
  const f = ws.funnels.find((x) => x.id === p.id);
  return f ? ok({ data: f }) : notFound("Pipeline", p.id);
});
route("pipeline_list_stages", "GET /pipeline/stages", ({ ws, q }) => ok({ data: ws.funnels.filter((f) => !q.get("pipelineId") || f.id === q.get("pipelineId")).flatMap((f) => f.stages.map((s) => ({ ...s, prospect_count: ws.prospects.filter((x) => x.stage_key === s.key).length }))) }));
route("pipeline_get_prospect_journey", "GET /pipeline/journey", ({ ws, q }) => {
  const person = ws.prospects.find((x) => x.id === q.get("prospect_id"));
  if (!person) return notFound("Prospect", String(q.get("prospect_id")));
  const stage = ws.funnels[0].stages.find((s) => s.key === person.stage_key);
  return ok({ data: { current: stage ? { stage_id: stage.id, key: stage.key, label: stage.label, pipeline: ws.funnels[0].name } : null, entry: { at: person.created_at }, steps: [], pipelines_visited: [ws.funnels[0].id], truncated: false } });
});

// Tasks
route("tasks.list", "GET /tasks", ({ ws, q }) => {
  const statuses = q.getAll("status");
  const limit = Math.min(200, Math.max(1, Number(q.get("limit") ?? 50) || 50));
  const items = ws.tasks.filter((t) =>
    (!q.get("prospectId") || t.prospectId === q.get("prospectId")) && (statuses.length === 0 || statuses.includes(t.status)) &&
    (!q.get("assigneeUserId") || t.assigneeUserId === q.get("assigneeUserId")) && (!q.get("assigneeAgent") || t.assigneeAgent === q.get("assigneeAgent")) &&
    (!q.get("sessionId") || t.sessionId === q.get("sessionId")) && (!q.get("cursor") || t.createdAt < String(q.get("cursor"))))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return ok({ data: items.slice(0, limit) });
});
route("tasks.create_suggestion", "POST /tasks", ({ ws, body }) => {
  const title = String(body.title ?? "").trim();
  if (!title) return fail(400, "validation_error", "title is required.");
  if (body.prospectId && !ws.prospects.some((x) => x.id === body.prospectId)) return notFound("Prospect", String(body.prospectId));
  const now = tick(ws);
  const task: Task = {
    id: newId(ws), title, description: typeof body.description === "string" ? body.description : null, status: "suggested", priority: String(body.priority ?? "medium"),
    assigneeType: String(body.assigneeType ?? (body.assigneeUserId ? "user" : body.assigneeAgent ? "agent" : "unassigned")), assigneeUserId: typeof body.assigneeUserId === "string" ? body.assigneeUserId : null,
    assigneeAgent: typeof body.assigneeAgent === "string" ? body.assigneeAgent : null, executionMode: String(body.executionMode ?? "manual"), dueAt: typeof body.dueAt === "string" ? body.dueAt : null,
    prospectId: typeof body.prospectId === "string" ? body.prospectId : null, sessionId: typeof body.sessionId === "string" ? body.sessionId : null, sourceType: String(body.sourceType ?? "agent"), createdAt: now, updatedAt: now,
  };
  ws.tasks.push(task);
  return ok({ data: task }, 201);
}, true);
route("tasks.get", "GET /tasks/:id", ({ ws, p }) => {
  const t = ws.tasks.find((x) => x.id === p.id);
  return t ? ok({ data: t }) : notFound("Task", p.id);
});
route("tasks.get_thread", "GET /tasks/:id/thread", () => ok({ data: null, contact: null }));
route("tasks.update", "PATCH /tasks/:id", ({ ws, p, body }) => {
  const t = ws.tasks.find((x) => x.id === p.id);
  if (!t) return notFound("Task", p.id);
  const conflict = taskVersionGuard(t, body);
  if (conflict) return conflict;
  if (body.status === "approved" || body.status === "rejected") return fail(403, "human_review_required", "Only a signed-in human can approve or reject a task.");
  if (body.status === "completed" && t.status === "suggested") return fail(409, "invalid_transition", "A suggested task must be approved by a human before it can be completed.");
  for (const key of ["title", "description", "priority", "assigneeType", "assigneeUserId", "assigneeAgent", "executionMode", "dueAt", "status"] as const) {
    if (key in body) (t as unknown as Record<string, unknown>)[key] = body[key];
  }
  t.updatedAt = tick(ws);
  return ok({ data: t });
}, true);
for (const verb of ["approve", "reject"]) {
  route(`tasks.${verb}`, `POST /tasks/:id/${verb}`, () => fail(403, "human_review_required", "Only a signed-in human can approve or reject a task."), true);
}

// Meeting hub
route("meetings.list", "GET /meeting-hub/sessions", ({ ws, q }) => {
  const limit = Math.min(100, Math.max(1, Number(q.get("limit") ?? 50) || 50));
  const items = ws.sessions.filter((s) =>
    (!q.get("prospectId") || s.prospectId === q.get("prospectId")) && (!q.get("status") || s.status === q.get("status")) && matches(s.title, q.get("search")) &&
    (!q.get("from") || s.startedAt >= String(q.get("from"))) && (!q.get("to") || s.startedAt <= String(q.get("to")).replace(/^(\d{4}-\d{2}-\d{2})$/, "$1T23:59:59Z")) &&
    (!q.get("cursor") || s.startedAt < String(q.get("cursor"))));
  const pageItems = items.slice(0, limit);
  return ok({
    data: pageItems.map(({ summary: _summary, ...rest }) => { void _summary; return { ...rest, hasTranscript: rest.status === "ready", hasSummary: rest.status === "ready" }; }),
    nextCursor: items.length > limit ? pageItems[pageItems.length - 1].startedAt : null,
  });
});
// The synced calendar shows the booked meetings as events.
route("meetings.list_calendar", "GET /meeting-hub/calendar", ({ ws, q }) => {
  const to = q.get("to");
  const toBound = to && to.length === 10 ? `${to}T23:59:59Z` : to;
  const limit = Math.min(250, Math.max(1, Number(q.get("limit") ?? 100) || 100));
  const items = ws.calMeetings.filter((m) => m.status !== "cancelled" && (!q.get("from") || m.start_time >= String(q.get("from"))) && (!toBound || m.start_time <= toBound))
    .map((m) => ({ id: m.id, kind: "event", title: m.title, startsAt: m.start_time, endsAt: m.end_time, status: m.status, attendees: [{ name: m.attendee_name, email: m.attendee_email }], prospectId: m.prospect_id }));
  return ok({ data: items.slice(0, limit), nextCursor: null });
});
route("meetings.get", "GET /meeting-hub/sessions/:id", ({ ws, p }) => {
  const s = ws.sessions.find((x) => x.id === p.id);
  return s ? ok({ data: { ...s, notes: ws.meetingNotes.filter((n) => n.sessionId === s.id) } }) : notFound("Meeting", p.id);
});
route("meetings.get_summary", "GET /meeting-hub/sessions/:id/summary", ({ ws, p }) => {
  const s = ws.sessions.find((x) => x.id === p.id);
  return s ? ok({ data: { sessionId: s.id, ...s.summary } }) : notFound("Meeting", p.id);
});
route("meetings.list_notes", "GET /meeting-hub/sessions/:id/notes", ({ ws, p }) => ok({ data: ws.meetingNotes.filter((n) => n.sessionId === p.id) }));
route("meetings.add_note", "POST /meeting-hub/sessions/:id/notes", ({ ws, p, body }) => {
  if (!ws.sessions.some((x) => x.id === p.id)) return notFound("Meeting", p.id);
  const note = { id: newId(ws), sessionId: p.id, body: String(body.body ?? ""), format: String(body.format ?? "text"), createdAt: tick(ws) };
  ws.meetingNotes.push(note);
  return ok({ data: note }, 201);
}, true);

// Cal.com scheduling
route("calendar_status", "GET /calendar/connection", () => ok({ data: { connected: true, baseUrl: "https://cal.max-benchmark.example", username: "halden", label: "Halden Outreach", defaultEventTypeId: 101, eventTypes: [{ id: 101, title: "Intro call", length: 30 }] } }));
route("get_availability", "GET /calendar/availability", ({ ws, q }) => {
  const start = q.get("start") ?? ws.now;
  const end = q.get("end") ?? `${addDays(ws.today, 14)}T23:59:59Z`;
  const endBound = end.length === 10 ? `${end}T23:59:59Z` : end;
  const slotsByDate: Record<string, { start: string }[]> = {};
  for (const slot of ws.slots) {
    if (slot < start || slot > endBound) continue;
    (slotsByDate[slot.slice(0, 10)] ??= []).push({ start: slot });
  }
  return ok({ data: { eventTypeId: 101, timeZone: q.get("time_zone") ?? "UTC", slotsByDate } });
});
route("get_upcoming_meetings", "GET /calendar/meetings", ({ ws, q }) => {
  const from = q.get("from") ?? ws.now;
  const to = q.get("to") ?? `${addDays(ws.today, 30)}T23:59:59Z`;
  const toBound = to.length === 10 ? `${to}T23:59:59Z` : to;
  return ok({ data: ws.calMeetings.filter((m) => m.status !== "cancelled" && m.status !== "rejected" && m.start_time >= from && m.start_time <= toBound) });
});
route("book_meeting", "POST /calendar/book", ({ ws, body }) => {
  const attendee = (body.attendee ?? {}) as Record<string, unknown>;
  const start = new Date(String(body.start));
  if (Number.isNaN(start.getTime())) return fail(422, "invalid_start", "start must be an ISO8601 UTC time, for example 2026-11-19T10:30:00Z.");
  const iso = start.toISOString().replace(".000Z", "Z");
  if (!ws.slots.includes(iso)) {
    const sameDay = ws.slots.filter((s) => s.startsWith(iso.slice(0, 10)));
    return fail(409, "slot_unavailable", `No free slot at ${iso}. Free slots that day: ${sameDay.join(", ") || "none"}. Check get_availability.`);
  }
  ws.slots = ws.slots.filter((s) => s !== iso);
  const meeting = { id: newId(ws), title: `Intro call with ${String(attendee.name ?? "")}`, start_time: iso, end_time: plusMinutes(iso, 30), status: "scheduled", attendee_name: String(attendee.name ?? ""), attendee_email: String(attendee.email ?? ""), attendee_time_zone: String(attendee.time_zone ?? "UTC"), prospect_id: typeof body.prospect_id === "string" ? body.prospect_id : null, campaign_id: null, cancellation_reason: null };
  ws.calMeetings.push(meeting);
  return ok({ data: meeting }, 201);
}, true);
route("cancel_meeting", "POST /calendar/meetings/:id/cancel", ({ ws, p, body }) => {
  const m = ws.calMeetings.find((x) => x.id === p.id);
  if (!m) return notFound("Meeting", p.id);
  if (m.status === "cancelled") return fail(409, "already_cancelled", "This meeting is already cancelled.");
  m.status = "cancelled";
  m.cancellation_reason = typeof body.reason === "string" ? body.reason : null;
  return ok({ data: m });
}, true);

// Booking pages
route("list_meeting_links", "GET /booking-links", ({ ws }) => ok({ data: ws.meetingLinks.map((l) => ({ ...l, lead_counts: { booked: ws.submissions.filter((s) => s.meeting_link_id === l.id && s.status === "booked").length, total: ws.submissions.filter((s) => s.meeting_link_id === l.id).length } })), calendars: [] }));
route("get_meeting_link", "GET /booking-links/:id", ({ ws, p }) => {
  const l = ws.meetingLinks.find((x) => x.id === p.id);
  return l ? ok({ data: l, calendars: [], team: ws.members.map((m) => ({ user_id: m.user_id, name: m.name })) }) : notFound("Meeting link", p.id);
});
route("update_meeting_link", "PATCH /booking-links/:id", ({ ws, p, body }) => {
  const l = ws.meetingLinks.find((x) => x.id === p.id);
  if (!l) return notFound("Meeting link", p.id);
  for (const key of ["title", "description", "duration_minutes", "locale", "is_active", "time_zone"] as const) {
    if (key in body) (l as unknown as Record<string, unknown>)[key] = body[key];
  }
  l.updated_at = tick(ws);
  return ok({ data: l });
}, true);
route("list_meeting_link_submissions", "GET /booking-links/:id/submissions", ({ ws, p }) => ok({ data: ws.submissions.filter((s) => s.meeting_link_id === p.id) }));

// Analytics
const dayBound = (value: string | null): string | null => (value ? isoDay(new Date(value)) : null);
route("get_analytics_overview", "GET /analytics/overview", ({ ws, q }) => {
  const from = dayBound(q.get("from"));
  const to = dayBound(q.get("to"));
  const ids = q.getAll("campaign_ids");
  const selected = ws.campaigns.filter((c) => ids.length === 0 || ids.includes(c.id));
  const totals = channelStats(campaignTotals(ws, ids.length > 0 ? ids : null, from, to));
  // Previous period: the equal-length window that ends the day before `from`.
  let previous: unknown = null;
  if (from) {
    const length = Math.round((new Date(`${to ?? ws.today}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000) + 1;
    const prevTo = addDays(from, -1);
    const prevFrom = addDays(from, -length);
    previous = { period: { from: prevFrom, to: prevTo }, totals: channelStats(campaignTotals(ws, ids.length > 0 ? ids : null, prevFrom, prevTo)) };
  }
  return ok({ data: {
    period: { from: from ?? null, to: to ?? ws.today }, rates_unit: "percent", totals, previous,
    meetings: { booked: ws.calMeetings.filter((m) => m.status !== "cancelled" && (!from || m.start_time.slice(0, 10) >= from) && (!to || m.start_time.slice(0, 10) <= to)).length },
    by_campaign: selected.map((c) => ({ campaign_id: c.id, name: c.name, status: c.status, ...channelStats(campaignTotals(ws, [c.id], from, to)) })).filter((r) => r.email.sent + r.linkedin.invitations_sent > 0),
    deals: { open: ws.deals.filter((d) => d.status === "open").length, won: ws.deals.filter((d) => d.status === "won").length, lost: ws.deals.filter((d) => d.status === "lost").length },
  } });
});
route("get_campaign_engagement_summary", "GET /analytics/campaign-summary", ({ ws, q }) => {
  const id = String(q.get("campaign_id"));
  if (!ws.campaigns.some((c) => c.id === id)) return notFound("Campaign", id);
  return ok({ data: { campaign_id: id, rates_unit: "percent", ...channelStats(campaignTotals(ws, [id], null, null)), top_links: [] } });
});
route("get_dashboard_kpis", "GET /dashboard/kpis", ({ ws }) => {
  const finished = ws.enrollments.filter((e) => e.enrollment_status === "finished").length;
  return ok({ data: { rates_unit: "percent", executions: { total: ws.enrollments.length, active: ws.enrollments.filter((e) => e.enrollment_status === "active").length, finished }, ...channelStats(campaignTotals(ws, null, null, null)), completion_pct: pct(finished, ws.enrollments.length) } });
});
route("get_funnel_stage_leads", "GET /analytics/funnel-stage", ({ ws, q }) => {
  const from = dayBound(q.get("from"));
  const to = dayBound(q.get("to"));
  const within = (iso: string) => (!from || iso.slice(0, 10) >= from) && (!to || iso.slice(0, 10) <= to);
  const stage = String(q.get("stage"));
  const name = (id: string | null) => ws.prospects.find((x) => x.id === id)?.full_name ?? null;
  const leads = stage === "meetings"
    ? ws.calMeetings.filter((m) => m.status !== "cancelled" && within(m.start_time)).map((m) => ({ prospect_id: m.prospect_id, full_name: name(m.prospect_id), last_activity_at: m.start_time }))
    : stage === "replied"
      ? ws.chats.filter((c) => within(c.last_message_at)).map((c) => ({ prospect_id: c.prospect_id, full_name: name(c.prospect_id), last_activity_at: c.last_message_at }))
      : ws.enrollments.filter((e) => within(e.added_at)).map((e) => ({ prospect_id: e.prospect_id, full_name: name(e.prospect_id), last_activity_at: e.added_at }));
  const limit = Math.min(200, Number(q.get("limit") ?? 50) || 50);
  return ok({ period: { from, to }, stage: { key: stage, label: stage, count: leads.length }, leads: leads.slice(0, limit), truncated: leads.length > limit });
});

// Enrichment
route("get_enrichment_credits", "GET /enrichment/credits", ({ ws }) => ok({ data: { cap: ws.enrichment.cap, used_today: ws.enrichment.used_today, remaining: ws.enrichment.cap - ws.enrichment.used_today } }));
route("preview_enrichment", "POST /enrichment/preview", ({ body }) => ok({ data: { count: strings(body.prospect_ids).length, estimated_credits: strings(body.prospect_ids).length * 2 } }));
route("enrich_contact_details", "POST /contact-enrichment/enrich", ({ ws, body }) => {
  const ids = body.list_id ? ws.lists.find((l) => l.id === body.list_id)?.member_ids ?? [] : strings(body.prospect_ids);
  if (ids.length === 0) return fail(400, "validation_error", "Give prospect_ids or list_id.");
  const job = { id: newId(ws), kind: "contact_enrichment", status: "pending", polls: 0, payload: { prospect_ids: ids }, result: null };
  ws.jobs.push(job);
  ws.enrichment.used_today += ids.length;
  return ok({ job_id: job.id, status: "pending", total: ids.length }, 202);
}, true);
route("get_contact_enrichment_job", "GET /contact-enrichment/jobs/:id", ({ ws, p }) => {
  const job = ws.jobs.find((j) => j.id === p.id && j.kind === "contact_enrichment");
  if (!job) return notFound("Enrichment job", p.id);
  const ids = strings(job.payload.prospect_ids);
  let enriched = 0;
  for (const id of ids) {
    const person = ws.prospects.find((x) => x.id === id);
    if (person && ws.external[id]) { person.phone_number = person.phone_number ?? ws.external[id].phone; enriched++; }
  }
  job.status = "completed";
  return ok({ job_id: job.id, status: "completed", total: ids.length, enriched_count: enriched, error_message: null });
});
for (const category of ["phones", "emails"]) {
  route(`fullenrich_${category}`, `POST /fullenrich/${category}`, ({ ws, body }) => {
    const person = ws.prospects.find((x) =>
      (typeof body.linkedin_url === "string" && x.linkedin_url.replace(/\/$/, "") === body.linkedin_url.replace(/\/$/, "")) ||
      (typeof body.email === "string" && x.email === body.email.toLowerCase()) ||
      (typeof body.person_name === "string" && fold(x.full_name) === fold(body.person_name) && (!body.company_domain || x.email.endsWith(`@${String(body.company_domain).toLowerCase()}`))));
    const job = { id: newId(ws), kind: "fullenrich", status: "pending", polls: 0, payload: { category, prospect_id: person?.id ?? null }, result: null };
    ws.jobs.push(job);
    return ok({ job_id: job.id, status: "pending", categories: [category] }, 202);
  }, true);
}
route("fullenrich_get_job", "GET /fullenrich/jobs/:id", ({ ws, p }) => {
  const job = ws.jobs.find((j) => j.id === p.id && j.kind === "fullenrich");
  if (!job) return notFound("FullEnrich job", p.id);
  const person = ws.prospects.find((x) => x.id === job.payload.prospect_id);
  job.status = "completed";
  if (!person) return ok({ job_id: job.id, status: "completed", matched: false, result: null, credits_charged: 0, error_message: null });
  const result = job.payload.category === "phones"
    ? { phones: [{ number: person.phone_number ?? ws.external[person.id]?.phone, type: "mobile", active: true }] }
    : { emails: [{ email: person.email, type: "work", status: "valid" }], best_email: person.email };
  return ok({ job_id: job.id, status: "completed", phase: "done", categories: [job.payload.category], matched: true, result, credits_charged: 1, error_message: null });
});

// LinkedIn (the workspace's own connected account)
const profileOut = (pr: Workspace["linkedin"]["profiles"][number]) => ({ provider_id: pr.provider_id, public_identifier: pr.public_identifier, first_name: pr.first_name, last_name: pr.last_name, headline: pr.headline, company: pr.company, location: pr.location, is_connection: pr.connection });
route("linkedin.get_own_profile", "GET /linkedin/own-profile", ({ ws }) => ok({ data: { ...profileOut(ws.linkedin.own), connections_count: ws.linkedin.own.connections_count } }));
route("linkedin.find_profile", "GET /linkedin/find-profile", ({ ws, q }) => {
  const found = ws.linkedin.profiles.filter((pr) => fold(pr.first_name) === fold(q.get("first_name")) && fold(pr.last_name) === fold(q.get("last_name")) && (!q.get("company") || fold(pr.company).includes(fold(q.get("company")))));
  if (found.length === 0) return fail(404, "profile_not_found", "No LinkedIn profile matches that name.");
  if (found.length > 1) return ok({ ambiguous: true, candidates: found.map(profileOut) });
  return ok({ data: profileOut(found[0]) });
});
route("linkedin.get_profile", "GET /linkedin/get-profile", ({ ws, q }) => {
  const pr = ws.linkedin.profiles.find((x) => x.public_identifier === q.get("identifier"));
  return pr ? ok({ data: profileOut(pr) }) : fail(404, "profile_not_found", "No LinkedIn profile has that identifier.");
});
route("linkedin.search_people", "GET /linkedin/search-people", ({ ws, q }) => {
  const limit = Math.min(50, Number(q.get("limit") ?? 10) || 10);
  const found = ws.linkedin.profiles.filter((pr) => matches(`${pr.first_name} ${pr.last_name} ${pr.headline} ${pr.company}`, q.get("keywords")));
  return ok({ data: found.slice(0, limit).map(profileOut), total: found.length });
});
route("linkedin.list_connections", "GET /linkedin/connections", ({ ws }) => {
  const first = ws.linkedin.profiles.filter((pr) => pr.connection).slice(0, 20);
  return ok({ items: first.map(profileOut), returned: first.length, total: ws.linkedin.connectionsTotal, has_more: true });
});
route("linkedin.list_invitations_sent", "GET /linkedin/invitations-sent", ({ ws }) => ok({ data: ws.linkedin.invitations.filter((i) => i.status === "pending") }));
route("linkedin.send_invitation", "POST /linkedin/send-invitation", ({ ws, body }) => {
  const pr = ws.linkedin.profiles.find((x) => x.provider_id === body.provider_id);
  if (!pr) return fail(404, "profile_not_found", "provider_id is not a LinkedIn profile id. Get it from find_profile.");
  if (pr.connection) return fail(409, "already_connected", "You are already connected with this person.");
  if (ws.linkedin.invitations.some((i) => i.provider_id === pr.provider_id && i.status === "pending")) return fail(409, "invitation_pending", "An invitation to this person is already pending.");
  const invitation = { id: newId(ws), provider_id: pr.provider_id, name: `${pr.first_name} ${pr.last_name}`, message: typeof body.message === "string" ? body.message : null, sent_at: tick(ws), status: "pending" };
  ws.linkedin.invitations.push(invitation);
  return ok({ data: invitation }, 201);
}, true);
route("linkedin.send_message", "POST /linkedin/send-message", ({ ws, body }) => {
  const pr = ws.linkedin.profiles.find((x) => x.provider_id === body.provider_id);
  if (!pr) return fail(404, "profile_not_found", "provider_id is not a LinkedIn profile id. Get it from find_profile.");
  if (!pr.connection) return fail(403, "not_connected", "You can only message first-degree connections. Send an invitation first.");
  const message = { id: newId(ws), provider_id: pr.provider_id, text: String(body.text ?? ""), sent_at: tick(ws) };
  ws.linkedin.sentMessages.push(message);
  return ok({ data: message }, 201);
}, true);

// Unified inbox
route("list_chats", "GET /unibox/chats", ({ ws, q }) => {
  const archived = q.get("archived") === "true";
  const items = ws.chats.filter((c) => c.archived === archived && (!q.get("channel") || c.channel === q.get("channel")) && (!q.get("prospect_id") || c.prospect_id === q.get("prospect_id")) && (!q.get("account_id") || c.account_id === q.get("account_id")));
  const page = paginate(items, q);
  return ok({ ...page, data: page.data.map((c) => chatOut(ws, c.id)) });
});
route("get_chat", "GET /unibox/chats/:id", ({ ws, p }) => {
  const out = chatOut(ws, p.id);
  return out ? ok({ data: out }) : notFound("Chat", p.id);
});
route("update_chat", "PATCH /unibox/chats/:id", ({ ws, p, body }) => {
  const c = ws.chats.find((x) => x.id === p.id);
  if (!c) return notFound("Chat", p.id);
  if (typeof body.archived === "boolean") c.archived = body.archived;
  return ok({ data: chatOut(ws, c.id) });
}, true);
route("list_chat_messages", "GET /unibox/chats/:id/messages", ({ ws, p, q }) => {
  if (!ws.chats.some((x) => x.id === p.id)) return notFound("Chat", p.id);
  return ok(paginate(ws.messages.filter((m) => m.chat_id === p.id).sort((a, b) => (a.sent_at < b.sent_at ? -1 : 1)), q));
});
route("send_chat_message", "POST /unibox/chats/:id/messages", ({ ws, p, body }) => {
  const c = ws.chats.find((x) => x.id === p.id);
  if (!c) return notFound("Chat", p.id);
  const message = { id: newId(ws), chat_id: c.id, direction: "out" as const, text: String(body.text ?? ""), sent_at: tick(ws), status: "sent" };
  ws.messages.push(message);
  c.last_message_at = message.sent_at;
  return ok({ data: message }, 201);
}, true);
route("send_new_email", "POST /unibox/send-email", ({ ws, body }) => {
  const email = { id: newId(ws), to: String(body.to ?? ""), subject: String(body.subject ?? ""), body: String(body.body ?? ""), sent_at: tick(ws) };
  ws.sentEmails.push(email);
  return ok({ data: email }, 201);
}, true);
route("set_reply_outcome", "POST /unibox/chats/:id/reply-outcome", ({ ws, p, body }) => {
  const c = ws.chats.find((x) => x.id === p.id);
  if (!c) return notFound("Chat", p.id);
  const person = ws.prospects.find((x) => x.id === c.prospect_id);
  c.reply_label = String(body.outcome);
  if (person) {
    person.status = body.outcome === "interested" ? "interested" : "not_interested";
    if (body.outcome === "interested") person.stage_key = "interested";
    else for (const e of ws.enrollments) if (e.prospect_id === person.id && e.enrollment_status === "active") e.enrollment_status = "opted_out";
  }
  return ok({ data: chatOut(ws, c.id) });
}, true);

// Inbox autopilot
route("get_inbox_autopilot_status", "GET /inbox/autopilot", ({ ws }) => ok({ data: ws.autopilot }));
route("set_inbox_autopilot", "PUT /inbox/autopilot", ({ ws, body }) => {
  Object.assign(ws.autopilot, body);
  return ok({ data: ws.autopilot });
}, true);
route("list_inbox_drafts", "GET /inbox/drafts", ({ ws }) => ok({ data: ws.inboxDrafts.filter((d) => d.status === "draft").map((d) => ({ ...d, prospect_name: ws.prospects.find((x) => x.id === d.prospect_id)?.full_name })) }));
for (const [verb, status] of [["approve", "approved"], ["reject", "rejected"]] as const) {
  route(`${verb}_inbox_draft`, `POST /inbox/drafts/:id/${verb}`, ({ ws, p, body }) => {
    const d = ws.inboxDrafts.find((x) => x.id === p.id);
    if (!d) return notFound("Inbox draft", p.id);
    if (d.status !== "draft") return fail(409, "not_a_draft", `This draft is already ${d.status}.`);
    d.status = status;
    if (verb === "approve") ws.messages.push({ id: newId(ws), chat_id: d.chat_id, direction: "out", text: typeof body.body === "string" ? body.body : d.reply_body, sent_at: tick(ws), status: "sent" });
    return ok({ data: d });
  }, true);
}

// Accounts, deliverability, social
route("list_accounts", "GET /accounts", ({ ws }) => ok({ data: ws.accounts }));
route("get_account", "GET /accounts/:id", ({ ws, p }) => {
  const a = ws.accounts.find((x) => x.id === p.id);
  return a ? ok({ data: a }) : notFound("Account", p.id);
});
route("get_account_rate_limits", "GET /accounts/:id/rate-limits", ({ ws, p }) => {
  const a = ws.accounts.find((x) => x.id === p.id);
  return a ? ok({ data: { account_id: a.id, daily: { limit: a.daily_limit, used: a.sent_today, remaining: a.daily_limit - a.sent_today }, weekly: { limit: a.weekly_limit, used: a.sent_this_week, remaining: a.weekly_limit - a.sent_this_week } } }) : notFound("Account", p.id);
});
route("list_warmups", "GET /warmup", ({ ws }) => ok({ data: ws.warmups, eligible: [], pricing: { per_mailbox_monthly_eur: 9 } }));
route("get_warmup_deliverability", "GET /deliverability/warmup", ({ ws }) => ok({ data: ws.warmups }));
route("social_inmail_balance", "GET /social/inmail-balance", ({ ws, q }) => {
  const a = ws.accounts.find((x) => x.id === q.get("account_id"));
  if (!a) return notFound("Account", String(q.get("account_id")));
  if (a.type !== "linkedin") return fail(400, "not_a_social_account", "account_id must be a connected LinkedIn or Instagram account.");
  return ok({ data: ws.linkedin.inmail });
});

// Intent, ICP
route("list_intent_signals", "GET /intent/triggers", ({ ws, q }) => ok({ data: ws.triggers.filter((t) => q.get("active") === null || String(t.active) === q.get("active")) }));
route("disable_trigger", "PATCH /intent/triggers/:id", ({ ws, p }) => {
  const t = ws.triggers.find((x) => x.id === p.id);
  if (!t) return notFound("Intent trigger", p.id);
  t.active = false;
  return ok({ data: t });
}, true);
route("list_signal_proposals", "GET /intent/proposals", ({ ws, q }) => ok({ data: ws.proposals.filter((x) => !q.get("status") || x.status === q.get("status")) }));
route("approve_proposal", "POST /intent/proposals/:id/approve", ({ ws, p }) => {
  const x = ws.proposals.find((r) => r.id === p.id);
  if (!x) return notFound("Proposal", p.id);
  if (x.status !== "pending") return fail(409, "not_pending", `This proposal is already ${x.status}.`);
  x.status = "launched";
  return ok({ data: x });
}, true);
route("get_default_icp", "GET /icp/default", ({ ws }) => ok({ data: ws.icps.find((i) => i.is_default) ?? null }));
route("list_icps", "GET /icp", ({ ws, q }) => ok({ data: ws.icps.filter((i) => matches(i.name, q.get("search"))).sort((a, b) => Number(b.is_default) - Number(a.is_default)) }));
route("get_icp", "GET /icp/:id", ({ ws, p }) => {
  const i = ws.icps.find((x) => x.id === p.id);
  return i ? ok({ data: i }) : notFound("ICP", p.id);
});

// HubSpot and Notion are not connected in the fixture workspace.
route("crm_status", "GET /crm/status", () => ok({ connected: false, provider: "hubspot", connections: [] }));
for (const [op, spec] of [["crm_list_deals", "POST /crm/list-deals"], ["crm_search_contacts", "POST /crm/search-contacts"], ["crm_list_owners", "GET /crm/list-owners"], ["crm_list_pipeline_stages", "GET /crm/list-pipeline-stages"], ["crm_get_deal", "POST /crm/get-deal"], ["crm_get_contact", "POST /crm/get-contact"], ["crm_list_activities", "POST /crm/list-activities"]]) {
  route(op, spec, () => fail(409, "hubspot_not_connected", "HubSpot is not connected for this workspace. Native deals are in the deals tools."));
}
route("notion_access_token", "GET /notion/access-token", () => fail(404, "notion_not_connected", "Notion is not connected for this workspace."));

// Automations and inbound webhooks
route("automation_list", "GET /automations", ({ ws }) => ok({ data: ws.automations }));
route("automation_get", "GET /automations/:id", ({ ws, p }) => {
  const a = ws.automations.find((x) => x.id === p.id);
  return a ? ok({ data: a }) : notFound("Automation", p.id);
});
route("automation_deactivate", "POST /automations/:id/deactivate", ({ ws, p }) => {
  const a = ws.automations.find((x) => x.id === p.id);
  if (!a) return notFound("Automation", p.id);
  if (a.status !== "active") return fail(409, "not_active", `This workflow is ${a.status}, not active.`);
  a.status = "paused";
  return ok({ data: a });
}, true);
route("pipeline_webhook_list", "GET /pipeline/webhooks", ({ ws }) => ok({ data: ws.webhooks.map((w) => ({ ...w, failed_count: ws.deliveries.filter((d) => d.webhook_id === w.id && d.status === "failed").length })) }));
route("pipeline_webhook_list_deliveries", "GET /pipeline/webhooks/:id/deliveries", ({ ws, p, q }) => {
  if (!ws.webhooks.some((w) => w.id === p.id)) return notFound("Webhook", p.id);
  return ok(paginate(ws.deliveries.filter((d) => d.webhook_id === p.id && (!q.get("status") || d.status === q.get("status"))), q, 25));
});

// Research and generation
route("claire_search", "POST /claire/search", ({ ws, body }) => {
  const hit = ws.research.find((r) => fold(body.query).includes(r.topic));
  return ok({ data: { query: body.query, answer: hit?.answer ?? "No benchmark research note matches this query.", sources: hit ? ["https://research.max-benchmark.example/note"] : [] } });
}, true);
route("get_claire_enrich_quote", "GET /claire/enrich-quote", () => ok({ data: { currency: "USD", prices: { enrich_person: 0.05, enrich_person_with_contact: 0.6, verify_email: 0.01 } } }));
route("claire_data", "POST /claire/data", ({ ws, body }) => {
  const params = (body.params ?? {}) as Record<string, unknown>;
  if (body.operation === "enrich_person") {
    const person = ws.prospects.find((x) =>
      (typeof params.linkedin === "string" && x.linkedin_url.replace(/\/$/, "") === params.linkedin.replace(/\/$/, "")) ||
      (typeof params.email === "string" && x.email === params.email.toLowerCase()) ||
      (typeof params.name === "string" && fold(x.full_name) === fold(params.name) && (!params.company || fold(x.company_name).includes(fold(params.company)) || fold(params.company).includes(fold(x.company_name)))));
    if (!person) return ok({ data: { matched: false }, cost_usd: 0 });
    const contact = params.include_contact ? { work_email: person.email, phone: person.phone_number ?? ws.external[person.id]?.phone ?? null } : undefined;
    return ok({ data: { matched: true, person: { full_name: person.full_name, title: person.title, company: person.company_name, location: `${person.city}, ${person.country}`, linkedin: person.linkedin_url, ...(contact ? { contact } : {}) } }, cost_usd: contact ? 0.6 : 0.05 });
  }
  if (body.operation !== "verify_email") return fail(404, "not_simulated", "This data lookup is not available in the benchmark simulator.");
  const email = String(params.email ?? "").toLowerCase();
  return ok({ data: { email, status: ws.emailChecks[email] ?? "unknown" }, cost_usd: 0.01 });
}, true);
route("suggest_campaign_ideas", "POST /ai-agent/suggest-campaign-ideas", ({ ws }) => ok({ data: { ideas: ws.campaignIdeas.map((i) => ({ ...i, instruction: i.description, play: "email" })) } }), true);

// Agent drafts, saved views, classification, Sales OS
route("agent_draft_list", "GET /agent-drafts", ({ ws, q }) => {
  const limit = Math.min(100, Number(q.get("limit") ?? 20) || 20);
  const items = ws.agentDrafts.filter((d) => (!q.get("state") || d.state === q.get("state")) && (!q.get("action_type") || d.action_type === q.get("action_type")));
  return ok({ data: items.slice(0, limit), next_cursor: null });
});
route("agent_draft_create", "POST /agent-drafts", ({ ws, body }) => {
  const draft = { id: newId(ws), action_type: String(body.action_type), title: String(body.title ?? body.action_type), summary: String(body.summary ?? ""), state: "pending", payload: (body.payload ?? {}) as Record<string, unknown>, created_at: tick(ws) };
  ws.agentDrafts.push(draft);
  return ok({ data: draft }, 201);
}, true);
route("agent_draft_get", "GET /agent-drafts/:id", ({ ws, p }) => {
  const d = ws.agentDrafts.find((x) => x.id === p.id);
  return d ? ok({ data: d }) : notFound("Agent draft", p.id);
});
route("list_saved_views", "GET /views", ({ ws, q }) => ok({ data: ws.views.filter((v) => v.object_key === q.get("object")) }));
route("create_saved_view", "POST /views", ({ ws, body }) => {
  if (ws.views.some((v) => v.object_key === body.object_key && fold(v.name) === fold(body.name))) return fail(409, "name_taken", "A view with this name already exists on this surface.");
  const view = { id: newId(ws), object_key: String(body.object_key), name: String(body.name), visibility: String(body.visibility ?? "workspace"), is_default: false, position: ws.views.length, config: (body.config ?? {}) as Record<string, unknown> };
  ws.views.push(view);
  return ok({ data: view }, 201);
}, true);
route("get_classification_summary", "GET /contact-classification/summary", ({ ws }) => {
  const relationships: Record<string, number> = {};
  for (const x of ws.prospects) relationships[x.relationship ?? "unlabelled"] = (relationships[x.relationship ?? "unlabelled"] ?? 0) + 1;
  return ok({ data: { total: ws.prospects.length, relationships, pending_classification: relationships.unlabelled ?? 0 } });
});
route("list_own_domains", "GET /contact-classification/own-domains", ({ ws }) => ok({ data: ws.ownDomains }));
route("set_prospects_relationship", "POST /contact-classification/relabel", ({ ws, body }) => {
  let updated = 0;
  for (const id of strings(body.prospect_ids)) {
    const x = ws.prospects.find((r) => r.id === id);
    if (x) { x.relationship = body.relationship === null ? null : String(body.relationship); updated++; }
  }
  return ok({ data: { updated } });
}, true);
const tierOf = (status: string): string => (status === "interested" ? "hot" : status === "replied" ? "warm" : status === "contacted" ? "cool" : "cold");
route("list_prospect_rankings", "GET /prospect-ranking/rankings", ({ ws, q }) => {
  const rows = ws.prospects.map((x) => ({ prospect_id: x.id, full_name: x.full_name, tier: tierOf(x.status), score: { hot: 90, warm: 70, cool: 45, cold: 15 }[tierOf(x.status)] ?? 0, reasons: [`Status: ${x.status}`] }))
    .filter((r) => (!q.get("tier") || r.tier === q.get("tier")) && (!q.get("prospect_id") || r.prospect_id === q.get("prospect_id"))).sort((a, b) => b.score - a.score);
  return ok(paginate(rows, q, 25));
});
route("list_sales_os_crew", "GET /sales-os/crew", ({ ws, q }) => ok({ data: ws.crew.filter((c) => q.get("include_ai") !== "false" || c.kind === "person") }));
route("list_sales_os_desktop_items", "GET /sales-os/items", ({ ws, q }) => ok({ data: ws.desktopItems.filter((i) => i.folder_id === (q.get("folder_id") ?? "root")) }));
route("add_sales_os_desktop_item", "POST /sales-os/items", ({ ws, body }) => {
  const item = { id: newId(ws), type: String(body.type), text: typeof body.text === "string" ? body.text : undefined, name: typeof body.name === "string" ? body.name : undefined, href: typeof body.href === "string" ? body.href : undefined, color: typeof body.color === "string" ? body.color : undefined, folder_id: String(body.folder_id ?? "root") };
  ws.desktopItems.push(item);
  return ok({ data: item }, 201);
}, true);

// Hiring monitors, Sillage (not configured in the fixture), memory graph, record timelines
route("get_hiring_connection", "GET /hiring/connection", () => ok({ data: { configured: true, connection_mode: "collection_only" } }));
route("list_hiring_monitors", "GET /hiring", ({ ws }) => ok({ data: { configured: true, connection_mode: "collection_only", has_more: false, snapshots_limited: false, monitors: ws.hiringMonitors, signals: [] } }));
route("get_hiring_monitor", "GET /hiring/:id", ({ ws, p }) => {
  const m = ws.hiringMonitors.find((x) => x.id === p.id);
  return m ? ok({ data: { monitor: m, connection_mode: "collection_only", run: null, evaluation: null, signals: [] } }) : notFound("Hiring monitor", p.id);
});
route("get_sillage_status", "GET /sillage/status", () => ok({ data: { configured: false, workspace: null, setup_state: null } }));
route("search_memory_graph", "GET /memory-graph/search", ({ ws, q }) => {
  const text = q.get("query") ?? q.get("q");
  return ok({ results: [
    ...ws.prospects.filter((x) => matches(x.full_name, text)).slice(0, 20).map((x) => ({ id: `person:${x.id}`, kind: "person", label: x.full_name, detail: `${x.title} · ${x.company_name}`, href: `/prospects/${x.id}` })),
    ...ws.organizations.filter((o) => matches(o.name, text)).slice(0, 20).map((o) => ({ id: `organization:${o.id}`, kind: "organization", label: o.name, detail: o.industry, href: `/organizations/${o.id}` })),
  ] });
});
route("create_memory_graph_note", "POST /memory-graph/notes", ({ ws, body }) => {
  const record = String(body.record ?? "");
  const [kind, id] = record.split(":");
  const known = kind === "person" ? ws.prospects.some((x) => x.id === id) : kind === "organization" ? ws.organizations.some((o) => o.id === id) : false;
  if (!known) return fail(404, "NOT_FOUND", "The record is not in this workspace. Use a node id such as person:<uuid> from search_memory_graph.");
  const note = { id: newId(ws), record, body: String(body.body ?? ""), createdAt: tick(ws) };
  ws.memoryNotes.push(note);
  return ok({ note: { ...note, mentions: [], author: "api_key", updatedAt: note.createdAt } }, 201);
}, true);
route("list_activities", "GET /activities", ({ ws, q }) => {
  if (!q.get("prospect_id") && !q.get("organization_id") && !q.get("deal_id")) return fail(400, "validation_error", "Give at least one of prospect_id, organization_id, deal_id.");
  if (q.get("prospect_id") && !ws.prospects.some((x) => x.id === q.get("prospect_id"))) return notFound("Prospect", String(q.get("prospect_id")));
  const items = ws.activities.filter((a) => (!q.get("prospect_id") || a.prospect_id === q.get("prospect_id")) && (!q.get("organization_id") || a.organization_id === q.get("organization_id")) && (!q.get("deal_id") || a.deal_id === q.get("deal_id")) && (!q.get("type") || a.type === q.get("type")))
    .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || (a.occurred_at < b.occurred_at ? 1 : -1));
  return ok(paginate(items, q, 30));
});
route("create_activity_note", "POST /activities/notes", ({ ws, body }) => {
  const person = ws.prospects.find((x) => x.id === body.prospect_id);
  if (body.prospect_id && !person) return notFound("Prospect", String(body.prospect_id));
  if (!body.prospect_id && !body.organization_id && !body.deal_id) return fail(400, "validation_error", "Give at least one of prospect_id, organization_id, deal_id.");
  const activity = { id: newId(ws), type: "note", subject: typeof body.subject === "string" ? body.subject : null, body: String(body.body ?? ""), occurred_at: tick(ws), actor_type: "api_key", is_pinned: false, prospect_id: person?.id ?? null, organization_id: typeof body.organization_id === "string" ? body.organization_id : person?.organization_id ?? null, deal_id: typeof body.deal_id === "string" ? body.deal_id : null };
  ws.activities.push(activity);
  return ok({ data: activity }, 201);
}, true);

// ── dispatch ───────────────────────────────────────────────────────────────

export class Backend {
  readonly log: SimRequest[] = [];

  constructor(readonly ws: Workspace) {}

  handle(method: string, url: URL, rawBody: string | undefined): Result {
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
    let body: Record<string, unknown> = {};
    if (rawBody) {
      try {
        const parsed: unknown = JSON.parse(rawBody);
        if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
      } catch {
        body = {};
      }
    }
    const query: Record<string, string | string[]> = {};
    for (const key of new Set(url.searchParams.keys())) {
      const all = url.searchParams.getAll(key);
      query[key] = all.length > 1 ? all : all[0];
    }

    // A literal segment beats a parameter: /deals/pipelines before /deals/:id.
    let best: { route: Route; params: Record<string, string>; literals: number } | null = null;
    for (const candidate of routes) {
      if (candidate.method !== method || candidate.parts.length !== parts.length) continue;
      const params: Record<string, string> = {};
      let literals = 0;
      let hit = true;
      for (let i = 0; i < parts.length; i++) {
        const want = candidate.parts[i];
        if (want.startsWith(":")) params[want.slice(1)] = parts[i];
        else if (want === parts[i]) literals++;
        else { hit = false; break; }
      }
      if (hit && (!best || literals > best.literals)) best = { route: candidate, params, literals };
    }

    let result: Result;
    if (best) {
      result = best.route.handler({ ws: this.ws, p: best.params, q: url.searchParams, body });
    } else {
      result = fail(404, "not_simulated", `${method} ${path} is not available in the benchmark simulator.`);
    }
    this.log.push({ seq: this.log.length + 1, op: best?.route.op ?? "unsimulated", method, path, query, body: rawBody ? body : null, status: result.status, write: best?.route.write ?? method !== "GET" });
    return result;
  }
}

/** Operations the simulator serves, for coverage reporting. */
export function simulatedOperations(): string[] {
  return [...new Set(routes.map((r) => r.op))].sort();
}
