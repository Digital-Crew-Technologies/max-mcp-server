import { randomUUID } from "node:crypto";
import { callApi, strip, toolHints, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

// Managed sourcing: max-agent picks the provider. The chain is fixed by cost —
// GetLeads first (~100× cheaper), Explorium for what only it filters on (buyer
// intent, website keywords; number of locations for companies) or when GetLeads
// returns nothing — and Apollo is never part of it. GetLeads now filters on
// departments, revenue, technologies, HQ country and founding year itself. These
// are the tools to reach for when the user just wants "find me leads"; the
// per-provider groups (getleads → explorium → apollo) are for pinning a source
// explicitly.
//
// Registered into existing groups rather than a group of their own:
//   • people   → `lists`          (the result is a prospect list)
//   • companies→ `organizations`  (the result is organizations / a company list)

export function registerAutoProspectSourcingTools(server: McpServer): void {
  server.registerTool("auto_create_prospect_list", {
    title: "Find leads (GetLeads → Explorium)",
    description: "Default way to source new people: create a prospect list from unified criteria (async). Starts on the member's own connected LinkedIn account when there is one (no credits), then GetLeads, which filters on titles, seniority, departments, locations, industries, size, revenue, technologies and company HQ country. Buyer intent, website keywords or extra enrichments send it to Explorium; Apollo is never used. Charges credits. Returns a pending list; poll with wait_for_prospect_list.",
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
    title: "Build company list (GetLeads → Explorium)",
    description: "Create a saved company (organization) list from unified criteria (async). GetLeads first (company names, industries, HQ country or office locations, size, domains or LinkedIn company pages, revenue, technologies, company age); buyer intent, website keywords or number of locations send it to Explorium, and a search with company domains or GetLeads-only filters never runs on Explorium unless pinned. Apollo is never used. Charges credits. Returns a pending list; poll with wait_for_prospect_list.",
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
