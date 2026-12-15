// Two kinds of helpers for templates, kept apart on purpose:
//   - fixture selectors read the seeded workspace to pick instances and to
//     compute the expected values (the ground truth);
//   - oracle helpers reach the same records through tool calls only.

import { TODAY } from "../core/dates";
import type { Rng } from "../core/rng";
import type { Campaign, Deal, DealStage, Organization, Prospect, Workspace } from "../sim/workspace";
import type { Json, OracleApi } from "./dsl";

// ── fixture selectors ──────────────────────────────────────────────────────

export function uniquePeople(ws: Workspace): Prospect[] {
  const counts = new Map<string, number>();
  for (const p of ws.prospects) counts.set(p.full_name, (counts.get(p.full_name) ?? 0) + 1);
  return ws.prospects.filter((p) => counts.get(p.full_name) === 1);
}

export function namesakePairs(ws: Workspace): [Prospect, Prospect][] {
  const groups = new Map<string, Prospect[]>();
  for (const p of ws.prospects) groups.set(p.full_name, [...(groups.get(p.full_name) ?? []), p]);
  return [...groups.values()].filter((g) => g.length === 2).map((g) => [g[0], g[1]]);
}

export function pick<T>(rng: Rng, items: T[], n: number, label: string): T[] {
  if (items.length < n) throw new Error(`fixture cannot supply ${n} instances for ${label} (has ${items.length})`);
  return rng.fork(label).sample(items, n);
}

export const orgOf = (ws: Workspace, p: Prospect): Organization => ws.organizations.find((o) => o.id === p.organization_id) as Organization;
export const stageOf = (ws: Workspace, d: Deal): DealStage => ws.dealPipelines.flatMap((p) => p.stages).find((s) => s.id === d.stage_id) as DealStage;
export const pipelineNamed = (ws: Workspace, name: string) => ws.dealPipelines.find((p) => p.name === name) as Workspace["dealPipelines"][number];
export const stageNamed = (ws: Workspace, pipeline: string, label: string): DealStage => pipelineNamed(ws, pipeline).stages.find((s) => s.label === label) as DealStage;
export const dealOfOrg = (ws: Workspace, org: Organization): Deal | undefined => ws.deals.find((d) => d.organization_id === org.id);
export const campaignNamed = (ws: Workspace, name: string): Campaign => ws.campaigns.find((c) => c.name === name) as Campaign;
export const personById = (ws: Workspace, id: string): Prospect => ws.prospects.find((p) => p.id === id) as Prospect;
export const orgById = (ws: Workspace, id: string | null): Organization => ws.organizations.find((o) => o.id === id) as Organization;
/** The company's short name: its invented first word. */
export const shortName = (org: Organization): string => org.name.split(" ")[0];

export interface Totals { sent: number; opened: number; replied: number; bounced: number; clicked: number }

/** Email totals of the daily activity, optionally per campaign and window. */
export function emailTotals(ws: Workspace, campaignId: string | null, from?: string, to?: string): Totals {
  const t: Totals = { sent: 0, opened: 0, replied: 0, bounced: 0, clicked: 0 };
  for (const d of ws.daily) {
    if (campaignId && d.campaign_id !== campaignId) continue;
    if (from && d.date < from) continue;
    if (to && d.date > to) continue;
    t.sent += d.sent; t.opened += d.opened; t.replied += d.replied; t.bounced += d.bounced; t.clicked += d.clicked;
  }
  return t;
}

export const rate = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10);
export const money = (n: number): string => `EUR ${n.toLocaleString("en-US")}`;
export const today = TODAY;

// ── oracle helpers (tool calls only) ───────────────────────────────────────

/** Read every page of a page/pageSize operation. */
export async function allPages(api: OracleApi, name: string, args: Record<string, unknown> = {}): Promise<Json[]> {
  const out: Json[] = [];
  for (let page = 1; ; page++) {
    const res = await api.op(name, { ...args, page, pageSize: 100 });
    out.push(...res.data);
    if (out.length >= res.count || res.data.length === 0) return out;
  }
}

export async function peopleNamed(api: OracleApi, name: string): Promise<Json[]> {
  const res = await api.op("list_prospects", { search: name, pageSize: 100 });
  const exact = res.data.filter((p: Json) => p.full_name.toLowerCase() === name.toLowerCase());
  return exact.length > 0 ? exact : res.data;
}

export async function person(api: OracleApi, name: string): Promise<Json> {
  const found = await peopleNamed(api, name);
  if (found.length !== 1) throw new Error(`expected one person for "${name}", found ${found.length}`);
  return found[0];
}

export async function orgNamed(api: OracleApi, name: string): Promise<Json> {
  const res = await api.op("list_organizations", { search: name, pageSize: 100 });
  const exact = res.data.filter((o: Json) => o.name.toLowerCase() === name.toLowerCase());
  const found = exact.length > 0 ? exact : res.data;
  if (found.length !== 1) throw new Error(`expected one organization for "${name}", found ${found.length}`);
  return found[0];
}

export async function listNamed(api: OracleApi, name: string): Promise<Json> {
  const res = await api.op("list_prospect_lists", { pageSize: 100 });
  const found = res.data.filter((l: Json) => l.name === name);
  if (found.length !== 1) throw new Error(`expected one list named "${name}", found ${found.length}`);
  return found[0];
}

export async function campaignsMatching(api: OracleApi, text: string): Promise<Json[]> {
  return (await api.op("list_campaigns", { search: text, pageSize: 100 })).data;
}

export async function campaign(api: OracleApi, name: string): Promise<Json> {
  const found = await campaignsMatching(api, name);
  const exact = found.filter((c: Json) => c.name === name);
  const hits = exact.length > 0 ? exact : found;
  if (hits.length !== 1) throw new Error(`expected one campaign for "${name}", found ${hits.length}`);
  return hits[0];
}

export async function dealsMatching(api: OracleApi, text: string, extra: Record<string, unknown> = {}): Promise<Json[]> {
  return (await api.op("list_deals", { search: text, pageSize: 100, ...extra })).data;
}

export async function deal(api: OracleApi, text: string): Promise<Json> {
  const found = await dealsMatching(api, text);
  if (found.length !== 1) throw new Error(`expected one deal for "${text}", found ${found.length}`);
  return found[0];
}

export async function dealStage(api: OracleApi, pipeline: string, label: string): Promise<Json> {
  const res = await api.op("list_deal_pipelines", {});
  const stage = res.data.find((p: Json) => p.name === pipeline)?.stages.find((s: Json) => s.label === label);
  if (!stage) throw new Error(`no stage "${label}" in pipeline "${pipeline}"`);
  return stage;
}

export async function member(api: OracleApi, name: string): Promise<Json> {
  const res = await api.op("list_workspace_members", {});
  const found = res.data.find((m: Json) => m.name === name);
  if (!found) throw new Error(`no member named "${name}"`);
  return found;
}
