import { z } from "zod";
import { withToken } from "../shared";

// The unified search criteria max-agent's search bar submits. Field names are
// camelCase because they are forwarded verbatim as the `criteria` object —
// mirrors max-agent src/features/prospect-lists/schemas/unified-search.schema.ts
// and unified-org-search.schema.ts. Every field is optional: max-agent fills the
// defaults, so the model only sends what the user actually asked for.

// Apollo is deliberately absent: max-agent does not accept it as a pin.
// A preview runs on GetLeads or Explorium only.
const managedProvider = z
  .enum(["getleads", "explorium"])
  .optional()
  .describe("Pin one provider; it runs without the filters it can't apply. Omit for the default order: GetLeads first, Explorium for buyer intent or website keywords (and, for companies, number of locations)");

// A saved list runs the whole waterfall, Treg included. Mirrors max-agent
// searchPinEnum.
export const LIST_WATERFALL =
  "the member's own LinkedIn account (free, when connected) → Treg (routed over 27 data providers, cheapest first, pages past 1,000 people) → GetLeads.io (cheapest filter engine; titles, seniority, departments, size, revenue, technologies…) → Explorium (buyer intent, website keywords). Each step tops up what the one before it could not find until the list holds `limit`";

const listProvider = z
  .enum(["treg", "getleads", "explorium"])
  .optional()
  .describe(`Pin one source; it runs without the filters it can't apply. Omit (recommended) for the waterfall: ${LIST_WATERFALL}`);

// Native per-supplier filters under their own API names, merged over what the
// unified fields map to — the escape hatch for a knob the unified shape
// doesn't model (e.g. GetLeads' office_countries or sales_open_roles_min).
const advanced = z
  .object({
    getleads: z.record(z.string(), z.unknown()).optional().describe("GetLeads contacts/search filters by API name, e.g. {\"office_countries\": [\"Spain\"]}"),
    explorium: z.record(z.string(), z.unknown()).optional().describe("Explorium filters by API name"),
  })
  .describe("Native supplier filters (advanced; prefer the named fields)");

// The company search reads more from advanced.getleads: max-agent treats
// GetLeads' own company-profile filters as targeting, and a search carrying any
// GetLeads-only filter never runs on Explorium unless pinned.
const orgAdvanced = z
  .object({
    getleads: z.record(z.string(), z.unknown()).optional().describe("GetLeads company filters by API name. company_description, specialties, company_headline, naics_codes, sic_codes, crunchbase_categories, office_countries/cities/states and company_linkedin_urls also target on their own; funding, growth and hiring signals (e.g. total_funding_min) only narrow"),
    explorium: z.record(z.string(), z.unknown()).optional().describe("Explorium filters by API name"),
  })
  .describe("Native supplier filters (advanced; prefer the named fields)");

const size = z
  .object({
    min: z.number().int().min(0).optional().describe("Minimum headcount"),
    max: z.number().int().min(0).optional().describe("Maximum headcount"),
  })
  .describe("Company headcount range");

