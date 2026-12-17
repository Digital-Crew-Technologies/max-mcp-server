import { randomUUID } from "node:crypto";
import { callApi, strip, toolHints, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

// Managed sourcing: max-agent picks the provider. A saved list runs the
// waterfall — the member's own LinkedIn (free) → Treg (routed over many data
// providers, cheapest first, pages deep) → GetLeads (the cheapest filter
// engine) → Explorium (buyer intent, website keywords) — each step topping up
// what the one before it could not find. Apollo is never part of it.
// find_leads is the one call for "find me people / companies"; the other tools
// here are the finer controls (previews, free counts, LinkedIn-only lists), and
// the per-provider groups are for pinning a source explicitly.
//
// Registered into existing groups rather than a group of their own:
//   • people   → `lists`          (the result is a prospect list)
//   • companies→ `organizations`  (the result is organizations / a company list)

/** A list name read from the criteria, for a find_leads call that gave none. */
export function listNameFromCriteria(criteria: Record<string, unknown>, kind: "people" | "companies"): string {
  const words = (key: string, max: number) => {
    const value = criteria[key];
    return Array.isArray(value)
      ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "").slice(0, max)
      : [];
  };
  const titles = words("jobTitles", 2);
  const who = kind === "people"
    ? (titles.length ? titles : [...words("seniorities", 2), ...words("jobDepartments", 1)])
    : [...words("industries", 2), ...words("companyNames", 2), ...words("technologies", 1)];
  const where = words(kind === "people" ? "personLocations" : "locations", 2);
  const parts = [who.join(", "), where.join(", ")].filter(Boolean);
  const fallback = kind === "people" ? "People search" : "Company search";
  return (parts.length ? parts.join(" · ") : fallback).slice(0, 120);
}

export function registerAutoProspectSourcingTools(server: McpServer): void {
  server.registerTool("find_leads", {
    title: "Find people or companies (one call, full waterfall)",
    description: `The simplest way to source: send people criteria OR companies criteria and get a saved list, built in the background by the waterfall: ${S.LIST_WATERFALL}. Omit limit for 1,000 people (100 companies); up to 50,000 people. list_name is optional. Charges credits for the paid steps (the member's LinkedIn is free). Returns {data: pending list, dropped_filters, notes}; poll with wait_for_prospect_list. 400 MISSING_TARGETING_FILTER when nothing targets anyone, 402 when the balance can't cover the search.`,
    inputSchema: S.findLeadsSchema,
  }, async (input) => {
    const companies = input.companies;
    if (companies && input.people) {
      return { content: [{ type: "text" as const, text: "Error: send people OR companies, not both (one list per call)." }], isError: true };
    }
    if (!companies && !input.people && !input.icp_id) {
      return { content: [{ type: "text" as const, text: "Error: send people criteria, companies criteria, or an icp_id to search from." }], isError: true };
    }
    if (companies && input.icp_id) {
      return { content: [{ type: "text" as const, text: "Error: icp_id applies to a people search only." }], isError: true };
    }
    const kind = companies ? "companies" : "people";
    const criteria = (companies ?? input.people ?? {}) as Record<string, unknown>;
    const body: Record<string, unknown> = {
      list_name: input.list_name ?? listNameFromCriteria(criteria, kind),
      criteria,
      idempotency_key: input.idempotency_key ?? randomUUID(),
      ...(input.provider ? { provider: input.provider } : {}),
      ...(input.icp_id ? { icp_id: input.icp_id } : {}),
    };
    return callApi(input.bearer_token, (t) =>
      kind === "companies" ? repo.autoCreateOrganizationList(t, body) : repo.autoCreateProspectList(t, body));
  });

  server.registerTool("auto_create_prospect_list", {
    title: "Find leads (LinkedIn → Treg → GetLeads → Explorium)",
    description: `Create a prospect list from unified people criteria (async), run by the waterfall: ${S.LIST_WATERFALL}. Apollo is never used. Charges credits. Returns a pending list; poll with wait_for_prospect_list. find_leads is the same call with an optional list name.`,
    inputSchema: S.autoCreateProspectListSchema,
  }, async (input) => {
    const body = strip(input, "bearer_token");
    body.idempotency_key = input.idempotency_key ?? randomUUID();
    return callApi(input.bearer_token, (t) => repo.autoCreateProspectList(t, body));
  });

  server.registerTool("count_getleads_prospects", {
    title: "Count GetLeads matches (free)",
    description: "FREE reach check to run before buying a GetLeads list (the cheapest provider, tried first): how many contacts a GetLeads search with these criteria would match. Nothing is stored or charged. Returns {data: {total_matching, filters, dropped_filters, notes, above_stable_cap, cached}}. 400 MISSING_TARGETING_FILTER / NO_SUPPORTED_TARGETING when GetLeads has nothing to target on, 429 RATE_LIMITED after a few checks a minute, 502 GETLEADS_REJECTED when GetLeads refuses the filters.",
    inputSchema: S.countGetleadsProspectsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.countGetleadsProspects(t, strip(input, "bearer_token"))));

  server.registerTool("preview_prospect_search", {
    title: "Preview people search (may cost credits)",
    description: "Show 5 real people for a people search before a list is created (name, title, company, location, LinkedIn URL; never an email or phone). Nothing is stored. Cost by source, cheapest first: linkedin = no credits, one unit of the account's daily search quota; personal = the workspace's own GetLeads key, never charged; managed (default) = GetLeads' free preview, and ONLY IF that returns no one, one paid GetLeads page (up to 5 contacts charged). Do not retry. Returns {data: {rows, provider, via, tokens_charged, total_matching, dropped_filters, notes, attempts, cached, searches_left_today?}}; via 'api' means the paid page ran. 400 MISSING_TARGETING_FILTER, 409 ACCOUNT_NOT_CONNECTED, 429 RATE_LIMITED / LINKEDIN_SEARCH_LIMIT, 502 GETLEADS_REJECTED.",
    inputSchema: S.previewProspectSearchSchema,
  }, async (input) => {
    if (input.source === "linkedin" && !input.criteria?.linkedin) {
      return { content: [{ type: "text" as const, text: "Error: source 'linkedin' needs criteria.linkedin.accountId." }], isError: true };
    }
    return callApi(input.bearer_token, (t) =>
      repo.previewProspectSearch(t, strip(input, "bearer_token")));
  });
}

