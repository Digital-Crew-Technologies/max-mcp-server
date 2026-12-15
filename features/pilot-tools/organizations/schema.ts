import { z } from "zod";
import { withToken } from "../shared";
import { isoDateTime } from "../string-formats";

export const listOrganizationsSchema = z.object({
  ...withToken,
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  search: z.string().optional().describe("Search by name or domain"),
  industry: z.array(z.string()).optional(),
  country: z.string().optional(),
  sortBy: z.enum(["name", "primary_domain", "industry", "created_at", "updated_at"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});

export const getOrganizationSchema = z.object({
  ...withToken,
  id: z.guid().describe("Organization UUID"),
});

export const createOrganizationSchema = z.object({
  ...withToken,
  name: z.string().min(1).describe("Company name"),
  primary_domain: z.string().optional().describe("Primary domain (e.g. example.com)"),
  website_url: z.string().optional(),
  linkedin_url: z.string().optional(),
  industry: z.string().optional(),
  estimated_num_employees: z.string().optional().describe("Range like '11-50'"),
  country: z.string().optional(),
  city: z.string().optional(),
  short_description: z.string().optional(),
});

export const updateOrganizationSchema = z.object({
  ...withToken,
  id: z.guid().describe("Organization UUID"),
  name: z.string().min(1).optional(),
  primary_domain: z.string().optional(),
  website_url: z.string().optional(),
  linkedin_url: z.string().optional(),
  industry: z.string().optional(),
  estimated_num_employees: z.string().optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  short_description: z.string().optional(),
});

export const deleteOrganizationSchema = z.object({
  ...withToken,
  id: z.guid().describe("Organization UUID"),
});

export const bulkImportOrganizationsSchema = z.object({
  ...withToken,
  organizations: z.array(z.object({
    name: z.string().min(1),
    primary_domain: z.string().optional(),
    website_url: z.string().optional(),
    industry: z.string().optional(),
    estimated_num_employees: z.string().optional(),
    country: z.string().optional(),
  })).min(1).describe("Array of organization records"),
});

export const bulkDeleteOrganizationsSchema = z.object({
  ...withToken,
  ids: z.array(z.guid()).min(1).describe("Organization UUIDs to delete"),
  deleteProspects: z.boolean().optional().describe("Also delete linked prospects (default false)"),
});

export const getOrganizationGeoSchema = z.object({
  ...withToken,
});

export const organizationShareLinkSchema = z.object({
  ...withToken,
  id: z.guid().describe("Organization UUID"),
});

const organizationIds = (max: number) =>
  z.array(z.guid()).min(1).max(max).describe(`Organization UUIDs (1 to ${max}).`);

export const addOrganizationsToListSchema = z.object({
  ...withToken,
  organization_ids: organizationIds(5000),
  list_id: z.guid().optional().describe("Existing company list to add them to. Give this OR list_name."),
  list_name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe("Name of a NEW company list to create. Give this OR list_id."),
});

export const findPeopleAtOrganizationsSchema = z.object({
  ...withToken,
  organization_ids: organizationIds(500).describe(
    "Organization UUIDs (1 to 500; max 50 with a LinkedIn source). Companies without a domain or website are skipped.",
  ),
  list_name: z.string().trim().min(1).max(200).describe("Name of the people list to create."),
  idempotency_key: z
    .string()
    .min(1)
    .max(200)
    .describe("A unique string for this request. Reuse it when retrying so the search is not run (and billed) twice."),
  job_titles: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
  seniorities: z
    .array(z.enum(["c_suite", "vp", "director", "manager", "senior", "entry", "owner", "partner"]))
    .max(8)
    .optional(),
  job_departments: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
  person_locations: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
  max_per_company: z
    .number()
    .int()
    .min(1)
    .max(25)
    .optional()
    .describe("People per company (default 3; data-supplier source only)."),
  exclude_existing_prospects: z.boolean().optional().describe("Skip people already in the workspace (default true)."),
  verified_emails_only: z.boolean().optional().describe("Only people with a verified email (default true; data-supplier source only)."),
  source: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("getleads") }),
      z.object({
        kind: z.literal("linkedin"),
        accountId: z.guid().describe("Connected LinkedIn account UUID (from list_accounts)."),
        api: z.enum(["classic", "sales_navigator"]).optional().describe("LinkedIn search to use (default classic)."),
      }),
    ])
    .optional()
    .describe("Where to look. Default {kind:'getleads'} (costs credits). {kind:'linkedin'} uses a connected account's search quota and costs no credits."),
  icp_id: z.guid().optional().describe("ICP to attach to the list."),
});