const peopleCriteria = z
  .object({
    jobTitles: z.array(z.string()).optional().describe("Job titles, e.g. [\"Head of Sales\"]"),
    seniorities: z
      .array(z.enum(["c_suite", "vp", "director", "manager", "senior", "entry", "owner", "partner"]))
      .optional()
      .describe("Seniority levels"),
    personLocations: z.array(z.string()).optional().describe("Where the person is: countries, cities (\"Paris, France\"), US states, continents or regions, e.g. [\"Germany\"]"),
    industries: z.array(z.string()).optional().describe("LinkedIn industry taxonomy names"),
    companySize: size.optional(),
    companyDomains: z.array(z.string()).optional().describe("Company domains to target"),
    excludeCompanyDomains: z.array(z.string()).optional().describe("Company domains to exclude"),
    keywords: z.array(z.string()).optional().describe("Company website keywords (Explorium only)"),
    jobDepartments: z.array(z.string()).optional().describe("Departments, e.g. [\"Sales\"] (GetLeads job functions or Explorium departments)"),
    companyRevenue: z.array(z.string()).optional().describe("Annual revenue ranges, e.g. [\"10M-25M\"] (GetLeads searches the wider bands they overlap)"),
    intent: z.boolean().optional().describe("Require buyer-intent signals (Explorium only)"),
    intentTopics: z.array(z.string()).optional().describe("Bombora intent topics (Explorium only)"),
    enrichments: z.record(z.string(), z.boolean()).optional().describe("Explorium enrichment toggles, e.g. {\"company_funding\": true}; one beyond the defaults sends the search to Explorium"),
    // GetLeads-only filters. max-agent moves them under advanced.getleads; a
    // search with one never runs on Explorium.
    technologies: z.array(z.string()).optional().describe("Technologies the person's company uses, e.g. [\"Salesforce\"] (GetLeads only)"),
    companyHqCountries: z.array(z.string()).optional().describe("Countries the person's company is headquartered in (GetLeads only)"),
    excludeJobTitles: z.array(z.string()).optional().describe("Job titles to leave out (GetLeads only)"),
    excludeIndustries: z.array(z.string()).optional().describe("Industries to leave out (GetLeads only)"),
    foundedYearMin: z.number().int().optional().describe("Company founded in or after this year (GetLeads only)"),
    foundedYearMax: z.number().int().optional().describe("Company founded in or before this year (GetLeads only)"),
    totalFundingMin: z.number().min(0).optional().describe("Minimum total funding raised, USD (GetLeads only)"),
    totalFundingMax: z.number().min(0).optional().describe("Maximum total funding raised, USD (GetLeads only)"),
    employeeGrowthMin: z.number().optional().describe("Minimum headcount growth rate (GetLeads only)"),
    employeeGrowthMax: z.number().optional().describe("Maximum headcount growth rate (GetLeads only)"),
    jobStartedWithinMonths: z.number().int().min(1).max(120).optional().describe("Only people who started their current role within this many months (GetLeads only)"),
    advanced: advanced.optional(),
    limit: z.number().int().min(1).max(50000).optional().describe("Max people to fetch (up to 50,000). Omit when the user named no number: the waterfall then pulls 1,000 (Treg and GetLeads take the whole 1,000; LinkedIn and Explorium at most 100 of them)"),
    requireEmail: z.boolean().optional().describe("Only people with an email"),
    requirePhone: z.boolean().optional().describe("Only people with a phone number"),
    verifiedEmailsOnly: z.boolean().optional().describe("Only verified emails (default true)"),
    excludeExistingOrganizations: z.boolean().optional().describe("Skip companies already in the workspace (default true)"),
    excludeExistingProspects: z.boolean().optional().describe("Skip people already in the workspace (default true)"),
    excludeLinkedInConnections: z.boolean().optional().describe("Skip existing LinkedIn connections (default false)"),
    maxPerCompany: z.number().int().min(1).max(50).optional().describe("Cap people kept per company"),
  })
  .describe("People-search criteria. Needs at least one of jobTitles, seniorities, jobDepartments, personLocations, industries, companyDomains, technologies or companyHqCountries — or, on auto_create_prospect_list, an icp_id whose targeting then runs");

const organizationCriteria = z
  .object({
    companyNames: z.array(z.string()).optional().describe("Company names; GetLeads matches up to 20, one request each"),
    industries: z.array(z.string()).optional().describe("LinkedIn industry taxonomy names"),
    locations: z.array(z.string()).optional().describe("Where the company is, e.g. [\"France\", \"Austin, TX\"]: on GetLeads a country matches the headquarters, a city or state one of its offices"),
    companySize: size.optional(),
    companyRevenue: z.array(z.string()).optional().describe("Annual revenue ranges, e.g. [\"1M-5M\"] (GetLeads searches the wider bands they overlap)"),
    companyAge: z.array(z.string()).optional().describe("Years since founding, e.g. [\"3-6\", \"20+\"] (GetLeads searches the founding years they cover)"),
    numberOfLocations: z.array(z.string()).optional().describe("Location-count buckets, e.g. [\"2-5\"] (Explorium only)"),
    domains: z.array(z.string()).optional().describe("Company domains or LinkedIn company pages to target (GetLeads only: keeps an unpinned search off Explorium)"),
    excludeDomains: z.array(z.string()).optional().describe("Company domains to exclude (GetLeads only: keeps an unpinned search off Explorium)"),
    websiteKeywords: z.array(z.string()).optional().describe("Website keywords (Explorium only)"),
    technologies: z.array(z.string()).optional().describe("Technologies in the company's stack, e.g. [\"Salesforce\"]"),
    intent: z.boolean().optional().describe("Require buyer-intent signals (Explorium only)"),
    intentTopics: z.array(z.string()).optional().describe("Bombora intent topics (Explorium only)"),
    enrichments: z.record(z.string(), z.boolean()).optional().describe("Explorium enrichment toggles"),
    limit: z.number().int().min(1).max(10000).optional().describe("Max companies for a saved list (default 100)"),
    excludeExistingOrganizations: z.boolean().optional().describe("Skip companies already in the workspace (default true)"),
    advanced: orgAdvanced.optional(),
  })
  .describe("Company-search criteria. Needs at least one of companyNames, industries, locations, domains, technologies, websiteKeywords, or a GetLeads targeting filter in advanced.getleads");

export const autoCreateProspectListSchema = z.object({
  ...withToken,
  list_name: z.string().min(1).describe("Name for the new prospect list"),
  criteria: peopleCriteria,
  provider: listProvider,
  icp_id: z
    .guid()
    .optional()
    .describe(
      "ICP to search from (get_default_icp / ensure_default_icp / list_icps). With criteria that target no one it runs the ICP's targeting (Max fills an empty ICP first — credits); with targeting of its own the criteria run as given and icp_id is provenance only",
    ),
  idempotency_key: z.string().optional().describe("Idempotency key for safe retries (auto-generated if omitted)"),
});

