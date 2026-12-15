import { z } from "zod";
import { withToken } from "../shared";

// Mirrors the request schemas of max-agent src/features/sillage/sillage.handler.ts
// (createSetupSchema, updateSetupSchema, runSchema, signalsSchema, leadsSchema,
// personaSchema, parseId). Upstream bodies are strict objects: an unknown key
// is answered 422 SILLAGE_INVALID.

/** Sillage ids are positive integers of at most 15 digits (upstream parseId). */
const sillageId = (what: string) =>
  z.number().int().positive().max(999_999_999_999_999).describe(what);

const cursor = z
  .string()
  .min(1)
  .max(2000)
  .optional()
  .describe("meta.cursor.next of the previous page.");

const pageLimit = z.number().int().min(1).max(50).optional().describe("Page size, 1-50.");

const parameters = z
  .record(z.string().min(1).max(100), z.unknown())
  .refine((value) => Object.keys(value).length <= 50, "At most 50 parameters.")
  .describe(
    "The signal's parameters: a flat object (max 50 keys) matching the template's setup.fields JSON Schema from list_sillage_templates.",
  );

const setupName = z.string().trim().min(1).max(100);

const stringList = (what: string) =>
  z.array(z.string().trim().min(1).max(200)).min(1).max(50).describe(what);

export const emptySchema = z.object({ ...withToken });

export const listSillageTemplatesSchema = z.object({
  ...withToken,
  persona_id: sillageId("Persona id (list_sillage_personas) to tailor the templates to.").optional(),
});

export const createSillageSetupSchema = z.object({
  ...withToken,
  signal_template_id: sillageId("Template id from list_sillage_templates."),
  name: setupName.optional().describe("Name of the signal (max 100)."),
  parameters,
  is_auto_run: z
    .boolean()
    .optional()
    .describe("Run automatically at the template's cadence (daily or weekly); each run is billed."),
  persona_id: sillageId("Persona id (list_sillage_personas) the signal targets.").optional(),
});

export const updateSillageSetupSchema = z.object({
  ...withToken,
  setup_id: sillageId("Setup id from list_sillage_setups."),
  name: setupName.optional().describe("New name (max 100)."),
  status: z
    .enum(["enabled", "disabled"])
    .optional()
    .describe("disabled pauses the signal, enabled resumes it."),
  parameters: parameters.optional(),
  is_auto_run: z.boolean().optional().describe("Turn automatic runs on or off."),
});

export const sillageSetupIdSchema = z.object({
  ...withToken,
  setup_id: sillageId("Setup id from list_sillage_setups."),
});

export const runSillageSetupSchema = z.object({
  ...withToken,
  setup_id: sillageId("Setup id from list_sillage_setups."),
  lookback_days: z
    .number()
    .int()
    .min(1)
    .max(90)
    .optional()
    .describe("How many days back the run looks, 1-90."),
});

export const getSillageRunSchema = z.object({
  ...withToken,
  run_id: sillageId("Run id from run_sillage_setup or list_sillage_runs."),
});

export const searchSillageSignalsSchema = z.object({
  ...withToken,
  cursor,
  limit: pageLimit,
  signal_setup_id: sillageId("Only detections of this setup.").optional(),
  detected_at_from: z.iso
    .datetime({ offset: true })
    .optional()
    .describe("Only detections first seen at or after this time (ISO 8601 with Z or an offset)."),
  signal_types: z
    .array(z.string().min(1).max(80))
    .min(1)
    .max(40)
    .optional()
    .describe("Only these signal types (signal_type of a detection), max 40."),
  company_domains: z
    .array(z.string().min(1).max(253))
    .min(1)
    .max(100)
    .optional()
    .describe("Only detections at these company domains, max 100."),
});

export const searchSillageLeadsSchema = z.object({
  ...withToken,
  cursor,
  limit: pageLimit,
  company_ids: z
    .array(sillageId("Sillage company id."))
    .min(1)
    .max(20)
    .optional()
    .describe("Sillage company ids (company.id of a detection), max 20."),
  company_domains: z
    .array(z.string().min(1).max(253))
    .min(1)
    .max(20)
    .optional()
    .describe("Company domains, max 20."),
});

export const createSillagePersonaSchema = z.object({
  ...withToken,
  name: z.string().trim().min(1).max(100).optional().describe("Persona name (max 100)."),
  job_titles: stringList("Job titles to target, 1-50 entries of at most 200 characters."),
  locations: stringList("Locations to target, 1-50 entries of at most 200 characters."),
});
