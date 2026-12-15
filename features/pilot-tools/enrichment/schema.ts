import { z } from "zod";
import { withToken } from "../shared";
import { urlString } from "../string-formats";

const modeSchema = z
  .enum(["lite", "full"])
  .optional()
  .describe(
    "Research depth. 'lite' (default) is a fast first-pass; 'full' does deeper multi-source research and takes longer.",
  );

export const enrichProspectSchema = z.object({
  ...withToken,
  prospect_id: z.guid().describe("Prospect UUID to enrich."),
  mode: modeSchema,
  force: z
    .boolean()
    .optional()
    .describe(
      "Re-run enrichment even if this prospect already has a completed result (default false).",
    ),
});

export const enrichOrganizationSchema = z.object({
  ...withToken,
  organization_id: z.guid().describe("Organization UUID to enrich."),
  mode: modeSchema,
  force: z
    .boolean()
    .optional()
    .describe(
      "Re-run enrichment even if this organization already has a completed result (default false).",
    ),
});

export const bulkEnrichSchema = z
  .object({
    ...withToken,
    prospect_ids: z
      .array(z.guid())
      .optional()
      .describe("Prospect UUIDs to queue for background enrichment."),
    organization_ids: z
      .array(z.guid())
      .optional()
      .describe("Organization UUIDs to queue for background enrichment."),
    mode: modeSchema,
  })
  .refine(
    (b) =>
      (b.prospect_ids?.length ?? 0) + (b.organization_ids?.length ?? 0) > 0,
    { error: "Provide at least one prospect_id or organization_id." },
  );

export const getEnrichmentStatusSchema = z
  .object({
    ...withToken,
    prospect_id: z
      .guid()
      .optional()
      .describe("Prospect UUID to check enrichment status for."),
    organization_id: z
      .guid()
      .optional()
      .describe("Organization UUID to check enrichment status for."),
  })
  .refine(
    (b) => Boolean(b.prospect_id) !== Boolean(b.organization_id),
    { error: "Provide exactly one of prospect_id or organization_id." },
  );

export const getEnrichmentCreditsSchema = z.object({
  ...withToken,
});

// ── Contact enrichment / email verification / preview ──────────────────────
// Mirrors max-agent's contact-enrichment + email-verification handlers. Each
// takes prospect_ids OR list_id (max-agent 400s when neither is given); no
// .refine() here so the schema stays a plain ZodObject for grouped mode.

const targetShape = {
  prospect_ids: z
    .array(z.guid())
    .optional()
    .describe("Prospect UUIDs. Provide this or list_id."),
  list_id: z
    .guid()
    .optional()
    .describe("Prospect list UUID (whole list). Provide this or prospect_ids."),
};

const contactFieldsSchema = z
  .array(z.enum(["email", "phone", "linkedin"]))
  .min(1)
  .optional()
  .describe("Data to find (default email+phone). Fewer fields cost less.");

export const enrichContactDetailsSchema = z.object({
  ...withToken,
  ...targetShape,
  provider: z
    .enum(["fullenrich", "explorium"])
    .optional()
    .describe("Contact supplier (default fullenrich). explorium cannot find linkedin."),
  fields: contactFieldsSchema,
  only_missing: z
    .boolean()
    .optional()
    .describe("Only enrich prospects missing a requested field (default false)."),
  verify_after: z
    .boolean()
    .optional()
    .describe("Chain an email verification once contacts land (extra credits)."),
});

export const getContactEnrichmentJobSchema = z.object({
  ...withToken,
  job_id: z.guid().describe("Job UUID from enrich_contact_details."),
});

export const verifyEmailsSchema = z.object({
  ...withToken,
  ...targetShape,
});

export const getEmailVerificationJobSchema = z.object({
  ...withToken,
  job_id: z.guid().describe("Job UUID from verify_emails."),
});

export const previewEnrichmentSchema = z.object({
  ...withToken,
  ...targetShape,
  fields: contactFieldsSchema,
  only_missing: z
    .boolean()
    .optional()
    .describe("Estimate only prospects missing a requested field."),
});

export const getClaireEnrichQuoteSchema = z.object({ ...withToken });

export const listEmailVerificationJobsSchema = z.object({
  ...withToken,
  prospect_id: z.guid().describe("Prospect UUID"),
});

// ── Company research review ─────────────────────────────────────────────────
// Mirrors max-agent src/features/enrichment/company-review.ts
// (companyReviewFieldsSchema, companyReviewSaveSchema): every field key is
// required and unknown keys are refused; null means "leave empty".

const reviewOrganizationId = z.guid().describe("Organization UUID.");
const draftId = z
  .guid()
  .describe("Id of the staged draft (data.draft.id from get_company_research_review).");
const reviewText = (max: number, what: string) =>
  z.string().trim().max(max).nullable().describe(`${what} (null = empty).`);

const companyReviewFields = z
  .strictObject({
    name: z.string().trim().min(1).max(500).describe("Company name."),
    website_url: urlString()
      .max(2000)
      .regex(/^https?:\/\//i, "Use an HTTP or HTTPS company website")
      .nullable()
      .describe("Company website (http/https, on the researched domain) or null."),
    short_description: reviewText(10000, "Description"),
    founded_year: z.number().int().min(1800).max(2100).nullable().describe("Founding year or null."),
    estimated_num_employees: reviewText(100, "Headcount or range as text, e.g. '51-200'"),
    annual_revenue: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER)
      .nullable()
      .describe("Annual revenue in USD (whole number) or null."),
    phone: reviewText(100, "Phone"),
    street_address: reviewText(1000, "Street address"),
    city: reviewText(500, "City"),
    state: reviewText(500, "State or region"),
    postal_code: reviewText(100, "Postal code"),
    country: reviewText(500, "Country"),
  })
  .describe(
    "The company fields to save, ALL twelve keys present. Start from data.draft.fields and change only what the user corrected.",
  );

export const getCompanyResearchReviewSchema = z.object({
  ...withToken,
  organization_id: reviewOrganizationId,
});

export const approveCompanyResearchReviewSchema = z.object({
  ...withToken,
  organization_id: reviewOrganizationId,
  draft_id: draftId,
  fields: companyReviewFields,
  summary: z
    .string()
    .trim()
    .max(10000)
    .describe("Research summary to save (data.draft.result.summary, edited or not)."),
});

export const discardCompanyResearchReviewSchema = z.object({
  ...withToken,
  organization_id: reviewOrganizationId,
  draft_id: draftId,
});

export const listEnrichmentSuppliersSchema = z.object({
  ...withToken,
  fields: z
    .array(z.enum(["email", "phone"]))
    .min(1)
    .max(2)
    .optional()
    .describe("Contact data to price (default both email and phone)."),
});
