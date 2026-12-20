import { z } from "zod";
import { withToken } from "../shared";

const prospectStatusEnum = z.enum(["prospect", "contacted", "replied", "interested", "not_interested", "existing_client"]);

export const listProspectsSchema = z.object({
  ...withToken,
  page: z.number().int().min(1).optional().describe("Page number (default 1)"),
  pageSize: z.number().int().min(1).max(100).optional().describe("Results per page (default 20, max 100)"),
  search: z.string().optional().describe("Search by name, email, or title"),
  status: prospectStatusEnum.optional().describe("Filter by status"),
  organization_id: z.guid().optional().describe("Filter by organization UUID"),
  titles: z.array(z.string()).optional().describe("Filter by job titles (contains-any)"),
  countries: z.array(z.string()).optional().describe("Filter by countries"),
  industries: z.array(z.string()).optional().describe("Filter by industries"),
  sortBy: z.enum(["first_name", "last_name", "email", "title", "status", "created_at", "updated_at"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});

export const getProspectSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect UUID"),
});

export const createProspectSchema = z.object({
  ...withToken,
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  email: z.email().optional().describe("Primary email"),
  title: z.string().optional().describe("Job title"),
  linkedin_url: z.string().optional().describe("LinkedIn profile URL"),
  instagram_url: z.string().trim().max(300).optional().describe("Instagram profile URL, @handle or username (needed for Instagram DM steps)"),
  organization_id: z.guid().optional().describe("Organization UUID"),
  country: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  status: prospectStatusEnum.optional(),
  headline: z.string().optional(),
  seniority: z.string().optional(),
  phone_number: z.string().optional().describe("Phone number"),
  notes: z.string().optional().describe("Free-form note about the prospect"),
});

export const updateProspectSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect UUID"),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  email: z.email().optional(),
  title: z.string().optional(),
  linkedin_url: z.string().optional(),
  instagram_url: z.string().trim().max(300).nullable().optional().describe("Instagram profile URL, @handle or username (needed for Instagram DM steps); null clears it"),
  organization_id: z.guid().nullable().optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  status: prospectStatusEnum.optional(),
  phone_number: z.string().optional().describe("Phone number"),
  notes: z.string().optional().describe("Free-form note about the prospect"),
});

export const deleteProspectSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect UUID"),
});

export const bulkImportProspectsSchema = z.object({
  ...withToken,
  prospects: z.array(z.object({
    email: z.email().optional(),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    title: z.string().optional(),
    linkedin_url: z.string().optional(),
    instagram_url: z.string().trim().max(300).optional().describe("Instagram profile URL, @handle or username (needed for Instagram DM steps)"),
    organization_domain: z.string().optional().describe("Auto-attach/create org by domain"),
    country: z.string().optional(),
    status: prospectStatusEnum.optional(),
  })).min(1).describe("Array of prospect records to import"),
});

export const bulkDeleteProspectsSchema = z.object({
  ...withToken,
  ids: z.array(z.guid()).min(1).describe("Prospect UUIDs to delete"),
});

export const getProspectCampaignActivitySchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect UUID"),
});

// ── Prospect sub-resources ───────────────────────────────────────────────────

const prospectId = z.guid().describe("Prospect UUID");
const hookId = z.guid().describe("Profile hook UUID");

/** Any tool whose only argument is the prospect id. */
export const prospectIdSchema = z.object({
  ...withToken,
  id: prospectId,
});

/** Same selected-category contract as Max's saved-person button. */
export const claireEnrichProspectSchema = z.strictObject({
  ...withToken,
  id: prospectId,
  categories: z.array(z.enum(["emails", "phones", "identity", "linkedin", "career", "education-skills", "location", "company"]))
    .min(1).max(8).refine(values => new Set(values).size === values.length, "Choose each category once")
    .optional().describe("Unique categories to enrich and save. Omit for automatic missing/invalid-field selection."),
});
export type ClaireEnrichProspectBody = Omit<z.infer<typeof claireEnrichProspectSchema>, "bearer_token" | "id">;

const hookSourceEnum = z
  .enum(["all", "linkedin", "twitter", "instagram", "facebook", "tiktok", "youtube"])
  .describe("Platform to poll (scrapecreators hooks; default all)");
const hookFrequencyEnum = z.enum(["daily", "weekly", "monthly"]).describe("How often the hook re-runs");
const hookLabel = z.string().max(120).nullable().optional().describe("Display label");
const hookPrompt = z
  .string()
  .max(2000)
  .nullable()
  .optional()
  .describe("Claire hooks: custom research question (else a person deep-research)");

export const createProspectProfileHookSchema = z.object({
  ...withToken,
  id: prospectId,
  provider: z
    .enum(["scrapecreators", "fullenrich", "claire"])
    .describe("scrapecreators = social posts; fullenrich = contact re-enrichment; claire = research"),
  source: hookSourceEnum.optional(),
  label: hookLabel,
  custom_prompt: hookPrompt,
  frequency: hookFrequencyEnum.optional(),
});

export const updateProspectProfileHookSchema = z.object({
  ...withToken,
  id: prospectId,
  hook_id: hookId,
  source: hookSourceEnum.optional(),
  label: hookLabel,
  custom_prompt: hookPrompt,
  frequency: hookFrequencyEnum.optional(),
  active: z.boolean().optional().describe("false pauses the hook"),
});

export const prospectProfileHookIdSchema = z.object({
  ...withToken,
  id: prospectId,
  hook_id: hookId,
});

/** Tools with no arguments beyond the token (workspace People share link). */
export const tokenOnlySchema = z.object({ ...withToken });

export const searchWorkspaceSchema = z.object({
  ...withToken,
  q: z.string().min(1).max(200).describe("Search text (under 2 chars returns no groups)"),
  types: z
    .array(z.enum(["person", "organization", "deal", "list", "campaign", "task", "note"]))
    .optional()
    .describe("Entity kinds to search (default all enabled)"),
  limit: z.number().int().min(1).max(20).optional().describe("Hits per group (default 5, max 20)"),
});

export const listProspectDuplicatesSchema = z.object({
  ...withToken,
  id: z.guid().describe("Prospect UUID"),
});

export const lookupProspectsByLinkedinSchema = z.object({
  ...withToken,
  linkedin_urls: z
    .array(z.string().max(400))
    .min(1)
    .max(100)
    .describe("LinkedIn profile URLs to look for (1 to 100). URLs that are not profiles are ignored."),
});

// ── Composite: contact lookup ───────────────────────────────────────────────

export const lookupContactSchema = z.object({
  ...withToken,
  name: z
    .string()
    .trim()
    .min(2)
    .max(200)
    .describe("The person's name as free text, e.g. \"Marie Dupont\" (a company name alone also works)"),
  company: z
    .string()
    .trim()
    .max(200)
    .optional()
    .describe("Their company name or domain, to tell namesakes apart"),
  email: z
    .string()
    .trim()
    .max(320)
    .optional()
    .describe("Their email address, when known (matched exactly)"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe("How many best matches to return (default 5, max 10)"),
});