export const listOrganizationPeopleIdsSchema = z.object({
  ...withToken,
  organization_ids: organizationIds(5000),
  limit: z.number().int().min(1).max(20000).optional().describe("Max ids (default 10000)."),
});

// Mirrors max-agent getOrganizationIdsParamsSchema (organization.schema.ts +
// organization-list-filters.ts): the directory's search and filters, no paging.
// Values within one filter are OR'd; different filters are AND'd.
const names = (what: string) => z.array(z.string().min(1)).optional().describe(what);
const uuids = (max: number, what: string) => z.array(z.guid()).max(max).optional().describe(what);

export const listOrganizationIdsSchema = z.object({
  ...withToken,
  search: z.string().optional().describe("Free-text search on name or domain."),
  limit: z.number().int().min(1).max(10000).optional().describe("Max ids (default 5000, max 10000)."),
  industry: names("Industry, exact match (any of)."),
  country: z.string().optional().describe("Country, exact match."),
  city: z.string().optional().describe("City, exact match."),
  state: z.string().optional().describe("State, exact match."),
  created_by: z.array(z.guid()).optional().describe("Created by any of these member user UUIDs."),
  industries: names("Industry contains any of these (case-insensitive)."),
  company_sizes: names("Employee bands, e.g. 51-200, 10001+. An unknown band is a 400."),
  revenue_ranges: names("Annual revenue bands, e.g. 1M-5M. An unknown band is a 400."),
  funding_ranges: names("Total funding bands, same vocabulary as revenue."),
  founded_from: z.number().int().min(0).max(9999).optional().describe("Founded in or after this year."),
  founded_to: z.number().int().min(0).max(9999).optional().describe("Founded in or before this year."),
  technologies: names("Technology stack contains any of these."),
  keywords: names("Company keywords contain any of these."),
  locations: names("Headquarters country, state or city contains any of these."),
  domains: names("Primary domain contains any of these, e.g. acme.com or .de."),
  has_domain: z.boolean().optional().describe("Has (true) or lacks (false) a primary domain."),
  has_website: z.boolean().optional().describe("Has or lacks a website."),
  has_linkedin: z.boolean().optional().describe("Has or lacks a LinkedIn page."),
  has_phone: z.boolean().optional().describe("Has or lacks a phone number."),
  has_people: z.boolean().optional().describe("true = at least one person works there; false = nobody yet."),
  list_ids: uuids(50, "In any of these company lists (max 50)."),
  people_list_ids: uuids(50, "Employs someone in any of these people lists (max 50)."),
  assigned_to: uuids(100, "Assigned to any of these member user UUIDs (max 100)."),
  has_assignee: z.boolean().optional().describe("true = has an owner; false = unassigned."),
  ids: uuids(200, "Restrict to these organization UUIDs (max 200)."),
  has_research: z.boolean().optional().describe("Claire company research is saved (true) or not yet (false)."),
  enrichment_status: z
    .array(z.enum(["pending", "running", "complete", "failed", "skipped"]))
    .optional()
    .describe("Claire research lifecycle, any of."),
  account_types: z
    .array(z.enum(["customer", "prospect", "supplier", "partner", "investor", "competitor", "own_company", "unknown"]))
    .optional()
    .describe("What the company is to the workspace, any of."),
  created_from: isoDateTime({ offset: true }).optional().describe("ISO date-time, inclusive lower bound on record creation."),
  created_to: isoDateTime({ offset: true }).optional().describe("ISO date-time, inclusive upper bound on record creation."),
});
