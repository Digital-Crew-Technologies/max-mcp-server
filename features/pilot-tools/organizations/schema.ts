import { z } from "zod";
import { withToken } from "../shared";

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