export function registerOrganizationSearchTools(server: McpServer): void {
  server.registerTool("preview_organization_search", {
    title: "Preview company search (GetLeads → Explorium)",
    description: "Run a small, unsaved company search (1–25 rows) to check targeting before building a list, in the order the list would run: GetLeads first (company names, industries, HQ country or office locations, size, domains or LinkedIn company pages, revenue, technologies, company age), Explorium for buyer intent, website keywords or number of locations. Billed like any provider call. Returns {data: companies[], provider, attempts, dropped_filters}.",
    inputSchema: S.previewOrganizationSearchSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.previewOrganizationSearch(t, strip(input, "bearer_token"))));

  server.registerTool("auto_create_organization_list", {
    title: "Build company list (Treg → GetLeads → Explorium)",
    description: "Create a saved company (organization) list from unified criteria (async). Treg first when it can express the search (industry, technology or name, one country, up to 100 companies), then GetLeads (company names, industries, HQ country or office locations, size, domains or LinkedIn company pages, revenue, technologies, company age); buyer intent, website keywords or number of locations send it to Explorium, and a search with company domains or GetLeads-only filters never runs on Explorium unless pinned. Apollo is never used. Charges credits. Returns a pending list; poll with wait_for_prospect_list.",
    inputSchema: S.autoCreateOrganizationListSchema,
  }, async (input) => {
    const body = strip(input, "bearer_token");
    body.idempotency_key = input.idempotency_key ?? randomUUID();
    return callApi(input.bearer_token, (t) => repo.autoCreateOrganizationList(t, body));
  });

  server.registerTool("create_linkedin_organization_list", {
    title: "Build company list from a LinkedIn company search",
    description: "Create a company (organization) list filled by a company search run on a connected LinkedIn account (classic or Sales Navigator). Costs NO credits, only the account's own LinkedIn search quota, so prefer it over the paid providers when a LinkedIn account is connected (list_linkedin_search_accounts). Creates a list on every call: do not retry without the same idempotency_key. Async: returns {data: pending list, dropped_filters, notes}; poll wait_for_prospect_list. 400 MISSING_TARGETING_FILTER / INVALID_SEARCH_URL / SALES_NAVIGATOR_REQUIRED, 409 ACCOUNT_NOT_CONNECTED.",
    inputSchema: S.createLinkedInOrganizationListSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.createLinkedInOrganizationList(t, strip(input, "bearer_token"))));
}
