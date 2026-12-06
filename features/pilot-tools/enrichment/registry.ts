import { z } from "zod";
import {
  apiUrl,
  authHeaders,
  buildQuery,
  callApi,
  fetchWithRetry,
  toolHints,
  withToken,
  type McpServer,
} from "../shared";

// Legal-registry enrichment of a company (Pappers): max-agent
// /api/v1/enrichment/registry/*. France through the French register (SIREN),
// nine other countries through Pappers International (the company's number in
// that country's register).
//
// Upstream, one route does two things: GET organization/{id} reads what is
// saved (free), and the same GET with ?search=1 runs a BILLED name search.
// They are two tools here so that a read can never bill, and the two billed
// calls (search, fetch) never retry: max-agent takes no idempotency key and
// charges each call that Pappers served.
//
// Mirrors max-agent src/features/registry-enrichment/registry.handler.ts and
// registry.types.ts (REGISTRY_COUNTRIES).

export const REGISTRY_COUNTRIES = ["FR", "BE", "CH", "DE", "ES", "IT", "LU", "NL", "NO", "UK"] as const;

const organizationId = z.guid().describe("Organization UUID");

const country = z
  .enum(REGISTRY_COUNTRIES)
  .describe(
    "Register to use: FR France, BE Belgium, CH Switzerland, DE Germany, ES Spain, IT Italy, LU Luxembourg, NL Netherlands, NO Norway, UK United Kingdom. Default FR.",
  );

export const registryTokenOnlySchema = z.object({ ...withToken });

export const getOrganizationRegistrySchema = z.object({ ...withToken, id: organizationId });

export const searchOrganizationRegistrySchema = z.object({
  ...withToken,
  id: organizationId,
  country: country.optional(),
});

export const enrichOrganizationFromRegistrySchema = z.object({
  ...withToken,
  id: organizationId,
  company_number: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .describe(
      "The company's number in the register: the 9-digit SIREN for France, or its registration number in the chosen country. Take it from the user or from search_organization_registry; never guess it.",
    ),
  country_code: country.optional(),
});

// ── Repository ─────────────────────────────────────────────────────────────

const BASE = "/api/v1/enrichment/registry";
const BILLED_ONCE = { timeoutMs: 60_000, maxRetries: 0 };
const orgPath = (id: string) => `${BASE}/organization/${encodeURIComponent(id)}`;

export function getRegistryStatus(token: string): Promise<Response> {
  return fetchWithRetry(apiUrl(`${BASE}/status`), { headers: authHeaders(token) });
}

export function getOrganizationRegistry(token: string, id: string): Promise<Response> {
  return fetchWithRetry(apiUrl(orgPath(id)), { headers: authHeaders(token) });
}

export function searchOrganizationRegistry(
  token: string,
  id: string,
  countryCode?: string,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`${orgPath(id)}${buildQuery({ search: 1, country: countryCode })}`),
    { headers: authHeaders(token) },
    BILLED_ONCE,
  );
}

export function enrichOrganizationFromRegistry(
  token: string,
  id: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(orgPath(id)),
    { method: "POST", headers: authHeaders(token), body: JSON.stringify(body) },
    BILLED_ONCE,
  );
}

export function listRegistryEvents(token: string): Promise<Response> {
  return fetchWithRetry(apiUrl(`${BASE}/events`), { headers: authHeaders(token) });
}

// ── Tools ──────────────────────────────────────────────────────────────────

export function registerRegistryTools(server: McpServer): void {
  server.registerTool(
    "get_registry_status",
    {
      title: "Get legal registry status",
      description:
        "Whether legal-registry enrichment (Pappers) is switched on for this deployment: {data: {configured}}. When false, every other registry tool answers REGISTRY_NOT_CONFIGURED.",
      inputSchema: registryTokenOnlySchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => getRegistryStatus(t)),
  );

  server.registerTool(
    "get_organization_registry",
    {
      title: "Get a company's legal registry record",
      description:
        "Free read of what is saved for a company: {data: {siren, record, country, uncovered_country, cost}}. record holds the legal profile (name, legal form, activity code, VAT number, founding date, capital, headcount band, address, open insolvency proceeding, officers), revenue / net income / headcount per year, and up to 50 dated events; null when the company was never enriched. cost gives the price of a search and of a record in credits. Calls no registry and charges nothing.",
      inputSchema: getOrganizationRegistrySchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => getOrganizationRegistry(t, input.id)),
  );

  server.registerTool(
    "search_organization_registry",
    {
      title: "Search the legal registry by company name (costs credits)",
      description:
        "CHARGES CREDITS per result returned (up to 5; see cost.search_credits_max in get_organization_registry). Searches a country's register for companies whose name matches this company's saved name and returns {data: {candidates: [{siren, name, legalForm, activity, postalCode, city, foundedOn, ceased}], ...}}; siren is the company number to pass on. Nothing is saved. Show the candidates to the user and let them choose: a wrong match attaches another company's data. Skip it when the user already gave the number. 429 REGISTRY_RATE_LIMITED after 200 registry calls a day.",
      inputSchema: searchOrganizationRegistrySchema,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => searchOrganizationRegistry(t, input.id, input.country)),
  );

  server.registerTool(
    "enrich_organization_from_registry",
    {
      title: "Fetch and save a company's legal registry record (costs credits)",
      description:
        "CHARGES CREDITS (cost.record_credits in get_organization_registry) once the registry served the record. Fetches the record of company_number from the country's register and saves it on the organization, replacing any earlier one. Confirm the number with the user first. Never retry blindly: after an error or timeout, read get_organization_registry to see whether it was saved. Returns {data: record}. Errors: 422 REGISTRY_INVALID_SIREN / REGISTRY_INVALID_NUMBER / REGISTRY_COUNTRY_NOT_COVERED, 404 REGISTRY_COMPANY_NOT_FOUND (not charged), 402 REGISTRY_INSUFFICIENT_CREDITS, 429 REGISTRY_RATE_LIMITED.",
      inputSchema: enrichOrganizationFromRegistrySchema,
    },
    async (input) =>
      callApi(input.bearer_token, (t) =>
        enrichOrganizationFromRegistry(t, input.id, {
          company_number: input.company_number,
          ...(input.country_code ? { country_code: input.country_code } : {}),
        }),
      ),
  );

  server.registerTool(
    "list_registry_events",
    {
      title: "List legal registry events",
      description:
        "Registry events of every enriched company in the workspace, newest first (max 100): {data: [{kind, sourceType, occurredAt, detail, organizationId, companyName}]}. kind is company_created, corporate_change, business_transfer, insolvency_proceeding, accounts_filed, company_struck_off or other. Events are as of each company's last fetch; there is no scheduled refresh.",
      inputSchema: registryTokenOnlySchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => listRegistryEvents(t)),
  );
}
