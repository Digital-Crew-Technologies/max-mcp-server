import { z } from "zod";
import { withToken } from "../shared";

const prospectStatusEnum = z.enum(["prospect", "contacted", "replied", "interested", "not_interested", "existing_client"]);

export const listProspectListsSchema = z.object({
  ...withToken,
  page: z.number().int().min(1).optional().describe("Page number (default 1)"),
  pageSize: z.number().int().min(1).max(100).optional().describe("Results per page (default 20, max 100)"),
});

export const getProspectListSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect list UUID"),
});

export const createProspectListSchema = z.object({
  ...withToken,
  list_name: z.string().min(1).describe("Name for the new list"),
  search_source: z.enum(["apollo", "platform"]).optional().describe("Source type (default: platform)"),
});

export const updateProspectListSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect list UUID"),
  list_name: z.string().min(1).optional().describe("New name"),
  status: z.enum(["pending", "processing", "completed", "failed", "cancelled"]).optional(),
});

export const deleteProspectListSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect list UUID"),
});

export const listProspectListMembersSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect list UUID"),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  search: z.string().optional(),
  sortBy: z.enum(["first_name", "last_name", "email", "created_at"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  status: z.array(prospectStatusEnum).optional(),
});

export const addProspectsToListSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect list UUID"),
  prospect_ids: z.array(z.guid()).min(1).describe("Prospect UUIDs to add"),
});

export const removeProspectsFromListSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect list UUID"),
  prospect_ids: z.array(z.guid()).min(1).describe("Prospect UUIDs to remove"),
});

export const searchProspectListsSchema = z.object({
  ...withToken,
  search_config: z.object({
    titles: z.array(z.string()).optional(),
    countries: z.array(z.string()).optional(),
    industries: z.array(z.string()).optional(),
    keywords: z.array(z.string()).optional(),
    status: z.array(z.string()).optional(),
    employees_from: z.number().int().optional(),
    employees_to: z.number().int().optional(),
    organization_id: z.guid().optional(),
  }).describe("Filter criteria for prospect search"),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});

export const waitForProspectListSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect list UUID to poll"),
  timeout_seconds: z.number().int().min(5).max(300).optional().describe("Max wait time in seconds (default 120, max 300)"),
  poll_interval_seconds: z.number().int().min(2).max(30).optional().describe("Seconds between polls (default 5)"),
});

export const importProspectListCsvSchema = z.object({
  ...withToken,
  list_name: z.string().min(1).describe("Name for the new list"),
  prospects: z.array(z.object({
    email: z.email().optional(),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    title: z.string().optional(),
    linkedin_url: z.string().optional(),
    instagram_url: z.string().trim().max(300).optional().describe("Instagram profile URL, @handle or username (needed for Instagram DM steps)"),
    country: z.string().optional(),
  }).refine(
    (row) => Boolean(row.email || row.linkedin_url?.trim() || row.instagram_url),
    "Each row needs an email, linkedin_url or instagram_url",
  )).min(1).describe("Prospect records; each needs an email, linkedin_url or instagram_url"),
});

const listId = z.guid().describe("Prospect list UUID");

/** Any tool whose only argument is the list id. */
export const prospectListIdSchema = z.object({
  ...withToken,
  id: listId,
});

export const listProspectListOrganizationsSchema = z.object({
  ...withToken,
  id: listId,
  page: z.number().int().min(1).optional().describe("Page number (default 1)"),
  pageSize: z.number().int().min(1).max(100).optional().describe("Results per page (default 20, max 100)"),
  search: z.string().optional().describe("Substring match on name, domain, industry"),
  sortBy: z.enum(["name", "created_at", "updated_at"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});

export const listProspectListMemberIdsSchema = z.object({
  ...withToken,
  id: listId,
  search: z.string().optional().describe("Search by name, email, or title"),
  limit: z.number().int().min(1).max(10000).optional().describe("Max ids (default 5000, max 10000)"),
  status: z.array(prospectStatusEnum).optional().describe("Prospect pipeline statuses"),
  titles: z.array(z.string()).optional().describe("Job titles (contains-any)"),
  seniorities: z.array(z.string()).optional(),
  countries: z.array(z.string()).optional(),
  states: z.array(z.string()).optional(),
  cities: z.array(z.string()).optional(),
  organization_ids: z.array(z.guid()).optional().describe("Organization UUIDs"),
  email_verification: z.array(z.string()).optional().describe("Verdicts, e.g. valid, invalid, catch_all, unknown"),
  has_email: z.boolean().optional(),
  has_phone: z.boolean().optional(),
  has_linkedin: z.boolean().optional(),
  created_from: z.string().optional().describe("ISO date, inclusive lower bound on prospect creation"),
  created_to: z.string().optional().describe("ISO date, inclusive upper bound on prospect creation"),
});

export const createLinkedInProspectListSchema = z.object({
  ...withToken,
  list_name: z.string().min(1).describe("Name for the new list"),
  criteria: z.object({
    jobTitles: z.array(z.string()).optional(),
    seniorities: z
      .array(z.enum(["c_suite", "vp", "director", "manager", "senior", "entry", "owner", "partner"]))
      .optional()
      .describe("Sales Navigator only"),
    personLocations: z.array(z.string()).optional().describe("Place names, resolved by LinkedIn"),
    industries: z.array(z.string()).optional(),
    companySize: z
      .object({ min: z.number().int().min(0).optional(), max: z.number().int().min(0).optional() })
      .optional()
      .describe("Employee range (Sales Navigator only)"),
    companyDomains: z.array(z.string()).optional().describe("Target company domains"),
    keywords: z.array(z.string()).optional(),
    jobDepartments: z.array(z.string()).optional().describe("Sales Navigator only"),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50000)
      .optional()
      .describe("Max people (default 100; capped at 1000 classic, 2500 Sales Navigator)"),
    excludeExistingProspects: z.boolean().optional().describe("Skip people already in the workspace (default true)"),
    excludeLinkedInConnections: z.boolean().optional().describe("Skip the workspace's LinkedIn connections (default false)"),
    linkedin: z.object({
      accountId: z.guid().describe("Connected LinkedIn account id (from list_accounts)"),
      api: z.enum(["classic", "sales_navigator"]).optional().describe("Default classic; a pasted URL decides it"),
      url: z
        .string()
        .max(4000)
        .nullable()
        .optional()
        .describe("Pasted LinkedIn/Sales Navigator people-search URL; if set it IS the search"),
      networkDistance: z
        .array(z.number().int().min(1).max(3))
        .optional()
        .describe("Connection degrees to include: 1, 2, 3 (default all)"),
    }),
  }).describe("Needs at least one targeting filter or linkedin.url"),
  idempotency_key: z.string().optional().describe("Replay guard: a second create with the same key is refused"),
  icp_id: z.guid().optional().describe("ICP the criteria came from (provenance only)"),
});

export const listLinkedInSearchAccountsSchema = z.object({ ...withToken });

// Mirrors max-agent linkedin-connections-import.schema.ts.
export const createLinkedInConnectionsProspectListSchema = z.object({
  ...withToken,
  account_id: z
    .guid()
    .describe("Connected LinkedIn account UUID (list_linkedin_search_accounts, an account with mine=true)"),
  list_name: z.string().trim().min(1).max(200).describe("Name for the new list"),
  idempotency_key: z
    .string()
    .optional()
    .describe("Replay guard: a second call with the same key returns the list the first one created"),
});
