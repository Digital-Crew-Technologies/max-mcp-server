import { z } from "zod";
import { withToken } from "../shared";

// Mirrors max-agent src/features/hiring/schemas.ts (the HTTP schemas, not the
// narrower chat ones). Upstream objects are strict and fill defaults; fields
// with an upstream default are optional here.

const textList = (what: string) =>
  z.array(z.string().trim().min(1).max(200)).max(30).optional().describe(what);

const sourcePolicy = z
  .strictObject({
    ats: z.boolean().optional().describe("Public ATS job boards (default true, no provider fee)."),
    websites: z.boolean().optional().describe("The company's own careers pages (default true, no provider fee)."),
    unipile: z.boolean().optional().describe("PAID: LinkedIn jobs via Unipile (default false)."),
    harvest_fallback: z.boolean().optional().describe("PAID: fallback scraping provider (default false)."),
    fantastic_jobs: z.boolean().optional().describe("PAID: job-feed provider (default false)."),
  })
  .describe(
    "Where vacancies are collected. Paid sources bill a provider on every scan: turn one on only when the user explicitly asked for it.",
  );

const intent = z
  .strictObject({
    company_name: z.string().trim().min(1).max(200).describe("Company to watch (one company per monitor)."),
    company_domain: z.string().trim().min(3).max(253).describe("Company website domain, e.g. acme.com."),
    careers_url: z
      .union([z.url().max(2048), z.literal("")])
      .optional()
      .describe(
        "Careers page URL; empty or omitted = found automatically. Use a page on the company's own domain unless the user gave another.",
      ),
    careers_proof_url: z
      .url()
      .max(2048)
      .optional()
      .describe("Page proving the careers URL belongs to the company (when it is on another domain)."),
    job_titles: textList("Vacancy titles to match (max 30). Do not copy ICP buyer titles here."),
    departments: textList("Vacancy departments to match (max 30). Do not copy ICP buyer departments here."),
    excluded_titles: textList("Vacancy titles to exclude (max 30)."),
    excluded_departments: textList("Vacancy departments to exclude (max 30)."),
    countries: z
      .array(z.string().trim().regex(/^[A-Za-z]{2}$/))
      .max(249)
      .optional()
      .describe("ISO 3166-1 alpha-2 country codes; empty or omitted = global."),
    purpose: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .describe("Why these vacancies matter, in the user's words. Required when mode is relevance."),
    criteria: z.string().trim().max(10000).optional().describe("Extra free-text relevance criteria."),
    represented_business: z
      .strictObject({
        name: z.string().trim().min(1).max(200).describe("Business the user sells for."),
        offer: z
          .string()
          .trim()
          .min(1)
          .max(10000)
          .optional()
          .describe("What that business offers. Required when mode is service_overlap."),
      })
      .optional()
      .describe(
        "Business and offer the vacancies are compared with. State it explicitly, never infer a client. Its name cannot change on update.",
      ),
    icp_id: z
      .guid()
      .optional()
      .describe("Active ICP imported as buyer context (not as a vacancy filter). The key also needs icp:read."),
    source_policy: sourcePolicy.optional(),
    mode: z
      .enum(["collect", "relevance", "service_overlap"])
      .optional()
      .describe(
        "collect (default) = inventory only; relevance = a model rates vacancies against purpose; service_overlap = against represented_business.offer.",
      ),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "relevance" && !value.purpose) {
      ctx.addIssue({ code: "custom", path: ["purpose"], message: "Relevance needs your purpose." });
    }
    if (value.mode === "service_overlap" && !value.represented_business?.offer) {
      ctx.addIssue({
        code: "custom",
        path: ["represented_business"],
        message: "Select the represented business and its offer explicitly.",
      });
    }
  })
  .describe("What to monitor: the company, vacancy filters, sources and analysis mode.");

const monitorId = z.guid().describe("Hiring monitor UUID (monitors[].id from list_hiring_monitors).");
const signalId = z
  .guid()
  .describe("Hiring signal UUID (from signals[] of list_hiring_monitors or get_hiring_monitor).");
const name = z.string().trim().min(1).max(100);
const intervalSeconds = z.number().int().min(300).max(31536000);
const requestId = z
  .guid()
  .optional()
  .describe(
    "Idempotency UUID (generated when omitted). Resend the SAME id to retry the same request without paying twice.",
  );
const offset = z.number().int().min(0).max(1000000).optional().describe("Rows to skip (default 0).");
const limit = z.number().int().min(1).max(200).optional().describe("Page size, 1-200 (default 50).");

export const hiringConnectionSchema = z.object({ ...withToken });

export const listHiringMonitorsSchema = z.object({ ...withToken });

export const getHiringMonitorSchema = z.object({ ...withToken, monitor_id: monitorId });

export const prepareHiringMonitorSchema = z.object({
  ...withToken,
  intent,
  request_id: requestId,
});

export const createHiringMonitorSchema = z.object({
  ...withToken,
  name: name.describe("Monitor name."),
  intent,
  interval_seconds: intervalSeconds
    .optional()
    .describe("Seconds between scans, 300-31536000 (default 86400). Every scan can cost credits: prefer 3600 or more."),
  request_id: requestId,
});

export const updateHiringMonitorSchema = z
  .object({
    ...withToken,
    monitor_id: monitorId,
    operation: z
      .enum(["pause", "resume", "archive"])
      .optional()
      .describe("Lifecycle change. Must be sent alone, without name, intent or interval_seconds."),
    intent: intent
      .optional()
      .describe("Full replacement intent (omitted fields return to their defaults, not to the saved values)."),
    name: name.optional().describe("New monitor name."),
    interval_seconds: intervalSeconds
      .optional()
      .describe("New seconds between scans, 300-31536000. Prefer 3600 or more."),
  })
  .refine((v) => !v.operation || (!v.intent && !v.name && !v.interval_seconds), {
    message: "Lifecycle and criteria edits must be separate requests.",
  })
  .refine((v) => !!(v.operation || v.intent || v.name || v.interval_seconds), {
    message: "Provide an update.",
  });

export const scanHiringMonitorSchema = z.object({
  ...withToken,
  monitor_id: monitorId,
  request_id: requestId,
});

export const getHiringEvaluationSchema = z.object({
  ...withToken,
  monitor_id: monitorId,
  offset,
  limit,
});

export const listHiringSignalJobsSchema = z.object({
  ...withToken,
  signal_id: signalId,
  view: z
    .enum(["all", "matched", "unknown"])
    .optional()
    .describe("all (default), matched = vacancies that pass the monitor's filters, unknown = not decidable."),
  offset,
  limit,
});

export const listHiringSignalEventsSchema = z.object({
  ...withToken,
  signal_id: signalId,
  offset,
  limit,
});
