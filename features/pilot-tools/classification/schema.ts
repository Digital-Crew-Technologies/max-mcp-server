import { z } from "zod";
import { withToken } from "../shared";

// Mirrors max-agent src/features/contact-classification (labels, account
// types, placement suggestions) and src/features/prospect-ranking
// (ranking.schema.ts). Only the request variants that accept a workspace API
// key are published: the `group` variants of relabel / account-types and
// rank's scope "all" need a signed-in admin upstream, so they are left out.

export const CONTACT_RELATIONSHIPS = [
  "client",
  "prospect",
  "supplier",
  "partner",
  "employee",
  "candidate",
  "investor",
  "advisor",
  "competitor",
  "friend",
  "influencer",
  "automated",
  "unknown",
] as const;

export const ACCOUNT_TYPES = [
  "customer",
  "prospect",
  "supplier",
  "partner",
  "investor",
  "competitor",
  "own_company",
  "unknown",
] as const;

const prospectIds = z.array(z.guid()).min(1).max(500).describe("Prospect UUIDs (1 to 500).");
const suggestionIds = z
  .array(z.guid())
  .min(1)
  .max(500)
  .describe("Suggestion UUIDs (from list_placement_suggestions).");
const isoWithOffset = z
  .string()
  .describe("ISO datetime with a time zone, e.g. 2026-12-01T00:00:00Z.");

export const emptySchema = z.object({ ...withToken });

export const classifyProspectsSchema = z.object({ ...withToken, prospect_ids: prospectIds });

export const setProspectsRelationshipSchema = z.object({
  ...withToken,
  prospect_ids: prospectIds,
  relationship: z
    .enum(CONTACT_RELATIONSHIPS)
    .nullable()
    .describe("Who these people are to the workspace. null clears the label."),
});

export const setOrganizationsAccountTypeSchema = z.object({
  ...withToken,
  organization_ids: z.array(z.guid()).min(1).max(500).describe("Organization UUIDs (1 to 500)."),
  account_type: z
    .enum(ACCOUNT_TYPES)
    .nullable()
    .describe("What these companies are to the workspace. null clears the type."),
});

export const listPlacementSuggestionsSchema = z.object({
  ...withToken,
  status: z
    .enum(["pending", "auto_applied"])
    .optional()
    .describe("pending = waiting for a decision (default); auto_applied = Max already placed them."),
  since: isoWithOffset.optional().describe("Only suggestions created since this time (ISO datetime with a time zone)."),
  limit: z.number().int().min(1).max(200).optional().describe("Max suggestions (default 50)."),
});

export const decidePlacementSuggestionsSchema = z.object({
  ...withToken,
  suggestion_ids: suggestionIds,
  decision: z
    .enum(["accept", "reject"])
    .describe("accept puts the people on the suggested pipeline stage; reject leaves them out."),
});

export const undoPlacementSuggestionsSchema = z.object({
  ...withToken,
  suggestion_ids: suggestionIds.optional(),
  since: isoWithOffset
    .optional()
    .describe("Undo every automatic placement since this time. Give this OR suggestion_ids."),
});

// Deals to validate: mirrors deal-suggestions.handler.ts and
// deal-validation.schema.ts (dealDraftEditsSchema).

const day = (what: string) =>
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe(`${what} (YYYY-MM-DD).`);

export const listDealSuggestionsSchema = z.object({
  ...withToken,
  limit: z.number().int().min(1).max(200).optional().describe("Max suggestions (default 50)."),
});

export const validateDealSuggestionSchema = z.object({
  ...withToken,
  suggestion_id: z.guid().describe("Deal suggestion UUID (from list_deal_suggestions)."),
  edits: z
    .object({
      name: z.string().trim().min(1).max(200).optional().describe("Deal name."),
      amount: z
        .number()
        .positive()
        .max(100_000_000_000)
        .nullable()
        .optional()
        .describe("Deal amount. null leaves it empty."),
      currency: z
        .string()
        .trim()
        .regex(/^[A-Za-z]{3}$/)
        .optional()
        .describe("3-letter currency code, e.g. EUR."),
      close_date: day("Expected close date").nullable().optional(),
      won_on: day("A historic win: the day it was won").optional(),
      pipeline_id: z.guid().optional().describe("Deal pipeline UUID to create the deal in."),
      stage_id: z.guid().optional().describe("An open column (stage UUID) of the deal's pipeline."),
      organization_id: z.guid().nullable().optional().describe("Company UUID to attach the deal to."),
      description: z.string().trim().max(2000).nullable().optional().describe("Deal description."),
      lost_reason: z.string().trim().max(500).optional().describe("Marking a deal lost: why."),
    })
    .optional()
    .describe("What the user corrected in Max's draft before validating. Omit to accept the draft as is."),
});

export const rejectDealSuggestionsSchema = z.object({
  ...withToken,
  suggestion_ids: z
    .array(z.guid())
    .min(1)
    .max(500)
    .describe("Deal suggestion UUIDs (from list_deal_suggestions), 1 to 500."),
});

export const rankProspectsSchema = z.object({
  ...withToken,
  prospect_ids: prospectIds.optional().describe("People to rank (1 to 500). Give this OR scope."),
  scope: z
    .literal("replied")
    .optional()
    .describe("replied = rank everyone who has replied. Give this OR prospect_ids."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(20000)
    .optional()
    .describe("With scope: max people to queue (default 5000)."),
});

export const listProspectRankingsSchema = z.object({
  ...withToken,
  tier: z.enum(["hot", "warm", "cool", "cold"]).optional().describe("Only this tier."),
  prospect_id: z
    .guid()
    .optional()
    .describe("Return this one person's ranking (the other filters are then ignored)."),
  page: z.number().int().min(1).optional().describe("Page number (default 1)."),
  pageSize: z.number().int().min(1).max(100).optional().describe("Rows per page (default 25, max 100)."),
});