export const previewOrganizationSearchSchema = z.object({
  ...withToken,
  criteria: organizationCriteria,
  provider: managedProvider,
  limit: z.number().int().min(1).max(25).optional().describe("Preview rows (1–25, default 10)"),
});

export const autoCreateOrganizationListSchema = z.object({
  ...withToken,
  list_name: z.string().min(1).describe("Name for the new company list"),
  criteria: organizationCriteria,
  provider: listProvider,
  idempotency_key: z.string().optional().describe("Idempotency key for safe retries (auto-generated if omitted)"),
});

// ── LinkedIn-run searches and the free/cheap checks before a list ───────────

const linkedinApi = z
  .enum(["classic", "sales_navigator"])
  .optional()
  .describe("LinkedIn product (default classic). A pasted URL decides it; without a Sales Navigator seat a company search falls back to classic");

const linkedinAccountId = z
  .guid()
  .describe("Connected LinkedIn account UUID (list_linkedin_search_accounts), never the Unipile id");

const linkedinSearchUrl = (kind: string) =>
  z
    .string()
    .max(4000)
    .nullable()
    .optional()
    .describe(`Pasted LinkedIn / Sales Navigator ${kind} search URL; when set it IS the search and the other filters only cap the result`);

// Mirrors max-agent linkedin-org-search.schema.ts.
const linkedinOrganizationCriteria = organizationCriteria
  .extend({
    linkedin: z
      .object({
        accountId: linkedinAccountId,
        api: linkedinApi,
        url: linkedinSearchUrl("company"),
      })
      .describe("Which connected LinkedIn account runs the search"),
  })
  .describe(
    "Company-search criteria. Needs companyNames, industries, locations, domains or websiteKeywords, or linkedin.url (size alone is refused). LinkedIn cannot apply companyRevenue, companyAge, numberOfLocations, technologies, intent, enrichments or excludeDomains: they are dropped and listed in dropped_filters",
  );

export const createLinkedInOrganizationListSchema = z.object({
  ...withToken,
  list_name: z.string().min(1).describe("Name for the new company list"),
  criteria: linkedinOrganizationCriteria,
  idempotency_key: z
    .string()
    .optional()
    .describe("Replay guard: a second call with the same key returns the list the first one created"),
});

// Mirrors max-agent getleads-reach.handler.ts (bodySchema).
export const countGetleadsProspectsSchema = z.object({
  ...withToken,
  criteria: peopleCriteria.describe(
    "People-search criteria, the same shape auto_create_prospect_list takes. Needs at least one targeting filter GetLeads can apply (job titles, seniority, departments, locations, industries, company domains, technologies, HQ countries)",
  ),
  source: z
    .enum(["managed", "personal"])
    .optional()
    .describe("managed (default) = Digital Crew credits; personal = the workspace's own connected GetLeads key"),
});

// Mirrors max-agent people-preview.schema.ts (getleadsPeoplePreviewSchema |
// linkedInPeoplePreviewSchema, chosen by `source`).
export const previewProspectSearchSchema = z.object({
  ...withToken,
  source: z
    .enum(["managed", "personal", "linkedin"])
    .optional()
    .describe("managed (default) = GetLeads on Digital Crew credits; personal = the workspace's own GetLeads key (never charged); linkedin = one search page on criteria.linkedin.accountId (no credits)"),
  criteria: peopleCriteria
    .extend({
      linkedin: z
        .object({
          accountId: linkedinAccountId,
          api: linkedinApi,
          url: linkedinSearchUrl("people"),
          networkDistance: z
            .array(z.union([z.literal(1), z.literal(2), z.literal(3)]))
            .optional()
            .describe("Connection degrees to include: 1, 2, 3 (default all)"),
        })
        .optional()
        .describe("Required when source is linkedin; ignored otherwise"),
    })
    .describe("People-search criteria, the same shape auto_create_prospect_list takes. Needs at least one targeting filter"),
});

// ── One call to find people or companies ────────────────────────────────────

export const findLeadsSchema = z.object({
  ...withToken,
  people: peopleCriteria
    .optional()
    .describe("Find PEOPLE with these criteria (builds a prospect list). Send exactly one of people or companies"),
  companies: organizationCriteria
    .optional()
    .describe("Find COMPANIES with these criteria (builds a company list). Send exactly one of people or companies"),
  list_name: z
    .string()
    .min(1)
    .optional()
    .describe("Name for the new list; omitted, it is named from the criteria (e.g. \"Head of Sales · France\")"),
  provider: listProvider,
  icp_id: z
    .guid()
    .optional()
    .describe("People only: ICP to search from. With people criteria that target no one, the ICP's own targeting runs"),
  idempotency_key: z.string().optional().describe("Idempotency key for safe retries (auto-generated if omitted)"),
});
